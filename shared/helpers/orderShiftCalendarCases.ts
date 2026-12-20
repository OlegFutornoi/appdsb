import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import type { ContractorShiftDetail } from '@shared/api/common/schemas/shift.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';

import type { CompanySecuritySnapshot } from '@shared/api/ds/schemas/companySecurity.schema.js';
import type { MobileShiftQueueItem } from '@shared/api/ds/schemas/shiftQueue.schema.js';
import { ShiftQueueApi } from '@shared/api/ds/shiftQueueApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    buildKyivNightShiftOrderTimeEntry,
    buildKyivOrderTimeEntryForDay,
    getKyivDateOffset,
    toKyivCalendarDateFromIso,
    KYIV_TIMEZONE,
    type KyivOrderTimeEntry,
} from '@shared/helpers/feedCalendarCases.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { NIL_UUID, SECURITY_CHECK_60H_ERROR_TEXT, SECURITY_FUZZ_STRINGS } from '@shared/helpers/securityCheckCases.js';

export type ContractorSession = Awaited<ReturnType<ContractorsApi['ensureContractorSession']>>;
export { NIL_UUID, SECURITY_CHECK_60H_ERROR_TEXT, SECURITY_FUZZ_STRINGS };

/** Distinct hourly rate marker used for fast feed discovery on DS mobile. */
export const SHIFT_CALENDAR_MARKER_RATE = '239';

/** Ukrainian short weekday names matching JS Date.getDay() (0=Sun..6=Sat). */
const UK_SHORT_WEEKDAYS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'] as const;

/**
 * Formats an ISO-8601 timestamp into the Kyiv day-of-week + HH:MM fragment
 * expected in `"Ваша зміна: <Дн>, <HH:MM–HH:MM>"` (e.g. `"Сб, 15:00–20:00"`).
 */
export function formatExpectedYourShiftDateFragment(startIso: string, endIso: string): string {
    const startDate = new Date(startIso);
    const endDate = new Date(endIso);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
        throw new Error(`Invalid ISO timestamps: "${startIso}" / "${endIso}"`);
    }

    const fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: KYIV_TIMEZONE,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    });
    const pickTime = (d: Date): string => {
        const parts = fmt.formatToParts(d);
        const h = parts.find((p) => p.type === 'hour')?.value ?? '00';
        const m = parts.find((p) => p.type === 'minute')?.value ?? '00';
        return `${h === '24' ? '00' : h}:${m}`;
    };

    const kyivDayStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: KYIV_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(startDate);
    const [y, m, d] = kyivDayStr.split('-').map(Number);
    const utcDay = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
    const ukWeekday = UK_SHORT_WEEKDAYS[utcDay];

    return `${ukWeekday}, ${pickTime(startDate)}–${pickTime(endDate)}`;
}

/** Extracts the underlying order-shift UUID from a GET /v1/orders/contractor/shifts/my/ item. */
export function extractOrderShiftId(item: ContractorShiftDetail): string {
    const id = typeof item.shift === 'string' ? item.shift : item.shift?.id;
    if (!id) {
        throw new Error(`Expected shift.id on contractor shift ${item.id}`);
    }
    return id;
}

/** Extracts the Kyiv day-of-month number (1..31) from an ISO timestamp. */
export function getKyivDayNumberFromIso(iso: string): number {
    const kyivDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: KYIV_TIMEZONE,
        day: '2-digit',
    }).format(new Date(iso));
    return Number(kyivDate);
}

export interface ShiftCalendarApplyBvaCase {
    readonly id: string;
    readonly shifts: unknown;
    readonly expectedStatuses: readonly number[];
    readonly description: string;
}

export const SHIFT_CALENDAR_APPLY_BVA_CASES: readonly ShiftCalendarApplyBvaCase[] = [
    {
        id: 'empty-shifts-array',
        shifts: [],
        expectedStatuses: [200, 400],
        description: 'Empty shifts array [] returns 200 no-op or 400 validation error',
    },
    {
        id: 'nil-uuid-shift',
        shifts: [NIL_UUID],
        expectedStatuses: [400, 404],
        description: 'Non-existent nil UUID shift rejected with 400/404',
    },
    {
        id: 'malformed-uuid-shift',
        shifts: ['not-a-valid-uuid'],
        expectedStatuses: [400],
        description: 'Malformed UUID string rejected with 400',
    },
] as const;

