import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorSecurityChecksApi } from '@shared/api/ds/contractorSecurityChecksApi.js';
import type { CrmOrderInvite, InviteStatus, MobileInviteDetail } from '@shared/api/common/schemas/invite.schema.js';
import type { OrderEntity } from '@shared/api/common/schemas/order.schema.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { SECURITY_FUZZ_PAYLOADS } from '@shared/helpers/testDataGenerators.js';

export interface KyivCalendarDate {
    dateStr: string;
    dayOfMonth: number;
}

export interface SafeTodayShiftWindow {
    date: KyivCalendarDate;
    regularStart: string;
    regularEnd: string;
    inviteStart: string;
    inviteEnd: string;
    isToday: boolean;
}

export const DS_INVITE_NIL_UUID = '00000000-0000-4000-8000-000000000000';

export const DS_INVITE_INVALID_UUID_CASES: ReadonlyArray<{ label: string; value: string }> = [
    { label: 'malformed string', value: 'not-a-uuid' },
    { label: 'numeric string', value: '12345' },
    { label: 'non-existent nil uuid', value: DS_INVITE_NIL_UUID },
];

export const DS_INVITE_INVALID_ACTION_CASES: ReadonlyArray<{ label: string; body: Record<string, unknown> }> = [
    { label: 'unknown action enum', body: { action: 'invalid_action' } },
    { label: 'empty action string', body: { action: '' } },
    { label: 'missing action key', body: {} },
    { label: 'confirm with empty shift_ids', body: { action: 'confirm', shift_ids: [] } },
    { label: 'confirm with nil shift_id', body: { action: 'confirm', shift_ids: [DS_INVITE_NIL_UUID] } },
    { label: 'confirm with malformed shift_id', body: { action: 'confirm', shift_ids: ['not-a-uuid'] } },
];

export const DS_INVITE_DATE_FILTER_BVA_CASES: ReadonlyArray<{
    label: string;
    query: Record<string, string>;
}> = [
    { label: 'malformed date_start', query: { date_start: 'not-a-date' } },
    { label: 'malformed date_end', query: { date_end: '99-99-9999' } },
    { label: 'inverted date range', query: { date_start: '2099-12-31', date_end: '2020-01-01' } },
];

export const DS_INVITE_FUZZ_PAYLOADS: ReadonlyArray<string> = [
    ...SECURITY_FUZZ_PAYLOADS.map((p) => p.value),
    'A'.repeat(512),
    '\u200B\u0000',
];

export function computeFutureKyivDate(daysAhead: number): KyivCalendarDate {
    const target = new Date(Date.now() + daysAhead * 86_400_000);
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(target);
    const year = parts.find((p) => p.type === 'year')?.value ?? '';
    const month = parts.find((p) => p.type === 'month')?.value ?? '';
    const day = parts.find((p) => p.type === 'day')?.value ?? '';
    return {
        dateStr: `${year}-${month}-${day}`,
        dayOfMonth: Number(day),
    };
}

function getCurrentKyivHour(): number {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Kyiv',
        hour: '2-digit',
        hour12: false,
    }).formatToParts(new Date());
    return Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
}

function formatHour(hour: number): string {
    return `${String(hour).padStart(2, '0')}:00`;
}

/**
 * Computes two non-overlapping future-safe slots on the current Kyiv date (`n+0`) whenever possible
 * (before 18:00 Kyiv), falling back cleanly to `n+1` late in the evening so tests never fail
 * with past-shift validation errors.
 */
export function computeSafeTodayShiftWindow(): SafeTodayShiftWindow {
    const currentHour = getCurrentKyivHour();
    if (currentHour <= 17) {
        const regularStartHour = Math.max(9, currentHour + 1);
        const regularEndHour = regularStartHour + 2;
        const inviteStartHour = regularEndHour + 1;
        const inviteEndHour = Math.min(23, inviteStartHour + 2);
        return {
            date: computeFutureKyivDate(0),
            regularStart: formatHour(regularStartHour),
            regularEnd: formatHour(regularEndHour),
            inviteStart: formatHour(inviteStartHour),
            inviteEnd: formatHour(inviteEndHour),
            isToday: true,
        };
    }

    return {
        date: computeFutureKyivDate(1),
        regularStart: '09:00',
        regularEnd: '12:00',
        inviteStart: '14:00',
        inviteEnd: '18:00',
        isToday: false,
    };
}

export interface SeedRegularScheduledOrderParams {
    ordersApi: OrdersApi;
    shiftsApi: ShiftsApi;
    cleanup: CleanupRegistry;
    contractorId: string;
    contractorToken: string;
    categoryId: string;
    categoryName: string;
    testId: string;
    dateStr: string;
    startTime: string;
    endTime: string;
}

export interface SeededRegularOrderResult {
    order: OrderEntity;
    shiftId: string;
    contractorShiftId: string;
}

/**
 * Seeds a regular open order (D8) and assigns the contractor via API so it appears as a normal
 * scheduled shift inside the mobile "Заплановані" calendar alongside CRM personal invite slots.
 */
export async function cleanupStaleTestCompanyOrders(ordersApi: OrdersApi): Promise<number> {
    const { orderIds } = await ordersApi.listActiveTestCompanyOrderIds();
    let cleaned = 0;
    for (const orderId of orderIds) {
        try {
            await ordersApi.cleanupOrderAsCrm(orderId);
            cleaned += 1;
        } catch (err) {
            console.warn(
                `[dsCrmInvitesCases] Skipping stale order ${orderId} cleanup:`,
                err instanceof Error ? err.message : String(err)
            );
        }
    }
    return cleaned;
}

