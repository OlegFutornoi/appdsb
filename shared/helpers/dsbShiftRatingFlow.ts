import { expect } from '@playwright/test';
import { requireDsbShiftApiEnv, type DsbShiftApiEnv } from '@config/env.js';
import { getShiftTestConfig, type ComputedShiftSchedule, type ShiftTimingConfig } from '@config/shiftTestConfig.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { OrdersApi, type ExplicitShiftSchedule } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import type { HrProfile } from '@shared/api/common/schemas/order.schema.js';
import type { HrShiftStatusResponse } from '@shared/api/common/schemas/shift.schema.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { holdActiveShift } from '@shared/helpers/shiftHold.js';

export type DsbShiftTargetStage = 'applied' | 'assigned' | 'agreed';

export interface DsbShiftSetupContext {
    dsbEnv: DsbShiftApiEnv;
    shiftCfg: ShiftTimingConfig;
    telemetry: E2eTelemetry;
    ordersApi: OrdersApi;
    shiftsApi: ShiftsApi;
    hrProfile: HrProfile;
    contractorId: string;
    contractorToken: string;
    orderId: string;
    orderShiftId: string;
    contractorShiftId: string;
    schedule: ComputedShiftSchedule;
    agreedShift?: HrShiftStatusResponse;
}

export interface CreateDsbShiftOptions {
    testId: string;
    targetStage: DsbShiftTargetStage;
    cleanup: CleanupRegistry;
    alwaysCleanup?: boolean;
    explicitSchedule?: ExplicitShiftSchedule;
}

