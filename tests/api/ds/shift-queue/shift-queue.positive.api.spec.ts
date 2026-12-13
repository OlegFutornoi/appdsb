import { expect, test } from '@playwright/test';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ShiftQueueApi } from '@shared/api/ds/shiftQueueApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { seedShiftQueueScenario } from '@shared/helpers/shiftQueueCases.js';

test.describe.serial('DS Mobile Shift Queue API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23610', () => {
    test.describe(
        'Smoke shift queue contract & transitions',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@smoke', // level
                '@positive', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-QUEUE-001] GET /v2/orders/order/{id}/shifts/ (auth & anon) and /v1/orders/order/{id}/shifts/ + /v1/orders/order/{id}/ (CRM/HR) return identical queue counters', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const queueApi = new ShiftQueueApi();

                try {
                    const scenario = await seedShiftQueueScenario({
                        testId: `API-QUEUE-001-${Date.now()}`,
                        cleanup,
                        dayOffset: 3,
                        includePartialShift: false,
                    });

                    const v2Auth = await queueApi.getV2OrderShifts(scenario.orderId, {
                        actor: 'contractor',
                        token: scenario.actorB.token,
                    });
                    const v2Anon = await queueApi.getV2OrderShifts(scenario.orderId, { actor: 'anon' });
                    const v1Agent = await queueApi.getV1OrderShifts(scenario.orderId, { actor: 'agent' });
                    const v1Hr = await queueApi.getV1OrderShifts(scenario.orderId, { actor: 'hr' });
                    const v1DetailAgent = await queueApi.getV1OrderDetailShifts(scenario.orderId, { actor: 'agent' });

                    for (const [label, list] of [
                        ['v2 contractor', v2Auth],
                        ['v2 anon', v2Anon],
                        ['v1 agent', v1Agent],
                        ['v1 hr', v1Hr],
                        ['v1 order detail agent', v1DetailAgent.shifts],
                    ] as const) {
                        const fullShift = requireDefined(
                            list.find((s) => s.id === scenario.fullShiftId),
                            `${label}: missing full shift ${scenario.fullShiftId}`
                        );
                        expect(fullShift.count_employees, `${label}: count_employees`).toBe(1);
                        expect(fullShift.assigned_count, `${label}: assigned_count`).toBe(1);
                        expect(fullShift.applications_count, `${label}: applications_count`).toBe(0);
                        expect(fullShift.is_full, `${label}: is_full`).toBe(true);

                        const freeShift = requireDefined(
                            list.find((s) => s.id === scenario.freeShiftId),
                            `${label}: missing free shift ${scenario.freeShiftId}`
                        );
                        expect(freeShift.count_employees, `${label}: free count_employees`).toBe(2);
                        expect(freeShift.assigned_count, `${label}: free assigned_count`).toBe(0);
                        expect(freeShift.applications_count, `${label}: free applications_count`).toBe(0);
                        expect(freeShift.is_full, `${label}: free is_full`).toBe(false);
                    }
                } finally {
                    await cleanup.runAll();
                }
            });

            test('[API-QUEUE-002] shift counters distinguish free (0/2), partial (1/2), and full (1/1) shifts while keeping confirmed contractors outside applications_count', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const queueApi = new ShiftQueueApi();

                try {
                    const scenario = await seedShiftQueueScenario({
                        testId: `API-QUEUE-002-${Date.now()}`,
                        cleanup,
                        dayOffset: 4,
                        includePartialShift: true,
                    });

                    const shifts = await queueApi.getV2OrderShifts(scenario.orderId, {
                        actor: 'contractor',
                        token: scenario.actorB.token,
                    });

                    const freeShift = requireDefined(
                        shifts.find((s) => s.id === scenario.freeShiftId),
                        'Missing S_FREE in v2 shifts'
                    );
                    const partialShift = requireDefined(
                        shifts.find((s) => s.id === scenario.partialShiftId),
                        'Missing S_PARTIAL in v2 shifts'
                    );
                    const fullShift = requireDefined(
                        shifts.find((s) => s.id === scenario.fullShiftId),
                        'Missing S_FULL in v2 shifts'
                    );

                    // Free: 0/2 -> is_full=false, applications_count=0
                    expect(freeShift.count_employees).toBe(2);
                    expect(freeShift.assigned_count).toBe(0);
                    expect(freeShift.applications_count).toBe(0);
                    expect(freeShift.is_full).toBe(false);

                    // Partial: 1/2 -> is_full=false, assigned contractor excluded from applications_count
                    expect(partialShift.count_employees).toBe(2);
                    expect(partialShift.assigned_count).toBe(1);
                    expect(partialShift.applications_count).toBe(0);
                    expect(partialShift.is_full).toBe(false);

                    // Full: 1/1 -> is_full=true, assigned contractor excluded from applications_count (next queue # = 0 + 1 = 1)
                    expect(fullShift.count_employees).toBe(1);
                    expect(fullShift.assigned_count).toBe(1);
                    expect(fullShift.applications_count).toBe(0);
                    expect(fullShift.is_full).toBe(true);
                    expect(fullShift.applications_count + 1).toBe(1);
                } finally {
                    await cleanup.runAll();
                }
            });

            test('[API-QUEUE-003] applying to a full shift succeeds without over-assignment and increments applications_count so next caller sees queue #2', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const queueApi = new ShiftQueueApi();
                const shiftsApi = new ShiftsApi();

                try {
                    const scenario = await seedShiftQueueScenario({
                        testId: `API-QUEUE-003-${Date.now()}`,
                        cleanup,
                        dayOffset: 5,
                        includePartialShift: false,
                    });

                    const queuedApplyId = await shiftsApi.applyToShiftAsContractor(
                        scenario.actorB.token,
                        scenario.fullShiftId,
                        scenario.orderId
                    );
                    expect(queuedApplyId).toBeTruthy();

                    const detail = await shiftsApi.getContractorShiftDetail(scenario.actorB.token, queuedApplyId);
                    expect(['applied', 'security_check']).toContain(detail.status);

                    const anonFullShift = await pollUntil(
                        async () => {
                            const list = await queueApi.getV2OrderShifts(scenario.orderId, { actor: 'anon' });
                            const target = list.find((s) => s.id === scenario.fullShiftId);
                            return target && target.applications_count === 1 ? target : null;
                        },
                        {
                            timeoutMs: 15_000,
                            intervalMs: 500,
                            description: 'S_FULL applications_count to increment to 1 after Actor B queues',
                        }
                    );

                    expect(anonFullShift.count_employees).toBe(1);
                    expect(anonFullShift.assigned_count).toBe(1);
                    expect(anonFullShift.applications_count).toBe(1);
                    expect(anonFullShift.is_full).toBe(true);
                    // Next contractor in queue sees applications_count + 1 = 2
                    expect(anonFullShift.applications_count + 1).toBe(2);
                } finally {
                    await cleanup.runAll();
                }
            });
        }
    );

    test.describe(
        'Regression shift queue withdrawal & refusal decrement',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@regression', // level
                '@positive', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-QUEUE-004] withdrawing a queued application decrements applications_count back to 0 while keeping assigned_count and is_full intact', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const queueApi = new ShiftQueueApi();
                const shiftsApi = new ShiftsApi();

                try {
                    const scenario = await seedShiftQueueScenario({
                        testId: `API-QUEUE-004-${Date.now()}`,
                        cleanup,
                        dayOffset: 6,
                        includePartialShift: false,
                    });

                    const queuedApplyId = await shiftsApi.applyToShiftAsContractor(
                        scenario.actorB.token,
                        scenario.fullShiftId,
                        scenario.orderId
                    );

                    // Confirm applications_count reached 1
                    await pollUntil(
                        async () => {
                            const list = await queueApi.getV2OrderShifts(scenario.orderId, { actor: 'anon' });
                            const s = list.find((item) => item.id === scenario.fullShiftId);
                            return s && s.applications_count === 1 ? s : null;
                        },
                        { timeoutMs: 15_000, intervalMs: 500, description: 'applications_count === 1 before withdraw' }
                    );

                    // Actor B withdraws queued application (DS accepts free-text reason_id)
                    await shiftsApi.withdrawShiftAsContractor(
                        scenario.actorB.token,
                        queuedApplyId,
                        'AQA queue withdraw #23610'
                    );

                    const afterWithdraw = await pollUntil(
                        async () => {
                            const list = await queueApi.getV2OrderShifts(scenario.orderId, { actor: 'anon' });
                            const s = list.find((item) => item.id === scenario.fullShiftId);
                            return s && s.applications_count === 0 ? s : null;
                        },
                        { timeoutMs: 15_000, intervalMs: 500, description: 'applications_count === 0 after withdraw' }
                    );

                    expect(afterWithdraw.assigned_count).toBe(1);
                    expect(afterWithdraw.is_full).toBe(true);
                    expect(afterWithdraw.applications_count).toBe(0);
                    expect(afterWithdraw.applications_count + 1).toBe(1);
                } finally {
                    await cleanup.runAll();
                }
            });
        }
    );
});
