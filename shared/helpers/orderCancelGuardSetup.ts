import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DjangoAdminApi } from '@shared/api/common/djangoAdminApi.js';
import { OrdersApi, type CreateVacancyOptions } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import type { ContractorShiftStatus } from '@shared/helpers/orderCancelGuardCases.js';

export function buildNearNowOrderSchedule(totalShifts: number): {
    explicitSchedule: { dateStr: string; startTime: string; endTime: string };
    extraShifts: Array<{ start: string; end: string; amount: number }>;
} {
    const formatKyivDate = (d: Date): string =>
        new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Europe/Kyiv',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(d);
    const getKyivMinutes = (d: Date): number => {
        const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Europe/Kyiv',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        }).formatToParts(d);
        const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
        const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
        return h * 60 + m;
    };
    const formatMinutes = (totalMin: number): string => {
        const clamped = Math.max(0, Math.min(23 * 60 + 55, totalMin));
        const h = String(Math.floor(clamped / 60)).padStart(2, '0');
        const m = String(clamped % 60).padStart(2, '0');
        return `${h}:${m}`;
    };

    const baseStart = new Date(Date.now() + 3 * 60_000);
    const dateStr = formatKyivDate(baseStart);
    // Clamp so start + duration never wraps past 23:55 Kyiv midnight (AP-005)
    const maxStartMin = 23 * 60 + 55 - Math.max(totalShifts, 1) - 15;
    const baseStartMin = Math.min(getKyivMinutes(baseStart), maxStartMin);
    const durationMin = Math.min(60, 23 * 60 + 55 - baseStartMin - Math.max(totalShifts - 1, 0));

    const extraShifts: Array<{ start: string; end: string; amount: number }> = [];
    for (let i = 1; i < totalShifts; i++) {
        const sMin = baseStartMin + i;
        const eMin = Math.min(sMin + Math.max(durationMin, 15), 23 * 60 + 55);
        extraShifts.push({
            start: formatMinutes(sMin),
            end: formatMinutes(eMin),
            amount: 2,
        });
    }
    return {
        explicitSchedule: {
            dateStr,
            startTime: formatMinutes(baseStartMin),
            endTime: formatMinutes(Math.min(baseStartMin + Math.max(durationMin, 15), 23 * 60 + 55)),
        },
        extraShifts,
    };
}

export interface SingleContractorContext {
    tokA: string;
    idA: string;
    categoryId: string;
    categoryName: string;
}

export async function ensureSingleContractorSession(cleanup: CleanupRegistry): Promise<SingleContractorContext> {
    const env = getEnv();
    const authApi = new ToworkAuthApi();
    const contractorsApi = new ContractorsApi();

    const { token: tokA } = await contractorsApi.ensureContractorSession(
        requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
        requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
        cleanup
    );
    const profA = await authApi.getContractorProfile(tokA);
    const cat = profA.categories?.[0];
    if (!cat?.id) {
        throw new Error('Contractor 1 must have at least 1 category');
    }

    return {
        tokA,
        idA: String(profA.id),
        categoryId: cat.id,
        categoryName: cat.name,
    };
}

export interface DualContractorContext {
    tokA: string;
    idA: string;
    tokB: string;
    idB: string;
    categoryId: string;
    categoryName: string;
}

export async function ensureDualContractorSessions(cleanup: CleanupRegistry): Promise<DualContractorContext> {
    const env = getEnv();
    const authApi = new ToworkAuthApi();
    const contractorsApi = new ContractorsApi();

    const { token: tokA } = await contractorsApi.ensureContractorSession(
        requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
        requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
        cleanup
    );
    const profA = await authApi.getContractorProfile(tokA);

    const { token: tokB } = await contractorsApi.ensureContractorSession(
        requireDefined(env.DS_CONTRACTOR_2_PHONE, 'Missing DS_CONTRACTOR_2_PHONE'),
        requireDefined(env.DS_CONTRACTOR_2_OTP, 'Missing DS_CONTRACTOR_2_OTP'),
        cleanup
    );
    const profB = await authApi.getContractorProfile(tokB);

    const cat = profA.categories?.[0];
    if (!cat?.id) {
        throw new Error('Contractor 1 must have at least 1 category');
    }

    return {
        tokA,
        idA: String(profA.id),
        tokB,
        idB: String(profB.id),
        categoryId: cat.id,
        categoryName: cat.name,
    };
}