export interface ShiftCalendarQueryBvaCase {
    readonly id: string;
    readonly query: Record<string, string>;
    readonly expectedStatuses: readonly number[];
    readonly description: string;
}

export const SHIFT_CALENDAR_QUERY_BVA_CASES: readonly ShiftCalendarQueryBvaCase[] = [
    {
        id: 'invalid-date-start',
        query: { date_start: 'not-a-date' },
        expectedStatuses: [400, 500], // Known minor BE bug: returns 500 on malformed date_start (#23609)
        description: 'Malformed date_start query param rejected (400 or known 500)',
    },
    {
        id: 'invalid-date-end',
        query: { date_end: `${new Date().getUTCFullYear()}-99-99` },
        expectedStatuses: [400],
        description: 'Out-of-range date_end query param rejected with 400',
    },
] as const;

export interface ShiftCalendarFuzzCase {
    readonly id: string;
    readonly payloadValue: string;
    readonly description: string;
}

export const SHIFT_CALENDAR_FUZZ_CASES: readonly ShiftCalendarFuzzCase[] = SECURITY_FUZZ_STRINGS.map((item, idx) => ({
    id: `fuzz-${idx + 1}`,
    payloadValue: item.value,
    description: item.label,
}));

async function createActiveMultiDayOrder(
    cleanup: CleanupRegistry,
    options: {
        testId: string;
        hourlyRate: string;
        orderTime: Array<KyivOrderTimeEntry['orderTimeEntry']>;
        extraPayloadFields?: Record<string, unknown>;
    }
): Promise<{ orderId: string; orderName: string }> {
    const ordersApi = new OrdersApi();
    const contractorsApi = new ContractorsApi();
    const leafCategories = await contractorsApi.getLeafCategories();
    const category = leafCategories[0];
    if (!category) {
        throw new Error('Expected at least 1 leaf category');
    }

    const created = await ordersApi.createVacancyAsHr({
        categoryId: category.id,
        categoryName: category.name,
        testId: options.testId,
        hourlyRate: options.hourlyRate,
        extraPayloadFields: {
            order_time: options.orderTime,
            ...(options.extraPayloadFields ?? {}),
        },
    });
    cleanup.register(`cleanup order ${created.order.id}`, async () => {
        await ordersApi.cleanupOrderAsCrm(created.order.id);
    });
    await ordersApi.changeOrderStatusAsCrm(created.order.id, 'active');

    return { orderId: created.order.id, orderName: created.order.name };
}

export interface MultiDaySeedResult {
    orderId: string;
    orderName: string;
    shifts: MobileShiftQueueItem[];
    scheduledDates: string[];
    gapDates: string[];
    postOvernightPhantomDate: string;
    daytimeShiftIds: string[];
    eveningShiftId: string;
    overnightShiftIds: string[];
    expectedNightByShiftId: Map<string, boolean>;
}

/**
 * Seeds D2: 7 scheduled days (Day+3, Day+5, Day+6, Day+7, Day+8, Day+9 [21:00–04:00], Day+11 [23:00–03:00])
 * omitting gap days Day+4, Day+10 and post-overnight Day+12.
 */