/** Formats the clamped planned shift duration (`plannedEndUtc - plannedStartUtc`) as `HH:MM:SS`. */
export function formatPlannedDurationHms(schedule: ComputedShiftSchedule): string {
    const expectedPaidSeconds = Math.max(
        60,
        Math.round((schedule.plannedEndUtc.getTime() - schedule.plannedStartUtc.getTime()) / 1000)
    );
    const h = Math.floor(expectedPaidSeconds / 3600);
    const m = Math.floor((expectedPaidSeconds % 3600) / 60);
    const s = expectedPaidSeconds % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export async function createDsbShiftForRating(options: CreateDsbShiftOptions): Promise<DsbShiftSetupContext> {
    const { testId, targetStage, cleanup, alwaysCleanup = false } = options;
    const dsbEnv = requireDsbShiftApiEnv();
    const shiftCfg = getShiftTestConfig();
    const authOverrides: ApiAuthOverrides = {
        hr: { phone: dsbEnv.hrPhone, otp: dsbEnv.hrOtp },
        agent: { email: dsbEnv.agentEmail, password: dsbEnv.agentPassword },
    };

    const telemetry = new E2eTelemetry(testId, dsbEnv.envName);
    const authApi = new ToworkAuthApi(dsbEnv.apiUrl);
    const tenantsApi = new TenantsApi(dsbEnv.apiUrl, undefined, authOverrides);
    const ordersApi = new OrdersApi(dsbEnv.apiUrl, undefined, authOverrides);
    const shiftsApi = new ShiftsApi(dsbEnv.apiUrl, undefined, authOverrides);

    const contractorAuth = await telemetry.measure('0a.contractor_otp_login', () =>
        authApi.loginContractorWithOtp(dsbEnv.contractorPhone, dsbEnv.contractorOtp)
    );
    const contractorToken = contractorAuth.token;

    const [hrProfile, contractorCrm] = await telemetry.measure('0b.verify_store_and_contractor', () =>
        Promise.all([ordersApi.getHrProfile(), tenantsApi.getContractorByPhoneAsAgent(dsbEnv.contractorPhone)])
    );
    expect(contractorCrm.location?.id).toBe(hrProfile.company.id);
    expect(contractorCrm.categories.length).toBeGreaterThan(0);

    const matchedCategories = await telemetry.measure('0c.resolve_store_matching_specialties', () =>
        tenantsApi.resolveStoreMatchingCategories(contractorCrm.categories, hrProfile.company.id)
    );
    const pickedCategory = matchedCategories[0];
    const contractorId = contractorCrm.id;

    if (dsbEnv.envName === 'prod' && testId === 'DSB-SHIFT-003') {
        expect(process.env.ALLOW_PROD_MUTATIONS).toBe('true');
        expect(hrProfile.company.name).toBe('AQTEST');
        expect(hrProfile.company.id).toBe(process.env.DSB_AQTEST_COMPANY_ID);
        expect(Number(pickedCategory.hourlyRate)).toBe(1);
        expect(shiftCfg.durationHours).toBe(1);
        expect(shiftCfg.daysCount).toBe(1);
        expect(options.explicitSchedule).toBeUndefined();
    }

    const { order, shiftId, schedule } = await telemetry.measure('1.hr_create_store_order', () =>
        ordersApi.createVacancyAsHr({
            categoryId: pickedCategory.id,
            categoryName: pickedCategory.name,
            testId,
            hourlyRate: pickedCategory.hourlyRate,
            omitAddresses: true,
            timingOverrides: shiftCfg,
            explicitSchedule: options.explicitSchedule,
            trackOrder: true,
        })
    );
    telemetry.setEntity('orderId', order.id);
    telemetry.setEntity('orderShiftId', shiftId);
    expect(order.id).toBeTruthy();
    expect(order.status).toBe('active');

    const shouldCleanup = alwaysCleanup || shiftCfg.cleanupAfterTest;
    cleanup.registerIf(shouldCleanup, `Cleanup DSB Order (${order.id})`, async () => {
        await ordersApi.cleanupOrderAsCrm(order.id);
    });

    const visibleInFeed = await telemetry.measure('2.poll_open_feed_visibility', () =>
        pollUntil(
            async () => {
                const visible = await shiftsApi.isOrderVisibleInOpenFeed(contractorToken, order.id);
                return visible ? true : null;
            },
            { timeoutMs: 20_000, intervalMs: 1500, description: `DSB Order ${order.id} visible in open feed` }
        )
    );
    expect(visibleInFeed).toBe(true);

    const contractorShiftId = await telemetry.measure('3a.contractor_apply_shift', () =>
        shiftsApi.applyToShiftAsContractor(contractorToken, shiftId, order.id)
    );
    telemetry.setEntity('contractorShiftId', contractorShiftId);

    const secResolution = await telemetry.measure('3b.verify_applied_status', () =>
        shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, contractorShiftId)
    );
    expect(secResolution.detail.status).toBe('applied');

    if (targetStage === 'applied') {
        return {
            dsbEnv,
            shiftCfg,
            telemetry,
            ordersApi,
            shiftsApi,
            hrProfile,
            contractorId,
            contractorToken,
            orderId: order.id,
            orderShiftId: shiftId,
            contractorShiftId,
            schedule,
        };
    }

    await telemetry.measure('4.hr_confirm_application', () =>
        shiftsApi.assignContractorShiftAsHr(contractorId, contractorShiftId)
    );

    if (targetStage === 'assigned') {
        return {
            dsbEnv,
            shiftCfg,
            telemetry,
            ordersApi,
            shiftsApi,
            hrProfile,
            contractorId,
            contractorToken,
            orderId: order.id,
            orderShiftId: shiftId,
            contractorShiftId,
            schedule,
        };
    }

    const startRes = await telemetry.measure('5a.contractor_start_shift', () =>
        shiftsApi.transitShiftAsContractor(contractorToken, contractorShiftId, 'start')
    );
    expect(startRes.status).toBe('working');

    await telemetry.measure(`5b.hold_active_shift_${shiftCfg.workHoldSeconds}s`, () =>
        holdActiveShift(shiftCfg.workHoldSeconds)
    );

    const stopRes = await telemetry.measure('5c.contractor_stop_shift', () =>
        shiftsApi.transitShiftAsContractor(contractorToken, contractorShiftId, 'stop')
    );
    expect(stopRes.status).toBe('completed');

    const reportRes = await telemetry.measure('5d.contractor_report_shift', () =>
        shiftsApi.transitShiftAsContractor(contractorToken, contractorShiftId, 'report')
    );
    expect(reportRes.status).toBe('reported');

    const plannedNewTime = formatPlannedDurationHms(schedule);

    const agreedShift = await telemetry.measure('6.hr_confirm_shift_agreed_without_rating', () =>
        shiftsApi.confirmShiftAsHr(contractorShiftId, 'agreed', plannedNewTime)
    );
    expect(agreedShift.status).toBe('agreed');
    expect(agreedShift.control_rating ?? null).toBeNull();
    telemetry.logStep(
        6,
        `Confirmed without rating: contractorShiftId=${contractorShiftId} | orderShiftId=${shiftId} | orderId=${order.id} | status=${agreedShift.status} | control_rating=null`
    );

    return {
        dsbEnv,
        shiftCfg,
        telemetry,
        ordersApi,
        shiftsApi,
        hrProfile,
        contractorId,
        contractorToken,
        orderId: order.id,
        orderShiftId: shiftId,
        contractorShiftId,
        schedule,
        agreedShift,
    };
}
