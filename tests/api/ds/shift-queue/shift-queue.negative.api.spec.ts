import { expect, test } from '@playwright/test';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ShiftQueueApi } from '@shared/api/ds/shiftQueueApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { pollUntil } from '@shared/helpers/polling.js';
import {
    SHIFT_QUEUE_DATE_BVA_CASES,
    SHIFT_QUEUE_SECURITY_FUZZ_CASES,
    SHIFT_QUEUE_UUID_BVA_CASES,
    assertNoQueuePiiLeak,
    seedShiftQueueScenario,
} from '@shared/helpers/shiftQueueCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

test.describe('DS Mobile Shift Queue API (Negative, BVA & Security) — https://redmine.eco-n-tech.co.uk/issues/23610', () => {
    test.describe(
        'Read-only UUID boundary validation',
        {
            tag: [
                '@ds_api', // product
                '@prod_safe', // safety
                '@regression', // level
                '@negative', // type
                '@boundary', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-QUEUE-005] GET /v2 and /v1 order shifts reject nil and malformed order UUIDs cleanly without 5xx or stack leaks', async () => {
                const queueApi = new ShiftQueueApi();

                for (const bvaCase of SHIFT_QUEUE_UUID_BVA_CASES) {
                    const v2Res = await queueApi.getV2OrderShiftsRaw(bvaCase.orderId, { actor: 'anon' });
                    expect(
                        bvaCase.expectedStatuses,
                        `v2 ${bvaCase.label}: unexpected status ${v2Res.status}`
                    ).toContain(v2Res.status);
                    expect(v2Res.status).toBeLessThan(500);
                    assertNoServerInfoLeak(v2Res.data);

                    const v1Res = await queueApi.getV1OrderShiftsRaw(bvaCase.orderId, { actor: 'agent' });
                    expect(
                        bvaCase.expectedStatuses,
                        `v1 agent ${bvaCase.label}: unexpected status ${v1Res.status}`
                    ).toContain(v1Res.status);
                    expect(v1Res.status).toBeLessThan(500);
                    assertNoServerInfoLeak(v1Res.data);
                }
            });
        }
    );

    test.describe(
        'Mutating duplicate apply, date BVA & OWASP security',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@regression', // level
                '@negative', // type
                '@boundary', // type
                '@security', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-QUEUE-006] duplicate apply to the same full shift never returns 5xx and never double-increments applications_count', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const queueApi = new ShiftQueueApi();
                const shiftsApi = new ShiftsApi();

                try {
                    const scenario = await seedShiftQueueScenario({
                        testId: `API-QUEUE-006-${Date.now()}`,
                        cleanup,
                        dayOffset: 7,
                        includePartialShift: false,
                    });

                    // First apply succeeds
                    await shiftsApi.applyToShiftAsContractor(
                        scenario.actorB.token,
                        scenario.fullShiftId,
                        scenario.orderId
                    );

                    await pollUntil(
                        async () => {
                            const list = await queueApi.getV2OrderShifts(scenario.orderId, { actor: 'anon' });
                            const s = list.find((item) => item.id === scenario.fullShiftId);
                            return s && s.applications_count === 1 ? s : null;
                        },
                        { timeoutMs: 15_000, intervalMs: 500, description: 'initial applications_count === 1' }
                    );

                    // Second duplicate apply by same contractor
                    const dupRes = await queueApi.applyToShiftsRaw(scenario.actorB.token, [scenario.fullShiftId]);
                    expect([200, 201, 400, 409]).toContain(dupRes.status);
                    expect(dupRes.status).toBeLessThan(500);
                    assertNoServerInfoLeak(dupRes.data);

                    const afterDup = await queueApi.getV2OrderShifts(scenario.orderId, { actor: 'anon' });
                    const fullShift = requireDefined(
                        afterDup.find((s) => s.id === scenario.fullShiftId),
                        'Missing S_FULL after duplicate apply'
                    );
                    expect(fullShift.applications_count).toBe(1);
                    expect(fullShift.assigned_count).toBe(1);
                    expect(fullShift.is_full).toBe(true);
                } finally {
                    await cleanup.runAll();
                }
            });

            test('[API-QUEUE-007] malformed date_start/date_end BVA and SQLi/XSS fuzzing on /v2/orders/order/{id}/shifts/ never return 5xx or leak server internals', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const queueApi = new ShiftQueueApi();

                try {
                    const scenario = await seedShiftQueueScenario({
                        testId: `API-QUEUE-007-${Date.now()}`,
                        cleanup,
                        dayOffset: 8,
                        includePartialShift: false,
                    });

                    for (const dateCase of SHIFT_QUEUE_DATE_BVA_CASES) {
                        const res = await queueApi.getV2OrderShiftsRaw(scenario.orderId, {
                            actor: 'contractor',
                            token: scenario.actorB.token,
                            query: dateCase.query,
                        });
                        expect(
                            dateCase.expectedStatuses,
                            `${dateCase.label}: unexpected status ${res.status}`
                        ).toContain(res.status);
                        expect(res.status).toBeLessThan(500);
                        assertNoServerInfoLeak(res.data);
                    }

                    for (const fuzzCase of SHIFT_QUEUE_SECURITY_FUZZ_CASES) {
                        const res = await queueApi.getV2OrderShiftsRaw(scenario.orderId, {
                            actor: 'anon',
                            query: fuzzCase.query,
                        });
                        expect([200, 400, 422], `${fuzzCase.label}: unexpected status ${res.status}`).toContain(
                            res.status
                        );
                        expect(res.status).toBeLessThan(500);
                        assertNoServerInfoLeak(res.data);
                    }
                } finally {
                    await cleanup.runAll();
                }
            });

            test('[API-QUEUE-008] OWASP API2/API5/AP-010 audit: v1 shifts enforces 401/403 RBAC while anonymous v2 shifts leaks zero PII or accepted_contractor_shifts', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const queueApi = new ShiftQueueApi();

                try {
                    const scenario = await seedShiftQueueScenario({
                        testId: `API-QUEUE-008-${Date.now()}`,
                        cleanup,
                        dayOffset: 9,
                        includePartialShift: false,
                    });

                    // v1 shifts endpoint must reject anon (401) and contractor (403) per MR 677 RBAC
                    const v1AnonRes = await queueApi.getV1OrderShiftsRaw(scenario.orderId, { actor: 'anon' });
                    expect(v1AnonRes.status).toBe(401);
                    assertNoServerInfoLeak(v1AnonRes.data);

                    const v1ContractorRes = await queueApi.getV1OrderShiftsRaw(scenario.orderId, {
                        actor: 'contractor',
                        token: scenario.actorB.token,
                    });
                    expect(v1ContractorRes.status).toBe(403);
                    assertNoServerInfoLeak(v1ContractorRes.data);

                    // v2 public shifts endpoint returns 200 with zero PII or internal IDs
                    const rawRes = await queueApi.getV2OrderShiftsRaw(scenario.orderId, { actor: 'anon' });
                    expect(rawRes.status).toBe(200);
                    assertNoServerInfoLeak(rawRes.data);
                    assertNoQueuePiiLeak(
                        rawRes.data,
                        [scenario.actorA.phone, scenario.actorB.phone, scenario.actorA.contractorId],
                        'anon GET /v2/orders/order/{id}/shifts/'
                    );
                } finally {
                    await cleanup.runAll();
                }
            });
        }
    );
});