export async function seedOrderShiftCalendarMultiDay(
    cleanup: CleanupRegistry,
    options?: { prefix?: string; hourlyRate?: string }
): Promise<MultiDaySeedResult> {
    const queueApi = new ShiftQueueApi();
    const rate = options?.hourlyRate ?? SHIFT_CALENDAR_MARKER_RATE;
    const prefix = options?.prefix ?? 'AQA-SHIFTCAL-D2';

    const d3a = buildKyivOrderTimeEntryForDay(3, { startTime: '09:00', endTime: '13:00', hourlyRate: rate, amount: 2 });
    const d3b = buildKyivOrderTimeEntryForDay(3, { startTime: '14:00', endTime: '18:00', hourlyRate: rate, amount: 2 });
    const d5 = buildKyivOrderTimeEntryForDay(5, { startTime: '18:00', endTime: '22:00', hourlyRate: rate, amount: 2 });
    const d6 = buildKyivOrderTimeEntryForDay(6, { startTime: '10:00', endTime: '14:00', hourlyRate: rate, amount: 2 });
    const d7 = buildKyivOrderTimeEntryForDay(7, { startTime: '10:00', endTime: '14:00', hourlyRate: rate, amount: 2 });
    const d8 = buildKyivOrderTimeEntryForDay(8, { startTime: '10:00', endTime: '14:00', hourlyRate: rate, amount: 2 });
    const d9 = buildKyivNightShiftOrderTimeEntry(9, {
        startTime: '21:00',
        endTime: '04:00',
        hourlyRate: rate,
        amount: 2,
    });
    const d11 = buildKyivNightShiftOrderTimeEntry(11, {
        startTime: '23:00',
        endTime: '03:00',
        hourlyRate: rate,
        amount: 2,
    });

    const { orderId, orderName } = await createActiveMultiDayOrder(cleanup, {
        testId: `${prefix}-${Date.now()}`,
        hourlyRate: rate,
        extraPayloadFields: { is_security_check_required: false },
        orderTime: [
            d3a.orderTimeEntry,
            d3b.orderTimeEntry,
            d5.orderTimeEntry,
            d6.orderTimeEntry,
            d7.orderTimeEntry,
            d8.orderTimeEntry,
            d9.orderTimeEntry,
            d11.orderTimeEntry,
        ],
    });

    const shifts = await pollUntil(
        async () => {
            const list = await queueApi.getV2OrderShifts(orderId, { actor: 'anon' });
            return list.length === 8 ? list : null;
        },
        { timeoutMs: 15_000, intervalMs: 500, description: 'D2 multi-day shifts ready' }
    );

    const timeFormatter = new Intl.DateTimeFormat('en-GB', {
        timeZone: KYIV_TIMEZONE,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    });
    const expectedNightByShiftId = new Map<string, boolean>();
    const planned = [d3a, d3b, d5, d6, d7, d8, d9, d11];
    const shiftIds = planned.map((entry) => {
        const matches = shifts.filter((shift) => {
            const start = new Date(shift.date_start);
            return (
                toKyivCalendarDateFromIso(shift.date_start) === entry.dateStr &&
                timeFormatter.format(start) === entry.startTime
            );
        });
        if (matches.length !== 1) throw new Error(`Expected one shift on ${entry.dateStr} at ${entry.startTime}`);
        const id = matches[0].id;
        expectedNightByShiftId.set(id, entry === d9);
        return id;
    });

    return {
        orderId,
        orderName,
        shifts,
        scheduledDates: [d3a.dateStr, d5.dateStr, d6.dateStr, d7.dateStr, d8.dateStr, d9.dateStr, d11.dateStr],
        gapDates: [getKyivDateOffset(4), getKyivDateOffset(10)],
        postOvernightPhantomDate: getKyivDateOffset(12),
        daytimeShiftIds: shiftIds.slice(0, 2),
        eveningShiftId: shiftIds[2],
        overnightShiftIds: shiftIds.slice(-2),
        expectedNightByShiftId,
    };
}

export interface QueueRecoverySeedResult {
    orderId: string;
    orderName: string;
    fullShift: MobileShiftQueueItem;
    freeShift: MobileShiftQueueItem;
    raceShift?: MobileShiftQueueItem;
}

/**
 * Seeds D3: Day+3 S_FULL (09:00–13:00, count=1, Actor A assigned -> is_full=true),
 * Day+4 S_FREE (14:00–18:00, count=2, is_full=false), and optional S_RACE (Day+5, count=1, initially free).
 */
