import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { ShiftQueueApi } from '@shared/api/ds/shiftQueueApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertNoQueuePiiLeak } from '@shared/helpers/shiftQueueCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';
import {
    NIL_UUID,
    SECURITY_CHECK_60H_ERROR_TEXT,
    SHIFT_CALENDAR_APPLY_BVA_CASES,
    SHIFT_CALENDAR_FUZZ_CASES,
    SHIFT_CALENDAR_QUERY_BVA_CASES,
    seedOrderShiftCalendarMultiDay,
    seedOrderShiftCalendarSecurityScenario,
    seedOrderShiftCalendarStatusScenario,
} from '@shared/helpers/orderShiftCalendarCases.js';
import { acquireSlotLease } from '@shared/helpers/slotLease.js';

test.describe('DS Order Shift Calendar API (Negative & Security) — https://redmine.eco-n-tech.co.uk/issues/23609', () => {
    test.describe.configure({ mode: 'serial' });

    let cleanup: CleanupRegistry;
    let contractorsApi: ContractorsApi;
    let ordersApi: OrdersApi;
    let queueApi: ShiftQueueApi;
    let shiftsApi: ShiftsApi;

    test.beforeEach(() => {
        cleanup = new CleanupRegistry();
        contractorsApi = new ContractorsApi();
        ordersApi = new OrdersApi();
        queueApi = new ShiftQueueApi();
        shiftsApi = new ShiftsApi();
    });

    test.afterEach(async () => {
        await cleanup.runAll();
    });

    test.describe(
        'Read-only auth, BFLA & UUID boundary validation',
        {
            tag: [
                '@ds_api', // product
                '@prod_safe', // safety
                '@regression', // level
                '@negative', // type
                '@boundary', // type
                '@security', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-SHIFTCAL-007] Pure @prod_safe OWASP API2 401 anon/invalid JWT, API5 403 HR/CRM BFLA, and nil/malformed UUID BVA', async () => {
                const env = getEnv();
                const client = new HttpClient(env.ADMIN_API_URL!);
                const authApi = new ToworkAuthApi(env.ADMIN_API_URL!);

                // API2: Anonymous & invalid JWT on shifts/apply/ and shifts/my/
                const anonApply = await client.post<unknown>('/v1/orders/contractor/shifts/apply/', {
                    body: { shifts: [NIL_UUID] },
                });
                expect(anonApply.status).toBe(401);
                assertNoServerInfoLeak(anonApply.data);

                const badJwtApply = await queueApi.applyToShiftsRaw('invalid.jwt.token', [NIL_UUID]);
                expect(badJwtApply.status).toBe(401);
                assertNoServerInfoLeak(badJwtApply.data);

                const anonMyShifts = await client.get<unknown>('/v1/orders/contractor/shifts/my/');
                expect(anonMyShifts.status).toBe(401);
                assertNoServerInfoLeak(anonMyShifts.data);

                const badJwtMyShifts = await client.get<unknown>('/v1/orders/contractor/shifts/my/', {
                    headers: { Authorization: 'Bearer invalid.jwt.token' },
                });
                expect(badJwtMyShifts.status).toBe(401);
                assertNoServerInfoLeak(badJwtMyShifts.data);

                // API5: HR & CRM Agent BFLA on contractor apply/ (401 when contractor-only auth rejects role token, 403 when forbidden)
                const hrHeaders = await authApi.createHrAuthManager().getAuthHeader();
                const hrApply = await client.post<unknown>('/v1/orders/contractor/shifts/apply/', {
                    headers: hrHeaders,
                    body: { shifts: [NIL_UUID] },
                });
                expect([401, 403]).toContain(hrApply.status);
                assertNoServerInfoLeak(hrApply.data);

                const agentHeaders = await authApi.createRoleAuthManager('agent').getAuthHeader();
                const agentApply = await client.post<unknown>('/v1/orders/contractor/shifts/apply/', {
                    headers: agentHeaders,
                    body: { shifts: [NIL_UUID] },
                });
                expect([401, 403]).toContain(agentApply.status);
                assertNoServerInfoLeak(agentApply.data);

                // BVA: nil UUID on GET v2/orders/order/{id}/shifts/ + invalid query params (zero 5xx)
                const nilOrderRes = await queueApi.getV2OrderShiftsRaw(NIL_UUID, { actor: 'anon' });
                expect([400, 404]).toContain(nilOrderRes.status);
                assertNoServerInfoLeak(nilOrderRes.data);

                for (const query of [
                    ...SHIFT_CALENDAR_QUERY_BVA_CASES.map((c) => c.query),
                    { include_past: 'notabool' },
                ]) {
                    const bvaRes = await queueApi.getV2OrderShiftsRaw(NIL_UUID, { actor: 'anon', query });
                    expect([400, 404]).toContain(bvaRes.status);
                    assertNoServerInfoLeak(bvaRes.data);
                }
            });
        }
    );

    test.describe(
        'Mutating security-check, duplicate apply, BOLA & OWASP fuzzing',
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
            test('[API-SHIFTCAL-005] Mixed <60h + >=60h batch apply rejects atomically with 400 and zero partial creation', async () => {
                test.setTimeout(90_000);
                const lease = await acquireSlotLease('ds-contractor-2');
                let restoreSecurity: (() => Promise<void>) | undefined;
                try {
                    const seeded = await seedOrderShiftCalendarSecurityScenario(cleanup);
                    restoreSecurity = seeded.restoreSecurity;

                    const res = await queueApi.applyToShiftsRaw(seeded.contractorB.token, [
                        seeded.blockedShift.id,
                        seeded.allowedShift.id,
                    ]);
                    expect(res.status).toBe(400);
                    expect(JSON.stringify(res.data)).toContain(SECURITY_CHECK_60H_ERROR_TEXT);
                    assertNoServerInfoLeak(res.data);

                    const myShifts = await shiftsApi.listMyShiftsForOrder(
                        seeded.contractorB.token,
                        seeded.securityOrderId
                    );
                    expect(myShifts).toHaveLength(0);
                } finally {
                    await restoreSecurity?.();
                    await lease.release();
                }
            });

            test('[API-SHIFTCAL-006] Duplicate re-apply to already-confirmed/pending/queued shifts never duplicates rows or increments count', async () => {
                test.setTimeout(90_000);
                const env = getEnv();
                const lease = await acquireSlotLease('ds-contractor-2');
                try {
                    const actorA = await contractorsApi.ensureContractorSession(
                        env.DS_CONTRACTOR_1_PHONE!,
                        env.DS_CONTRACTOR_1_OTP!,
                        cleanup
                    );
                    const actorB = await contractorsApi.ensureContractorSession(
                        env.DS_CONTRACTOR_2_PHONE!,
                        env.DS_CONTRACTOR_2_OTP!,
                        cleanup
                    );
                    const seeded = await seedOrderShiftCalendarStatusScenario(cleanup, actorA, actorB);

                    for (const shiftId of [
                        seeded.confirmedShift.id,
                        seeded.pendingFreeShift.id,
                        seeded.queuedFullShift.id,
                    ]) {
                        const res = await queueApi.applyToShiftsRaw(actorB.token, [shiftId]);
                        expect([200, 400, 409], `Unexpected status on duplicate apply for shift ${shiftId}`).toContain(
                            res.status
                        );
                        assertNoServerInfoLeak(res.data);
                    }

                    const myShiftsAfter = await shiftsApi.listMyShiftsForOrder(actorB.token, seeded.orderId);
                    expect(myShiftsAfter).toHaveLength(4);

                    const v2After = await queueApi.getV2OrderShifts(seeded.orderId, { actor: 'anon' });
                    const queuedAfter = v2After.find((s) => s.id === seeded.queuedFullShift.id);
                    expect(queuedAfter?.applications_count).toBe(1);
                    expect(queuedAfter?.assigned_count).toBe(1);
                } finally {
                    await lease.release();
                }
            });

            test('[API-SHIFTCAL-008] Inactive-order BOLA apply rejection, anon PII guard, BVA payloads, and OWASP API8 SQLi/XSS fuzzing', async () => {
                test.setTimeout(90_000);
                const env = getEnv();
                const lease = await acquireSlotLease('ds-contractor-2');
                try {
                    const actorB = await contractorsApi.ensureContractorSession(
                        env.DS_CONTRACTOR_2_PHONE!,
                        env.DS_CONTRACTOR_2_OTP!,
                        cleanup
                    );
                    const seeded = await seedOrderShiftCalendarMultiDay(cleanup);

                    // Anon v2 shifts must leak zero PII
                    const anonShiftsRes = await queueApi.getV2OrderShiftsRaw(seeded.orderId, { actor: 'anon' });
                    expect(anonShiftsRes.status).toBe(200);
                    assertNoQueuePiiLeak(
                        anonShiftsRes.data,
                        [env.DS_CONTRACTOR_2_PHONE!, actorB.contractorId],
                        'anon GET /v2/orders/order/{id}/shifts/'
                    );

                    // BVA on POST apply/
                    for (const bva of SHIFT_CALENDAR_APPLY_BVA_CASES) {
                        const res = await queueApi.applyToShiftsRaw(actorB.token, bva.shifts as string[]);
                        expect(bva.expectedStatuses, bva.description).toContain(res.status);
                        assertNoServerInfoLeak(res.data);
                    }

                    // BVA on GET v2/orders/order/{id}/shifts/ query params (while order is active)
                    for (const qBva of SHIFT_CALENDAR_QUERY_BVA_CASES) {
                        const res = await queueApi.getV2OrderShiftsRaw(seeded.orderId, {
                            actor: 'contractor',
                            token: actorB.token,
                            query: qBva.query,
                        });
                        expect(qBva.expectedStatuses, qBva.description).toContain(res.status);
                        assertNoServerInfoLeak(res.data);
                    }

                    // API8: SQLi / XSS / Path-traversal fuzzing
                    for (const fuzz of SHIFT_CALENDAR_FUZZ_CASES) {
                        const applyFuzz = await queueApi.applyToShiftsRaw(actorB.token, [fuzz.payloadValue]);
                        expect(applyFuzz.status, `POST apply/ fuzz (${fuzz.description})`).toBe(400);
                        assertNoServerInfoLeak(applyFuzz.data);

                        const getFuzz = await queueApi.getV2OrderShiftsRaw(seeded.orderId, {
                            actor: 'contractor',
                            token: actorB.token,
                            query: { date_start: fuzz.payloadValue },
                        });
                        expect(getFuzz.status, `GET v2/shifts/ fuzz (${fuzz.description})`).toBe(400);
                        assertNoServerInfoLeak(getFuzz.data);
                    }

                    // Move order to paused (inactive) -> apply must fail 400/404
                    await ordersApi.changeOrderStatusAsCrm(seeded.orderId, 'paused');
                    const inactiveRes = await queueApi.applyToShiftsRaw(actorB.token, [seeded.daytimeShiftIds[0]]);
                    expect([400, 404]).toContain(inactiveRes.status);
                    assertNoServerInfoLeak(inactiveRes.data);
                } finally {
                    await lease.release();
                }
            });
        }
    );
});
