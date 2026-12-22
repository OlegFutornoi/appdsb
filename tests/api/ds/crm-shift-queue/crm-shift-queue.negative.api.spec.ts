import { expect, test } from '@shared/fixtures/apiTest.js';
import { requireDualContractorApiEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ShiftQueueApi } from '@shared/api/ds/shiftQueueApi.js';
import {
    findCrossTenantActiveOrderId,
    seedCoreCrmShiftQueueDataset,
    seedEmptyOverlapOrderDataset,
} from '@shared/helpers/crmShiftQueueSetup.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';
import {
    CRM_SHIFT_QUEUE_DATE_BVA_CASES,
    CRM_SHIFT_QUEUE_FULL_ERROR_SUBSTRING,
    CRM_SHIFT_QUEUE_SECURITY_FUZZ_CASES,
    CRM_SHIFT_QUEUE_UUID_BVA_CASES,
} from '@tests/api/ds/crm-shift-queue/support/crmShiftQueueCases.js';

test.describe('DS CRM Shift Queue API (Negative, BVA & Security) — https://redmine.eco-n-tech.co.uk/issues/23595', () => {
    test.describe(
        'Read-only UUID boundary & auth checks',
        {
            tag: [
                '@ds_crm_api', // product
                '@prod_safe', // safety
                '@regression', // level
                '@negative', // type
                '@boundary', // type
                '@security', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-CRMQUEUE-007] GET /shift-queue/ & detail enforce 401/403/404 on nil and malformed UUIDs without 5xx or server leaks', async () => {
                const env = requireDualContractorApiEnv();
                const queueApi = new ShiftQueueApi(env.ADMIN_API_URL);
                const authApi = new ToworkAuthApi(env.ADMIN_API_URL);
                // Strictly read-only OTP login (never ensureContractorSession inside @prod_safe).
                const contractor = await authApi.loginContractorWithOtp(
                    env.DS_CONTRACTOR_1_PHONE,
                    env.DS_CONTRACTOR_1_OTP
                );

                for (const bva of CRM_SHIFT_QUEUE_UUID_BVA_CASES) {
                    const listAgent = await queueApi.getCrmShiftQueueRaw(bva.orderId, { actor: 'agent' });
                    expect(listAgent.status, `agent list ${bva.label}`).toBe(bva.expectedStatus);
                    assertNoServerInfoLeak(listAgent.data);

                    const detailAgent = await queueApi.getCrmShiftQueueDetailRaw(bva.orderId, bva.shiftId, {
                        actor: 'agent',
                    });
                    expect(detailAgent.status, `agent detail ${bva.label}`).toBe(bva.expectedStatus);
                    assertNoServerInfoLeak(detailAgent.data);
                }

                const probeId = CRM_SHIFT_QUEUE_UUID_BVA_CASES[0].orderId;
                expect((await queueApi.getCrmShiftQueueRaw(probeId, { actor: 'anon' })).status).toBe(401);
                expect((await queueApi.getCrmShiftQueueRaw(probeId, { actor: 'badJwt' })).status).toBe(401);
                expect(
                    (
                        await queueApi.getCrmShiftQueueRaw(probeId, {
                            actor: 'contractor',
                            token: contractor.token,
                        })
                    ).status
                ).toBe(403);

                expect((await queueApi.getCrmShiftQueueDetailRaw(probeId, probeId, { actor: 'anon' })).status).toBe(
                    401
                );
                expect((await queueApi.getCrmShiftQueueDetailRaw(probeId, probeId, { actor: 'badJwt' })).status).toBe(
                    401
                );
                expect(
                    (
                        await queueApi.getCrmShiftQueueDetailRaw(probeId, probeId, {
                            actor: 'contractor',
                            token: contractor.token,
                        })
                    ).status
                ).toBe(403);
            });
        }
    );

    test.describe(
        'Smoke full-shift assign guard',
        {
            tag: [
                '@ds_crm_api', // product
                '@mutating', // safety
                '@smoke', // level
                '@negative', // type
                '@boundary', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-CRMQUEUE-006] assigning a queued candidate to a full shift (is_full=true) returns 400 and leaves shift state intact', async ({
                cleanup,
                leaseSlot,
            }) => {
                test.setTimeout(120_000);
                await leaseSlot('ds-contractor-1');
                await leaseSlot('ds-contractor-2');
                const queueApi = new ShiftQueueApi();
                const shiftsApi = new ShiftsApi();

                const d2 = await seedCoreCrmShiftQueueDataset({
                    testId: '006',
                    cleanup,
                    dayOffset: 13,
                });

                const assignRes = await shiftsApi.patchOpenShiftRaw(
                    d2.actorB.contractorId,
                    { assign: [d2.csBFullId] },
                    { auth: 'agent' }
                );
                expect(assignRes.status).toBe(400);
                expect(JSON.stringify(assignRes.data)).toContain(CRM_SHIFT_QUEUE_FULL_ERROR_SUBSTRING);
                assertNoServerInfoLeak(assignRes.data);

                expect((await shiftsApi.getContractorShiftDetail(d2.actorB.token, d2.csBFullId)).status).toBe(
                    'applied'
                );
                const queueAfter = await queueApi.getCrmShiftQueue(d2.orderId, { actor: 'agent' });
                const fullShift = queueAfter.find((s) => s.id === d2.fullQueueShiftId);
                expect(fullShift?.assigned_count).toBe(1);
                expect(fullShift?.applications_count).toBe(1);
            });
        }
    );

    test.describe(
        'Regression date BVA, API8 fuzzing & real-ID RBAC/BOLA',
        {
            tag: [
                '@ds_crm_api', // product
                '@mutating', // safety
                '@regression', // level
                '@negative', // type
                '@boundary', // type
                '@security', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-CRMQUEUE-008] invalid date_start/date_end BVA and SQLi/XSS query fuzzing return exact 400/200[] with zero leaks', async ({
                cleanup,
                leaseSlot,
            }) => {
                test.setTimeout(120_000);
                await leaseSlot('ds-contractor-1');
                await leaseSlot('ds-contractor-2');
                const queueApi = new ShiftQueueApi();

                const d2 = await seedCoreCrmShiftQueueDataset({
                    testId: '008',
                    cleanup,
                    dayOffset: 15,
                });

                for (const bva of CRM_SHIFT_QUEUE_DATE_BVA_CASES.filter((c) => !c.expectEmptyArray)) {
                    const res = await queueApi.getCrmShiftQueueRaw(d2.orderId, { actor: 'agent', query: bva.query });
                    expect(res.status, bva.label).toBe(bva.expectedStatus);
                    assertNoServerInfoLeak(res.data);
                }

                for (const bva of CRM_SHIFT_QUEUE_DATE_BVA_CASES.filter((c) => c.expectEmptyArray)) {
                    const res = await queueApi.getCrmShiftQueueRaw(d2.orderId, { actor: 'agent', query: bva.query });
                    expect(res.status, bva.label).toBe(bva.expectedStatus);
                    assertNoServerInfoLeak(res.data);
                    expect(res.data, bva.label).toEqual([]);
                }

                for (const fuzz of CRM_SHIFT_QUEUE_SECURITY_FUZZ_CASES) {
                    const res = await queueApi.getCrmShiftQueueRaw(d2.orderId, { actor: 'agent', query: fuzz.query });
                    expect(res.status, fuzz.label).toBe(fuzz.expectedStatus);
                    assertNoServerInfoLeak(res.data);
                }
            });

            test('[API-CRMQUEUE-009] OWASP API1/API5: contractor receives 403, cross-tenant HR receives 404 (list+detail), and cross-order shift_id returns 404', async ({
                cleanup,
                leaseSlot,
            }) => {
                test.setTimeout(120_000);
                await leaseSlot('ds-contractor-1');
                await leaseSlot('ds-contractor-2');
                const queueApi = new ShiftQueueApi();

                const d2 = await seedCoreCrmShiftQueueDataset({
                    testId: '009',
                    cleanup,
                    dayOffset: 17,
                });
                const d3 = await seedEmptyOverlapOrderDataset({
                    testId: '009',
                    cleanup,
                    day2Str: d2.day2Str,
                    actorB: d2.actorB,
                    categoryId: d2.categoryId,
                    categoryName: d2.categoryName,
                });
                const d6 = await findCrossTenantActiveOrderId();

                // Contractor RBAC on real order ID
                expect(
                    (
                        await queueApi.getCrmShiftQueueRaw(d2.orderId, {
                            actor: 'contractor',
                            token: d2.actorB.token,
                        })
                    ).status
                ).toBe(403);
                expect(
                    (
                        await queueApi.getCrmShiftQueueDetailRaw(d2.orderId, d2.openQueueShiftId, {
                            actor: 'contractor',
                            token: d2.actorB.token,
                        })
                    ).status
                ).toBe(403);

                // Cross-tenant HR BOLA with positive Agent control
                expect((await queueApi.getCrmShiftQueueRaw(d6.orderId, { actor: 'agent' })).status).toBe(200);
                expect((await queueApi.getCrmShiftQueueRaw(d6.orderId, { actor: 'hr' })).status).toBe(404);
                expect((await queueApi.getCrmShiftQueueDetailRaw(d6.orderId, d6.shiftId, { actor: 'hr' })).status).toBe(
                    404
                );

                // Cross-order shift_id mismatch
                expect(
                    (await queueApi.getCrmShiftQueueDetailRaw(d2.orderId, d3.shiftId, { actor: 'agent' })).status
                ).toBe(404);
            });
        }
    );
});