export async function seedOrderShiftCalendarQueueRecovery(
    cleanup: CleanupRegistry,
    actorASession: ContractorSession,
    options?: { includeRaceShift?: boolean; prefix?: string; hourlyRate?: string }
): Promise<QueueRecoverySeedResult> {
    const shiftsApi = new ShiftsApi();
    const queueApi = new ShiftQueueApi();
    const rate = options?.hourlyRate ?? SHIFT_CALENDAR_MARKER_RATE;
    const prefix = options?.prefix ?? 'AQA-SHIFTCAL-D3';

    const dFull = buildKyivOrderTimeEntryForDay(3, {
        startTime: '09:00',
        endTime: '13:00',
        hourlyRate: rate,
        amount: 1,
    });
    const dFree = buildKyivOrderTimeEntryForDay(4, {
        startTime: '14:00',
        endTime: '18:00',
        hourlyRate: rate,
        amount: 2,
    });
    const orderTime = [dFull.orderTimeEntry, dFree.orderTimeEntry];
    const dRace = options?.includeRaceShift
        ? buildKyivOrderTimeEntryForDay(5, { startTime: '10:00', endTime: '14:00', hourlyRate: rate, amount: 1 })
        : null;
    if (dRace) {
        orderTime.push(dRace.orderTimeEntry);
    }

    const { orderId, orderName } = await createActiveMultiDayOrder(cleanup, {
        testId: `${prefix}-${Date.now()}`,
        hourlyRate: rate,
        orderTime,
        extraPayloadFields: { is_security_check_required: false },
    });

    const expectedCount = dRace ? 3 : 2;
    const initialShifts = await pollUntil(
        async () => {
            const list = await queueApi.getV2OrderShifts(orderId, { actor: 'anon' });
            return list.length === expectedCount ? list : null;
        },
        { timeoutMs: 15_000, intervalMs: 500, description: 'D3 initial shifts ready' }
    );

    const fullShiftInit = initialShifts.find((s) => s.date_start.includes(dFull.dateStr));
    if (!fullShiftInit) {
        throw new Error('D3 full shift not found');
    }

    const fullApplyId = await shiftsApi.applyToShiftAsContractor(actorASession.token, fullShiftInit.id, orderId);
    await shiftsApi.resolveSecurityCheckIfNeeded(actorASession.token, fullApplyId);
    await shiftsApi.assignContractorShiftAsHr(actorASession.contractorId, fullApplyId);

    const readyShifts = await pollUntil(
        async () => {
            const list = await queueApi.getV2OrderShifts(orderId, { actor: 'anon' });
            const f = list.find((s) => s.id === fullShiftInit.id);
            return f?.is_full ? list : null;
        },
        { timeoutMs: 15_000, intervalMs: 500, description: 'D3 full shift occupied by Actor A' }
    );

    const fullShift = readyShifts.find((s) => s.id === fullShiftInit.id)!;
    const freeShift = readyShifts.find((s) => s.date_start.includes(dFree.dateStr))!;
    const raceShift = dRace ? readyShifts.find((s) => s.date_start.includes(dRace.dateStr)) : undefined;

    return {
        orderId,
        orderName,
        fullShift,
        freeShift,
        raceShift,
    };
}

export interface SecurityScenarioSeedResult {
    companyId: string;
    snapshot: CompanySecuritySnapshot;
    contractorB: ContractorSession;
    securityOrderId: string;
    securityOrderName: string;
    blockedShift: MobileShiftQueueItem;
    allowedShift: MobileShiftQueueItem;
    negativeControlOrderId: string;
    negativeControlShift: MobileShiftQueueItem;
    restoreSecurity: () => Promise<void>;
}

/**
 * Seeds D4 + D5: snapshots company security, enables is_security_check_required=true,
 * recreates fresh unverified slot-2 contractor B, seeds security order (Day+1 <60h blocked,
 * Day+4 >=60h allowed) + negative control order (is_security_check_required=false).
 */