/**
 * Temporarily disables `is_security_check_required` on the HR test company so near-now (<60h)
 * shifts can be applied to and started immediately, restoring the original setting in `CleanupRegistry`.
 */
export async function disableSecurityCheckTemporarily(
    ordersApi: OrdersApi,
    securityApi: CompanySecurityApi,
    cleanup: CleanupRegistry
): Promise<void> {
    const hrProfile = await ordersApi.getHrProfile();
    const companyId = hrProfile.company.id;
    const rawCompany = await securityApi.getCompanyRaw(companyId);
    if (
        !rawCompany.ok ||
        !rawCompany.data ||
        typeof rawCompany.data !== 'object' ||
        !('is_security_check_required' in rawCompany.data)
    ) {
        // Environments without #23556 (e.g. staging V23) do not expose or enforce order security_check.
        return;
    }
    const snapshot = await securityApi.snapshotCompanySecurity(companyId);
    if (snapshot.is_security_check_required) {
        await securityApi.updateCompanySecurity(companyId, { is_security_check_required: false });
        cleanup.register(`restore security check on company ${companyId}`, async () => {
            await securityApi.restoreCompanySecurity(companyId, snapshot);
        });
    }
}

export async function createActiveOrderWithCleanup(
    ordersApi: OrdersApi,
    cleanup: CleanupRegistry,
    options: CreateVacancyOptions
): Promise<{ orderId: string; shiftIds: string[]; shortDescription: string }> {
    const { order } = await ordersApi.createVacancyAsHr(options);
    cleanup.register(`cleanup order ${order.id}`, async () => {
        await ordersApi.cleanupOrderAsCrm(order.id);
    });
    await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
    const detail = await ordersApi.getOrderAsHr(order.id);
    return {
        orderId: order.id,
        shiftIds: (detail.shifts ?? []).map((s) => s.id),
        shortDescription: String(detail.short_description ?? ''),
    };
}

/**
 * Seeds a single ContractorShift on `shiftId` to the exact target status using real API
 * transitions whenever possible, and `DjangoAdminApi.updateContractorShiftStatus` for
 * system/admin-only states (`auto_assigned`, `security_check`, `miss_work`).
 */
export async function seedContractorShiftStatus(params: {
    ordersApi?: OrdersApi;
    shiftsApi: ShiftsApi;
    djangoAdmin?: DjangoAdminApi;
    contractorToken: string;
    contractorId: string;
    orderId: string;
    shiftId: string;
    targetStatus: ContractorShiftStatus;
}): Promise<string> {
    const { ordersApi, shiftsApi, djangoAdmin, contractorToken, contractorId, orderId, shiftId, targetStatus } = params;
    const csId = await shiftsApi.applyToShiftAsContractor(contractorToken, shiftId, orderId);

    if (targetStatus === 'applied') {
        return csId;
    }
    if (targetStatus === 'withdrawn') {
        await shiftsApi.withdrawShiftAsContractor(contractorToken, csId, 'Відмова AQA #23615');
        return csId;
    }
    if (targetStatus === 'security_check' || targetStatus === 'auto_assigned') {
        if (!djangoAdmin) {
            throw new Error(`DjangoAdminApi is required to seed ${targetStatus}`);
        }
        await djangoAdmin.updateContractorShiftStatus(csId, targetStatus);
        return csId;
    }

    await shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, csId);
    await shiftsApi.assignContractorShiftAsHr(contractorId, csId);

    if (targetStatus === 'assigned') {
        return csId;
    }
    if (targetStatus === 'rejected') {
        await shiftsApi.transitShiftAsContractor(contractorToken, csId, 'reject');
        return csId;
    }
    if (targetStatus === 'refused') {
        if (djangoAdmin) {
            await djangoAdmin.updateContractorShiftStatus(csId, 'refused');
            return csId;
        }
        await shiftsApi.refuseContractorShift(contractorId, csId, '', { role: 'hr' });
        return csId;
    }
    if (targetStatus === 'miss_work' || targetStatus === 'refused_auto') {
        if (!djangoAdmin) {
            throw new Error(`DjangoAdminApi is required to seed ${targetStatus}`);
        }
        await djangoAdmin.updateContractorShiftStatus(csId, targetStatus);
        return csId;
    }

    if (ordersApi) {
        const nowMs = Date.now();
        await ordersApi.updateShiftTimesAsCrm(
            orderId,
            shiftId,
            new Date(nowMs - 5 * 60_000).toISOString(),
            new Date(nowMs + 2 * 3600_000).toISOString()
        );
    }

    await shiftsApi.transitShiftAsContractor(contractorToken, csId, 'start');
    if (targetStatus === 'working') {
        return csId;
    }
    if (targetStatus === 'paused') {
        await shiftsApi.transitShiftAsContractor(contractorToken, csId, 'pause');
        return csId;
    }

    await shiftsApi.transitShiftAsContractor(contractorToken, csId, 'stop');
    if (targetStatus === 'completed') {
        return csId;
    }

    await shiftsApi.transitShiftAsContractor(contractorToken, csId, 'report');
    if (targetStatus === 'reported') {
        return csId;
    }

    if (targetStatus === 'agreed' || targetStatus === 'compliance') {
        await shiftsApi.confirmShiftAsHr(csId, targetStatus);
        return csId;
    }

    throw new Error(`Unsupported targetStatus: ${targetStatus}`);
}

