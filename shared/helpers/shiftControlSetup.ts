import { expect } from '@playwright/test';
import { getEnv, requireDsbShiftApiEnv } from '@config/env.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { DjangoAdminApi } from '@shared/api/common/djangoAdminApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ShiftControlApi } from '@shared/api/dsb/shiftControlApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { pollUntil } from '@shared/helpers/polling.js';

export type SeededShiftControlStatus = 'assigned' | 'miss_work' | 'rejected' | 'working' | 'paused' | 'reported';

export interface SeedShiftControlOptions {
    testId: string;
    targetStatus: SeededShiftControlStatus;
    cleanup: CleanupRegistry;
    /** Backdate shift planned window to `now - 4h`..`now - 1h` (needed for not-worked / reported / closed-month tests). */
    backdateWindow?: 'past_today' | 'closed_month' | 'future';
    /** Explicit closed-month ISO date (`YYYY-MM-DD`) when `backdateWindow === 'closed_month'`. */
    closedMonthDate?: string;
    /** Archive the order after seeding (`D7`). */
    archiveOrder?: boolean;
    /** Use secondary contractor slot (`DSB_CONTRACTOR_2_PHONE`) instead of slot 1. */
    useSecondContractor?: boolean;
}

export interface SeededShiftControlOrder {
    orderId: string;
    formNumber: string;
    orderShiftId: string;
    contractorShiftId: string;
    contractorId: string;
    plannedStartIso: string;
    plannedEndIso: string;
    targetStatus: SeededShiftControlStatus;
}

function formatKyivAdminDateAndTime(utcDate: Date): { date: string; time: string } {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
    }).formatToParts(utcDate);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    return {
        date: `${get('year')}-${get('month')}-${get('day')}`,
        time: `${get('hour')}:${get('minute')}:${get('second')}`,
    };
}

/**
 * Stage B deterministic API + DjangoAdmin seeder for DSB Shift Control tests (#23614).
 * Creates an active store order in `Fora Head`, applies & assigns contractor, optionally backdates
 * the OrderShift/ContractorShift window, sets target status, and registers guaranteed cleanup.
 */