export async function seedOrderShiftCalendarSecurityScenario(
    cleanup: CleanupRegistry,
    options?: { prefix?: string; hourlyRate?: string }
): Promise<SecurityScenarioSeedResult> {
    const env = getEnv();
    if (!env.DS_CONTRACTOR_2_PHONE || !env.DS_CONTRACTOR_2_OTP) {
        throw new Error('DS_CONTRACTOR_2_PHONE and DS_CONTRACTOR_2_OTP are required for D4/D5');
    }

    const ordersApi = new OrdersApi();
    const contractorsApi = new ContractorsApi();
    const securityApi = new CompanySecurityApi();
    const queueApi = new ShiftQueueApi();
    const hrProfile = await ordersApi.getHrProfile();
    const companyId = hrProfile.company.id;
    const rate = options?.hourlyRate ?? SHIFT_CALENDAR_MARKER_RATE;
    const prefix = options?.prefix ?? 'AQA-SHIFTCAL-D5';

    const snapshot = await securityApi.snapshotCompanySecurity(companyId);
    const restoreSecurity = async (): Promise<void> => {
        await securityApi.restoreCompanySecurity(companyId, snapshot).catch(() => {});
    };

    await securityApi.updateCompanySecurity(companyId, { is_security_check_required: true });

    await contractorsApi.deleteByPhoneIfExists(env.DS_CONTRACTOR_2_PHONE);
    const createdContractor = await contractorsApi.createViaCrm({
        phone: env.DS_CONTRACTOR_2_PHONE,
        first_name: 'AQA',
        last_name: 'ShiftCalSec',
    });
    cleanup.register(`cleanup contractor ${createdContractor.contractor.id}`, async () => {
        await contractorsApi.deleteByPhoneIfExists(env.DS_CONTRACTOR_2_PHONE!);
    });

    const contractorB = await contractorsApi.ensureContractorSession(
        env.DS_CONTRACTOR_2_PHONE,
        env.DS_CONTRACTOR_2_OTP,
        cleanup
    );

    const dBlocked = buildKyivOrderTimeEntryForDay(1, {
        startTime: '12:00',
        endTime: '16:00',
        hourlyRate: rate,
        amount: 2,
    });
    const dAllowed = buildKyivOrderTimeEntryForDay(4, {
        startTime: '12:00',
        endTime: '16:00',
        hourlyRate: rate,
        amount: 2,
    });

    const secOrder = await createActiveMultiDayOrder(cleanup, {
        testId: `${prefix}-SEC-${Date.now()}`,
        hourlyRate: rate,
        orderTime: [dBlocked.orderTimeEntry, dAllowed.orderTimeEntry],
    });

    const negOrder = await createActiveMultiDayOrder(cleanup, {
        testId: `${prefix}-NEG-${Date.now()}`,
        hourlyRate: rate,
        orderTime: [dBlocked.orderTimeEntry],
        extraPayloadFields: { is_security_check_required: false },
    });

    const secShifts = await pollUntil(
        async () => {
            const list = await queueApi.getV2OrderShifts(secOrder.orderId, {
                actor: 'contractor',
                token: contractorB.token,
            });
            const b = list.find((s) => s.date_start.includes(dBlocked.dateStr));
            const a = list.find((s) => s.date_start.includes(dAllowed.dateStr));
            return b && a && b.can_apply === false && a.can_apply === true ? { b, a } : null;
        },
        { timeoutMs: 15_000, intervalMs: 500, description: 'D5 security shifts can_apply states' }
    );

    const negShifts = await pollUntil(
        async () => {
            const list = await queueApi.getV2OrderShifts(negOrder.orderId, {
                actor: 'contractor',
                token: contractorB.token,
            });
            return list.length === 1 && list[0].can_apply === true ? list[0] : null;
        },
        { timeoutMs: 15_000, intervalMs: 500, description: 'D5 negative control shift can_apply=true' }
    );

    return {
        companyId,
        snapshot,
        contractorB,
        securityOrderId: secOrder.orderId,
        securityOrderName: secOrder.orderName,
        blockedShift: secShifts.b,
        allowedShift: secShifts.a,
        negativeControlOrderId: negOrder.orderId,
        negativeControlShift: negShifts,
        restoreSecurity,
    };
}

export interface StatusScenarioSeedResult {
    orderId: string;
    orderName: string;
    confirmedShift: MobileShiftQueueItem;
    sameDayPendingShift: MobileShiftQueueItem;
    pendingFreeShift: MobileShiftQueueItem;
    queuedFullShift: MobileShiftQueueItem;
}

/**
 * Seeds D6:
 * - Day+3: S_CONFIRMED (10:00–14:00, Actor B assigned) + S_SAME_DAY_PENDING (15:00–19:00, Actor B applied)
 * - Day+4: S_PENDING_FREE (11:00–15:00, Actor B applied)
 * - Day+5: S_QUEUED_FULL (12:00–16:00, count=1, Actor A assigned -> is_full=true, Actor B applied -> in queue)
 */
