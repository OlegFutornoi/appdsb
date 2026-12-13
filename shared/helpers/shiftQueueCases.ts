import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { ShiftQueueApi } from '@shared/api/ds/shiftQueueApi.js';
import type { MobileShiftQueueItem } from '@shared/api/ds/schemas/shiftQueue.schema.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { getKyivDateOffset } from '@shared/helpers/feedCalendarCases.js';
import { pollUntil } from '@shared/helpers/polling.js';

export const SHIFT_QUEUE_NIL_UUID = '00000000-0000-0000-0000-000000000000';

export interface ShiftQueueUuidBvaCase {
    label: string;
    orderId: string;
    expectedStatuses: readonly number[];
}

export const SHIFT_QUEUE_UUID_BVA_CASES: readonly ShiftQueueUuidBvaCase[] = [
    {
        label: 'nil UUID (non-existent order)',
        orderId: SHIFT_QUEUE_NIL_UUID,
        expectedStatuses: [400, 404],
    },
    {
        label: 'malformed non-UUID string',
        orderId: 'not-a-valid-uuid',
        expectedStatuses: [400, 404],
    },
    {
        label: 'numeric order ID',
        orderId: '123456',
        expectedStatuses: [400, 404],
    },
];

export interface ShiftQueueDateBvaCase {
    label: string;
    query: Record<string, string>;
    expectedStatuses: readonly number[];
}

export const SHIFT_QUEUE_DATE_BVA_CASES: readonly ShiftQueueDateBvaCase[] = [
    {
        label: 'malformed date_start (non-ISO)',
        query: { date_start: '32-13-2026' },
        expectedStatuses: [200, 400],
    },
    {
        label: 'malformed date_end (literal null)',
        query: { date_end: 'null' },
        expectedStatuses: [200, 400],
    },
    {
        label: 'inverted range (date_start > date_end)',
        query: { date_start: '2099-12-31', date_end: '2020-01-01' },
        expectedStatuses: [200, 400],
    },
    {
        label: 'empty string date_start',
        query: { date_start: '' },
        expectedStatuses: [200, 400],
    },
];

export interface ShiftQueueFuzzCase {
    label: string;
    query: Record<string, string>;
}

export const SHIFT_QUEUE_SECURITY_FUZZ_CASES: readonly ShiftQueueFuzzCase[] = [
    {
        label: 'SQLi in date_start',
        query: { date_start: "2026-01-01' OR '1'='1" },
    },
    {
        label: 'XSS payload in date_end',
        query: { date_end: '<script>alert(1)</script>' },
    },
    {
        label: 'oversized query string in date_start',
        query: { date_start: 'A'.repeat(512) },
    },
];

const FORBIDDEN_PUBLIC_QUEUE_KEYS = new Set([
    'security_name',
    'security_contact',
    'accepted_contractor_shifts',
    'phone',
    'email',
]);

/**
 * Recursively asserts that anonymous public v2 shift queue responses never expose
 * HR security contacts, contractor phone/email PII, or internal accepted_contractor_shifts IDs.
 */
export function assertNoQueuePiiLeak(payload: unknown, forbiddenSentinels: readonly string[], context: string): void {
    const activeSentinels = forbiddenSentinels.filter((s) => s.trim().length > 0);
    const visited = new WeakSet<object>();

    const walk = (node: unknown, currentPath: string): void => {
        if (typeof node === 'string') {
            for (const sentinel of activeSentinels) {
                if (node.includes(sentinel)) {
                    throw new Error(`PII leak in ${context}: sentinel detected at ${currentPath}`);
                }
            }
            return;
        }
        if (!node || typeof node !== 'object' || visited.has(node)) {
            return;
        }
        visited.add(node);

        if (Array.isArray(node)) {
            for (let i = 0; i < node.length; i++) {
                walk(node[i], `${currentPath}[${i}]`);
            }
            return;
        }

        for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
            const nextPath = `${currentPath}.${key}`;
            if (FORBIDDEN_PUBLIC_QUEUE_KEYS.has(key)) {
                throw new Error(`Sensitive key leak in ${context}: "${key}" exposed at ${nextPath}`);
            }
            walk(value, nextPath);
        }
    };

    walk(payload, '$');
}

export interface SeededShiftQueueScenario {
    orderId: string;
    orderName: string;
    testId: string;
    primaryDayStr: string;
    primaryDayNumber: string;
    secondaryDayStr: string;
    fullShiftId: string;
    fullShiftTimeLabel: string;
    freeShiftId: string;
    freeShiftTimeLabel: string;
    partialShiftId: string;
    actorA: { token: string; contractorId: string; phone: string };
    actorB: { token: string; contractorId: string; phone: string };
}

export interface SeedShiftQueueOptions {
    testId: string;
    cleanup: CleanupRegistry;
    dayOffset?: number;
    includePartialShift?: boolean;
    hourlyRate?: string;
}

/**
 * Stage B API-first seeder for DS Shift Queue (#23610).
 * Creates an active multi-shift order on Day+offset (Kyiv time) and assigns Actor A to:
 * - S_FULL (09:00-13:00, count_employees=1) -> assigned_count=1, applications_count=0, is_full=true
 * - S_FREE (14:00-18:00, count_employees=2) -> assigned_count=0, applications_count=0, is_full=false
 * - S_PARTIAL (optional, Day+offset+1 10:00-14:00, count_employees=2) -> assigned_count=1, applications_count=0, is_full=false
 */