export async function seedRegularScheduledOrder(
    params: SeedRegularScheduledOrderParams
): Promise<SeededRegularOrderResult> {
    const { order, shiftId } = await params.ordersApi.createVacancyAsHr({
        categoryId: params.categoryId,
        categoryName: params.categoryName,
        testId: params.testId,
        explicitSchedule: {
            dateStr: params.dateStr,
            startTime: params.startTime,
            endTime: params.endTime,
        },
        extraPayloadFields: { is_open: true },
    });
    params.cleanup.register(`cleanup regular order ${order.id}`, async () => {
        await params.ordersApi.cleanupOrderAsCrm(order.id);
    });
    await params.ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

    let contractorShiftId: string;
    try {
        contractorShiftId = await params.shiftsApi.applyToShiftAsContractor(params.contractorToken, shiftId, order.id);
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/Security check required/i.test(msg)) {
            throw err;
        }
        const hrProfile = await params.ordersApi.getHrProfile();
        const securityChecksApi = new ContractorSecurityChecksApi();
        await securityChecksApi.create(params.contractorId, {
            client: hrProfile.company.id,
            status: 'passed',
            comment: 'AQA seedRegularScheduledOrder decoy bypass',
        });
        contractorShiftId = await params.shiftsApi.applyToShiftAsContractor(params.contractorToken, shiftId, order.id);
    }
    await params.shiftsApi.resolveSecurityCheckIfNeeded(params.contractorToken, contractorShiftId);
    const assignRes = await params.shiftsApi.patchOpenShiftRaw(
        params.contractorId,
        { assign: [contractorShiftId], refuse: [] },
        { auth: 'agent' }
    );
    if (!assignRes.ok) {
        throw new Error(
            `PATCH /v1/orders/open-shift/${params.contractorId}/open/ (agent) failed (${assignRes.status})`
        );
    }

    return { order, shiftId, contractorShiftId };
}

export interface CrmAndMobileInviteSnapshot {
    crmInvite: CrmOrderInvite;
    mobileDetail: MobileInviteDetail;
    isInMobileInviteOrders: boolean;
}

/**
 * Fetches both CRM (`GET /v1/orders/order/{id}/invites/`) and Mobile (`GET /v1/mobile/invites/{id}/`
 * & `GET /v1/mobile/invites/orders/`) representations for dual-sided status verification.
 */
export async function fetchCrmAndMobileInviteSnapshot(
    invitesApi: InvitesApi,
    orderId: string,
    inviteId: string,
    contractorToken: string
): Promise<CrmAndMobileInviteSnapshot> {
    const [crmList, mobileDetail, mobileOrders] = await Promise.all([
        invitesApi.listOrderInvitesAsCrm(orderId),
        invitesApi.getMobileInviteDetail(contractorToken, inviteId),
        invitesApi.listMobileInviteOrders(contractorToken),
    ]);
    const crmInvite = crmList.find((item) => item.id === inviteId);
    if (!crmInvite) {
        throw new Error(`Invite ${inviteId} not found in CRM GET /v1/orders/order/${orderId}/invites/`);
    }
    return {
        crmInvite,
        mobileDetail,
        isInMobileInviteOrders: mobileOrders.some((item) => item.invite_id === inviteId),
    };
}

export function assertInviteSnapshotMatchesStatus(
    snapshot: CrmAndMobileInviteSnapshot,
    expectedStatus: InviteStatus,
    options?: { expectedShiftIds?: string[]; expectedRejectReason?: string }
): void {
    if (snapshot.crmInvite.status !== expectedStatus) {
        throw new Error(`Expected CRM invite status "${expectedStatus}", got "${snapshot.crmInvite.status}"`);
    }
    if (snapshot.mobileDetail.status !== expectedStatus) {
        throw new Error(`Expected Mobile invite status "${expectedStatus}", got "${snapshot.mobileDetail.status}"`);
    }
    if (expectedStatus === 'invited' && !snapshot.isInMobileInviteOrders) {
        throw new Error(
            `Expected pending invite ${snapshot.mobileDetail.invite_id} to appear in /mobile/invites/orders/`
        );
    }
    if (expectedStatus !== 'invited' && snapshot.isInMobileInviteOrders) {
        throw new Error(
            `Expected resolved (${expectedStatus}) invite ${snapshot.mobileDetail.invite_id} to leave /mobile/invites/orders/`
        );
    }
    if (options?.expectedShiftIds) {
        const crmIds = snapshot.crmInvite.confirmed_shifts.map((s) => s.id).sort();
        const mobIds = snapshot.mobileDetail.confirmed_shifts.map((s) => s.id).sort();
        const expectedSorted = [...options.expectedShiftIds].sort();
        if (JSON.stringify(crmIds) !== JSON.stringify(expectedSorted)) {
            throw new Error(
                `CRM confirmed_shifts mismatch: expected ${JSON.stringify(expectedSorted)}, got ${JSON.stringify(crmIds)}`
            );
        }
        if (JSON.stringify(mobIds) !== JSON.stringify(expectedSorted)) {
            throw new Error(
                `Mobile confirmed_shifts mismatch: expected ${JSON.stringify(expectedSorted)}, got ${JSON.stringify(mobIds)}`
            );
        }
    }
    if (options?.expectedRejectReason !== undefined) {
        if ((snapshot.crmInvite.reject_reason ?? '') !== options.expectedRejectReason) {
            throw new Error(
                `CRM reject_reason mismatch: expected "${options.expectedRejectReason}", got "${snapshot.crmInvite.reject_reason ?? ''}"`
            );
        }
        if ((snapshot.mobileDetail.reject_reason ?? '') !== options.expectedRejectReason) {
            throw new Error(
                `Mobile reject_reason mismatch: expected "${options.expectedRejectReason}", got "${snapshot.mobileDetail.reject_reason ?? ''}"`
            );
        }
    }
}