export async function seedOrderShiftCalendarStatusScenario(
    cleanup: CleanupRegistry,
    actorASession: ContractorSession,
    actorBSession: ContractorSession,
    options?: { prefix?: string; hourlyRate?: string }
): Promise<StatusScenarioSeedResult> {
    const shiftsApi = new ShiftsApi();
    const queueApi = new ShiftQueueApi();
    const rate = options?.hourlyRate ?? SHIFT_CALENDAR_MARKER_RATE;
    const prefix = options?.prefix ?? 'AQA-SHIFTCAL-D6';

    const d3Conf = buildKyivOrderTimeEntryForDay(3, {
        startTime: '10:00',
        endTime: '14:00',
        hourlyRate: rate,
        amount: 2,
    });
    const d3Pend = buildKyivOrderTimeEntryForDay(3, {
        startTime: '15:00',
        endTime: '19:00',
        hourlyRate: rate,
        amount: 2,
    });
    const d4Pend = buildKyivOrderTimeEntryForDay(4, {
        startTime: '11:00',
        endTime: '15:00',
        hourlyRate: rate,
        amount: 2,
    });
    const d5Queue = buildKyivOrderTimeEntryForDay(5, {
        startTime: '12:00',
        endTime: '16:00',
        hourlyRate: rate,
        amount: 1,
    });

    const { orderId, orderName } = await createActiveMultiDayOrder(cleanup, {
        testId: `${prefix}-${Date.now()}`,
        hourlyRate: rate,
        orderTime: [d3Conf.orderTimeEntry, d3Pend.orderTimeEntry, d4Pend.orderTimeEntry, d5Queue.orderTimeEntry],
        extraPayloadFields: { is_security_check_required: false },
    });

    const shifts = await pollUntil(
        async () => {
            const list = await queueApi.getV2OrderShifts(orderId, { actor: 'anon' });
            return list.length === 4 ? list : null;
        },
        { timeoutMs: 15_000, intervalMs: 500, description: 'D6 status scenario shifts ready' }
    );

    const confirmedShift =
        shifts.find((s) => s.date_start.includes(d3Conf.dateStr) && s.date_start.includes('10:00')) ?? shifts[0];
    const sameDayPendingShift = shifts.find(
        (s) => s.date_start.includes(d3Pend.dateStr) && s.id !== confirmedShift.id
    )!;
    const pendingFreeShift = shifts.find((s) => s.date_start.includes(d4Pend.dateStr))!;
    const queuedFullShiftInit = shifts.find((s) => s.date_start.includes(d5Queue.dateStr))!;

    // Actor A occupies Day+5 so it becomes full
    const actorAApplyId = await shiftsApi.applyToShiftAsContractor(
        actorASession.token,
        queuedFullShiftInit.id,
        orderId
    );
    await shiftsApi.resolveSecurityCheckIfNeeded(actorASession.token, actorAApplyId);
    await shiftsApi.assignContractorShiftAsHr(actorASession.contractorId, actorAApplyId);

    // Actor B applies to all 4 shifts, then HR assigns Actor B to Day+3 confirmed
    const confirmedApplyId = await shiftsApi.applyToShiftAsContractor(actorBSession.token, confirmedShift.id, orderId);
    for (const shiftId of [sameDayPendingShift.id, pendingFreeShift.id, queuedFullShiftInit.id]) {
        await shiftsApi.applyToShiftAsContractor(actorBSession.token, shiftId, orderId);
    }
    await shiftsApi.resolveSecurityCheckIfNeeded(actorBSession.token, confirmedApplyId);
    await shiftsApi.assignContractorShiftAsHr(actorBSession.contractorId, confirmedApplyId);

    const updatedShifts = await pollUntil(
        async () => {
            const list = await queueApi.getV2OrderShifts(orderId, {
                actor: 'contractor',
                token: actorBSession.token,
            });
            const q = list.find((s) => s.id === queuedFullShiftInit.id);
            return q?.is_full ? list : null;
        },
        { timeoutMs: 15_000, intervalMs: 500, description: 'D6 queued full shift ready' }
    );

    return {
        orderId,
        orderName,
        confirmedShift: updatedShifts.find((s) => s.id === confirmedShift.id)!,
        sameDayPendingShift: updatedShifts.find((s) => s.id === sameDayPendingShift.id)!,
        pendingFreeShift: updatedShifts.find((s) => s.id === pendingFreeShift.id)!,
        queuedFullShift: updatedShifts.find((s) => s.id === queuedFullShiftInit.id)!,
    };
}