export async function seedShiftQueueScenario(options: SeedShiftQueueOptions): Promise<SeededShiftQueueScenario> {
    const env = getEnv();
    if (
        !env.DS_CONTRACTOR_1_PHONE ||
        !env.DS_CONTRACTOR_1_OTP ||
        !env.DS_CONTRACTOR_2_PHONE ||
        !env.DS_CONTRACTOR_2_OTP
    ) {
        throw new Error(`Missing DS_CONTRACTOR_1_PHONE/OTP or DS_CONTRACTOR_2_PHONE/OTP for TEST_ENV=${env.TEST_ENV}`);
    }

    const ordersApi = new OrdersApi();
    const shiftsApi = new ShiftsApi();
    const contractorsApi = new ContractorsApi();
    const queueApi = new ShiftQueueApi();

    const actorA = await contractorsApi.ensureContractorSession(
        env.DS_CONTRACTOR_1_PHONE,
        env.DS_CONTRACTOR_1_OTP,
        options.cleanup
    );
    const actorB = await contractorsApi.ensureContractorSession(
        env.DS_CONTRACTOR_2_PHONE,
        env.DS_CONTRACTOR_2_OTP,
        options.cleanup
    );

    const categories = await contractorsApi.getLeafCategories();
    const category = requireDefined(categories[0], 'Expected at least 1 leaf category for shift-queue setup');

    const dayOffset = options.dayOffset ?? 3;
    const primaryDayStr = getKyivDateOffset(dayOffset);
    const secondaryDayStr = getKyivDateOffset(dayOffset + 1);
    const primaryDayNumber = String(Number(primaryDayStr.split('-')[2]));

    const includePartial = options.includePartialShift ?? true;
    const hourlyRate = options.hourlyRate ?? '220';
    const orderTimeBlocks: Array<Record<string, unknown>> = [
        {
            shift_period: [primaryDayStr, primaryDayStr],
            shifts: [
                { start: '09:00', end: '13:00', amount: 1 },
                { start: '14:00', end: '18:00', amount: 2 },
            ],
            hourly_rate: hourlyRate,
        },
    ];
    if (includePartial) {
        orderTimeBlocks.push({
            shift_period: [secondaryDayStr, secondaryDayStr],
            shifts: [{ start: '10:00', end: '14:00', amount: 2 }],
            hourly_rate: hourlyRate,
        });
    }

    const { order } = await ordersApi.createVacancyAsHr({
        categoryId: category.id,
        categoryName: category.name,
        testId: options.testId,
        explicitSchedule: {
            dateStr: primaryDayStr,
            startTime: '09:00',
            endTime: '13:00',
        },
        amount: 1,
        hourlyRate,
        extraPayloadFields: {
            order_time: orderTimeBlocks,
        },
    });

    options.cleanup.register(`cleanup shift-queue order ${order.id}`, async () => {
        await ordersApi.cleanupOrderAsCrm(order.id);
    });

    await ordersApi.changeOrderStatusAsCrm(order.id, 'active');

    const initialShifts = await queueApi.getV2OrderShifts(order.id, {
        actor: 'contractor',
        token: actorA.token,
    });

    const fullShift = requireDefined(
        initialShifts.find((s) => s.count_employees === 1 && s.date_start.startsWith(primaryDayStr)),
        `Full shift (count_employees=1 on ${primaryDayStr}) not found on order ${order.id}`
    );
    const freeShift = requireDefined(
        initialShifts.find((s) => s.count_employees === 2 && s.date_start.startsWith(primaryDayStr)),
        `Free shift (count_employees=2 on ${primaryDayStr}) not found on order ${order.id}`
    );
    const partialShift = includePartial
        ? requireDefined(
              initialShifts.find((s) => s.count_employees === 2 && s.date_start.startsWith(secondaryDayStr)),
              `Partial shift (count_employees=2 on ${secondaryDayStr}) not found on order ${order.id}`
          )
        : null;

    // Assign Actor A to S_FULL so S_FULL becomes is_full=true (1/1)
    const fullApplyId = await shiftsApi.applyToShiftAsContractor(actorA.token, fullShift.id, order.id);
    await shiftsApi.resolveSecurityCheckIfNeeded(actorA.token, fullApplyId);
    await shiftsApi.assignContractorShiftAsHr(actorA.contractorId, fullApplyId);

    // Optionally assign Actor A to S_PARTIAL so S_PARTIAL becomes 1/2 (is_full=false)
    if (partialShift) {
        const partialApplyId = await shiftsApi.applyToShiftAsContractor(actorA.token, partialShift.id, order.id);
        await shiftsApi.resolveSecurityCheckIfNeeded(actorA.token, partialApplyId);
        await shiftsApi.assignContractorShiftAsHr(actorA.contractorId, partialApplyId);
    }

    // Wait via pollUntil for backend counters to reflect S_FULL is_full=true
    await pollUntil<MobileShiftQueueItem | null>(
        async () => {
            const shifts = await queueApi.getV2OrderShifts(order.id, {
                actor: 'contractor',
                token: actorB.token,
            });
            const s = shifts.find((item) => item.id === fullShift.id);
            return s && s.is_full && s.assigned_count === 1 && s.applications_count === 0 ? s : null;
        },
        { timeoutMs: 15_000, intervalMs: 500, description: `S_FULL (${fullShift.id}) to reach is_full=true` }
    );

    return {
        orderId: order.id,
        orderName: order.name,
        testId: options.testId,
        primaryDayStr,
        primaryDayNumber,
        secondaryDayStr,
        fullShiftId: fullShift.id,
        fullShiftTimeLabel: '09:00',
        freeShiftId: freeShift.id,
        freeShiftTimeLabel: '14:00',
        partialShiftId: partialShift?.id ?? '',
        actorA: { ...actorA, phone: env.DS_CONTRACTOR_1_PHONE },
        actorB: { ...actorB, phone: env.DS_CONTRACTOR_2_PHONE },
    };
}