export async function seedShiftControlOrder(options: SeedShiftControlOptions): Promise<SeededShiftControlOrder> {
    const env = getEnv();
    const dsbEnv = requireDsbShiftApiEnv();
    const contractorPhone = options.useSecondContractor
        ? (env.DSB_CONTRACTOR_2_PHONE ?? dsbEnv.contractorPhone)
        : dsbEnv.contractorPhone;
    const contractorOtp = options.useSecondContractor
        ? (env.DSB_CONTRACTOR_2_OTP ?? dsbEnv.contractorOtp)
        : dsbEnv.contractorOtp;

    const authOverrides: ApiAuthOverrides = {
        hr: { phone: dsbEnv.hrPhone, otp: dsbEnv.hrOtp },
        agent: { email: dsbEnv.agentEmail, password: dsbEnv.agentPassword },
    };

    const authApi = new ToworkAuthApi(dsbEnv.apiUrl);
    const tenantsApi = new TenantsApi(dsbEnv.apiUrl, undefined, authOverrides);
    const ordersApi = new OrdersApi(dsbEnv.apiUrl, undefined, authOverrides);
    const shiftsApi = new ShiftsApi(dsbEnv.apiUrl, undefined, authOverrides);

    const contractorAuth = await authApi.loginContractorWithOtp(contractorPhone, contractorOtp);
    const [hrProfile, contractorCrm] = await Promise.all([
        ordersApi.getHrProfile(),
        tenantsApi.getContractorByPhoneAsAgent(contractorPhone),
    ]);
    const matched = await tenantsApi.resolveStoreMatchingCategories(contractorCrm.categories, hrProfile.company.id);

    const { order, shiftId, schedule } = await ordersApi.createVacancyAsHr({
        categoryId: matched[0].id,
        categoryName: matched[0].name,
        testId: options.testId,
        hourlyRate: matched[0].hourlyRate,
        omitAddresses: true,
        timingOverrides: { startOffsetMinutes: 15, durationHours: 2, daysCount: 1 },
        trackOrder: true,
    });

    const djangoAdmin = DjangoAdminApi.isConfigured('dsb') ? new DjangoAdminApi({ product: 'dsb' }) : null;
    options.cleanup.register(`Cleanup DSB Shift Control Order (${order.id})`, async () => {
        if (djangoAdmin) {
            await djangoAdmin.hardDeleteOrder(order.id, true, {
                expectedClientId: hrProfile.company.id,
            });
            return;
        }
        await ordersApi.cleanupOrderAsCrm(order.id);
    });

    const visible = await pollUntil(
        async () => ((await shiftsApi.isOrderVisibleInOpenFeed(contractorAuth.token, order.id)) ? true : null),
        { timeoutMs: 20_000, intervalMs: 1500, description: `Order ${order.id} visible in open feed` }
    );
    expect(visible).toBe(true);

    const contractorShiftId = await shiftsApi.applyToShiftAsContractor(contractorAuth.token, shiftId, order.id);
    await shiftsApi.resolveSecurityCheckIfNeeded(contractorAuth.token, contractorShiftId);
    await shiftsApi.assignContractorShiftAsHr(contractorCrm.id, contractorShiftId);

    // For working/paused/reported states, transition via real contractor API first (sets real timestamps & reported_at)
    if (
        options.targetStatus === 'working' ||
        options.targetStatus === 'paused' ||
        options.targetStatus === 'reported'
    ) {
        await shiftsApi.transitShiftAsContractor(contractorAuth.token, contractorShiftId, 'start');
        if (options.targetStatus === 'paused') {
            const pauseReasonId = await shiftsApi.getFirstPauseReasonId(contractorAuth.token);
            await shiftsApi.transitShiftAsContractor(contractorAuth.token, contractorShiftId, 'pause', {
                reasonId: pauseReasonId,
            });
        } else if (options.targetStatus === 'reported') {
            await shiftsApi.transitShiftAsContractor(contractorAuth.token, contractorShiftId, 'stop');
            await shiftsApi.transitShiftAsContractor(contractorAuth.token, contractorShiftId, 'report');
        }
    }

    let plannedStartIso = schedule.plannedStartUtc.toISOString();
    let plannedEndIso = schedule.plannedEndUtc.toISOString();

    const windowMode = options.backdateWindow ?? (options.targetStatus === 'assigned' ? 'future' : 'past_today');
    if (windowMode !== 'future') {
        if (!djangoAdmin) {
            throw new Error('DSB_DJANGO_ADMIN_* credentials are required to backdate past/closed-month shifts');
        }
        let targetStartUtc: Date;
        let targetEndUtc: Date;
        if (windowMode === 'closed_month') {
            const datePart = options.closedMonthDate ?? '2026-10-15';
            targetStartUtc = new Date(`${datePart}T08:00:00.000Z`);
            targetEndUtc = new Date(`${datePart}T10:00:00.000Z`);
        } else {
            // 7h..5h ago guarantees planned date_end is >=3h in the past in both UTC and Europe/Kyiv
            targetEndUtc = new Date(Date.now() - 5 * 60 * 60 * 1000);
            targetStartUtc = new Date(targetEndUtc.getTime() - 2 * 60 * 60 * 1000);
        }
        plannedStartIso = targetStartUtc.toISOString();
        plannedEndIso = targetEndUtc.toISOString();

        const startParts = formatKyivAdminDateAndTime(targetStartUtc);
        const endParts = formatKyivAdminDateAndTime(targetEndUtc);

        await djangoAdmin.updateAdminObjectFields('order/ordershift', shiftId, {
            date_start_0: startParts.date,
            date_start_1: startParts.time,
            date_end_0: endParts.date,
            date_end_1: endParts.time,
        });
        // For working/paused, real contractor transitions already set status + start timestamp, and
        // backend evaluates unworked status from OrderShift.date_end (avoids Django Admin clean()
        // capacity check rejecting in-place save on working/paused shifts with count_employees=1).
        if (options.targetStatus !== 'working' && options.targetStatus !== 'paused') {
            await djangoAdmin.updateAdminObjectFields('contractor/contractorshift', contractorShiftId, {
                status: options.targetStatus,
                date_start_0: startParts.date,
                date_start_1: startParts.time,
                date_end_0: endParts.date,
                date_end_1: endParts.time,
            });
        }
    } else if (
        options.targetStatus !== 'assigned' &&
        options.targetStatus !== 'working' &&
        options.targetStatus !== 'paused'
    ) {
        if (!djangoAdmin) {
            throw new Error(`DSB_DJANGO_ADMIN_* credentials are required to set status=${options.targetStatus}`);
        }
        await djangoAdmin.updateContractorShiftStatus(contractorShiftId, options.targetStatus);
    }

    if (options.archiveOrder) {
        await ordersApi.changeOrderStatusAsCrm(order.id, 'archived');
    }

    const shiftControlApi = new ShiftControlApi(dsbEnv.apiUrl, undefined, authOverrides);
    const seededDetail = await shiftControlApi.getShiftDetail(contractorShiftId);
    expect(
        seededDetail.status,
        `seedShiftControlOrder(${options.testId}): expected seeded status="${options.targetStatus}", got "${seededDetail.status}"`
    ).toBe(options.targetStatus);

    return {
        orderId: order.id,
        formNumber: String(order.form_number ?? order.id),
        orderShiftId: shiftId,
        contractorShiftId,
        contractorId: contractorCrm.id,
        plannedStartIso,
        plannedEndIso,
        targetStatus: options.targetStatus,
    };
}