export function getOptionalDjangoAdmin(): DjangoAdminApi | undefined {
    return DjangoAdminApi.isConfigured('ds') ? new DjangoAdminApi({ product: 'ds' }) : undefined;
}

export function isAdminOnlyStatus(status: ContractorShiftStatus): boolean {
    return status === 'security_check' || status === 'auto_assigned' || status === 'miss_work';
}

export function filterStatusesForEnv(
    statuses: readonly ContractorShiftStatus[],
    djangoAdmin: DjangoAdminApi | undefined
): ContractorShiftStatus[] {
    return djangoAdmin ? [...statuses] : statuses.filter((s) => !isAdminOnlyStatus(s));
}

export function getExpectedStatusAfterCancel(status: ContractorShiftStatus): ContractorShiftStatus {
    return status === 'working' ||
        status === 'paused' ||
        status === 'completed' ||
        status === 'reported' ||
        status === 'agreed' ||
        status === 'compliance' ||
        status === 'miss_work'
        ? status
        : 'refused_auto';
}

export function pickContractorForIndex(ctx: DualContractorContext, index: number): { token: string; id: string } {
    return index % 2 === 0 ? { token: ctx.tokA, id: ctx.idA } : { token: ctx.tokB, id: ctx.idB };
}

export async function verifyTransitionAuditIfAdmin(
    djangoAdmin: DjangoAdminApi | undefined,
    contractorShiftId: string,
    originalStatus: ContractorShiftStatus,
    isProtected: boolean
): Promise<void> {
    if (!djangoAdmin) return;
    const transitions = await djangoAdmin.listContractorShiftTransitions(contractorShiftId);
    if (isProtected) {
        if (transitions.some((t) => t.toState === 'refused_auto')) {
            throw new Error(
                `Preserved ${originalStatus} shift ${contractorShiftId} must have zero refused_auto transitions`
            );
        }
        return;
    }
    const hasRefuseAuto = transitions.some(
        (t) =>
            t.trigger === 'refuse_auto' &&
            t.fromState === originalStatus &&
            t.toState === 'refused_auto' &&
            (t.description === '' || t.description.toLowerCase().includes('order deactivated'))
    );
    if (!hasRefuseAuto) {
        throw new Error(
            `Cancelled ${originalStatus} shift ${contractorShiftId} must record refuse_auto transition (got: ${JSON.stringify(transitions)})`
        );
    }
}

export function assertConsistentStartCancelRace(startStatus: number, finalShiftStatus: string): void {
    if (startStatus >= 500) {
        throw new Error(`Concurrent start vs cancel returned server error HTTP ${startStatus}`);
    }
    if (finalShiftStatus === 'working') {
        if (startStatus !== 200) {
            throw new Error(`Expected HTTP 200 when start won the race (status=working), got HTTP ${startStatus}`);
        }
        return;
    }
    if (finalShiftStatus === 'refused_auto') {
        if (startStatus !== 400 && startStatus !== 409) {
            throw new Error(
                `Expected HTTP 400/409 when cancel won the race (status=refused_auto), got HTTP ${startStatus}`
            );
        }
        return;
    }
    throw new Error(`Unexpected final shift status after concurrent start vs cancel: "${finalShiftStatus}"`);
}
