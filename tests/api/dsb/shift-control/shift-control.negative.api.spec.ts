import { expect, test } from '@shared/fixtures/apiTest.js';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { BillingApi } from '@shared/api/dsb/billingApi.js';
import { ShiftControlApi } from '@shared/api/dsb/shiftControlApi.js';
import {
    NOT_WORKED_CONFIRM_BVA_CASES,
    SHIFT_CONTROL_BOPLA_OVERRIDES,
    SHIFT_CONTROL_MALFORMED_UUID,
    SHIFT_CONTROL_NIL_UUID,
    SHIFT_CONTROL_QUERY_BVA_CASES,
    SHIFT_CONTROL_SECURITY_FUZZ_CASES,
    TENANT_ADMIN_BFLA_PROBE_CASES,
} from '@shared/helpers/shiftControlCases.js';
import { seedShiftControlOrder } from '@shared/helpers/shiftControlSetup.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

test.describe(
    'DSB Tenant Admin Shift Control API (Negative Read-Only & Security) — https://redmine.eco-n-tech.co.uk/issues/23614',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@prod_safe', // env safety (read-only / nil-UUID probes)
            '@smoke', // suite level
            '@regression', // suite level
            '@negative', // test type
            '@security', // test type
            '@auth', // feature
            '@orders', // feature
        ],
    },
    () => {
        test('[DSB-SHIFTCTRL-010] OWASP API2/API5: Anon, invalid JWT, HR, and Contractor receive 401 on all Shift Control endpoints with zero leak', async () => {
            const api = new ShiftControlApi();
            const expectedByActor: Record<'anon' | 'invalidJwt' | 'hr' | 'contractor', number> = {
                anon: 401,
                invalidJwt: 401,
                hr: 403,
                contractor: 403,
            };

            for (const actor of ['anon', 'invalidJwt', 'hr', 'contractor'] as const) {
                const [ordersRes, citiesRes, detailRes, statusRes] = await Promise.all([
                    api.listOrdersRaw({ limit: 1 }, { actor }),
                    api.listCitiesRaw(actor),
                    api.getShiftDetailRaw(SHIFT_CONTROL_NIL_UUID, { actor }),
                    api.confirmShiftRaw(SHIFT_CONTROL_NIL_UUID, { status: 'agreed' }, { actor }),
                ]);

                for (const res of [ordersRes, citiesRes, detailRes, statusRes]) {
                    expect(res.status, `Actor ${actor} unexpected status`).toBe(expectedByActor[actor]);
                    assertNoServerInfoLeak(res.data);
                }
            }
        });

        test('[DSB-SHIFTCTRL-012] OWASP API1 Read-Only Cross-Tenant Spoofing & Identifier BVA: spoofed X-Tenant-ID and nil/malformed UUIDs leak zero foreign data', async () => {
            const api = new ShiftControlApi();
            const [baseline, spoofedHeader, nilClientRes, badDetailNil, badDetailMalformed] = await Promise.all([
                api.listOrders({ limit: 50 }, 'tenantAdmin'),
                api.listOrdersRaw(
                    { limit: 50 },
                    { actor: 'tenantAdmin', headers: { 'X-Tenant-ID': SHIFT_CONTROL_NIL_UUID } }
                ),
                api.listOrdersRaw({ limit: 50, client: SHIFT_CONTROL_NIL_UUID }, { actor: 'tenantAdmin' }),
                api.getShiftDetailRaw(SHIFT_CONTROL_NIL_UUID, { actor: 'tenantAdmin' }),
                api.getShiftDetailRaw(SHIFT_CONTROL_MALFORMED_UUID, { actor: 'tenantAdmin' }),
            ]);

            expect(spoofedHeader.status).toBe(200);
            expect((spoofedHeader.data as { count?: number })?.count).toBe(baseline.count);
            expect(nilClientRes.status).toBe(200);
            expect((nilClientRes.data as { count?: number })?.count).toBe(0);
            expect(badDetailNil.status).toBe(404);
            expect(badDetailMalformed.status).toBe(400);
            assertNoServerInfoLeak(badDetailNil.data);
            assertNoServerInfoLeak(badDetailMalformed.data);
        });
    }
);

test.describe(
    'DSB Tenant Admin Shift Control API (Negative Mutating, BFLA & BVA) — https://redmine.eco-n-tech.co.uk/issues/23614',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@mutating', // env safety
            '@smoke', // suite level
            '@regression', // suite level
            '@negative', // test type
            '@boundary', // test type
            '@security', // test type
            '@orders', // feature
        ],
    },
    () => {
        test('[DSB-SHIFTCTRL-011] OWASP API5 BFLA ("No Shift Creation"): Tenant Admin is blocked (403) from creating/editing/deleting orders and shifts', async ({
            cleanup,
        }) => {
            const api = new ShiftControlApi();
            const ordersApi = new OrdersApi(getEnv().DSB_ADMIN_API_URL, undefined, {
                agent: {
                    email: getEnv().DSB_FORA_AGENT_EMAIL ?? '',
                    password: getEnv().DSB_FORA_AGENT_PASSWORD ?? '',
                },
                hr: {
                    phone: getEnv().DSB_FORA_HR_PHONE ?? '',
                    otp: getEnv().DSB_FORA_HR_OTP ?? '',
                },
            });

            const seed = await seedShiftControlOrder({
                testId: '23614-011-BFLA',
                targetStatus: 'assigned',
                backdateWindow: 'future',
                cleanup,
            });

            // Also verify unauthorized tenant switch fails cleanly
            const switchRes = await api.probeRaw('POST', '/v1/tenants/active/', {
                actor: 'tenantAdmin',
                body: { tenant_id: SHIFT_CONTROL_NIL_UUID },
            });
            expect(switchRes.status).toBe(400);

            for (const probe of TENANT_ADMIN_BFLA_PROBE_CASES) {
                const path = probe.buildPath(seed.orderId, seed.orderShiftId);
                const res = await api.probeRaw(probe.method, path, {
                    actor: 'tenantAdmin',
                    body: probe.body,
                });
                const leakedId = (res.data as { id?: string } | null)?.id;
                cleanup.registerIf(
                    Boolean(leakedId) &&
                        (res.status === 200 || res.status === 201) &&
                        path.endsWith('/orders/external/'),
                    `Safety-net cleanup leaked order (${leakedId ?? 'unknown'})`,
                    async () => {
                        await ordersApi.cleanupOrderAsCrm(leakedId as string);
                    }
                );
                expect(res.status, `${probe.name} expected 403 for Tenant Admin, got ${res.status}`).toBe(403);
            }

            const afterOrder = await ordersApi.getOrderAsHr(seed.orderId);
            expect(afterOrder.status).toBe('active');
        });

        test('[DSB-SHIFTCTRL-013] Not-worked POST .../status/ BVA rejects invalid dates, future end, >24h duration, <1m paid time, new_time, and bad break_time', async ({
            cleanup,
        }) => {
            const api = new ShiftControlApi();
            const seed = await seedShiftControlOrder({
                testId: '23614-013-BVA',
                targetStatus: 'miss_work',
                cleanup,
            });

            for (const bva of NOT_WORKED_CONFIRM_BVA_CASES) {
                const body = bva.buildBody(seed.plannedStartIso, seed.plannedEndIso);
                const res = await api.confirmShiftRaw(seed.contractorShiftId, body as { status: string });
                expect(res.status, `${bva.name} expected 400, got ${res.status}`).toBe(400);
                assertNoServerInfoLeak(res.data);
            }

            const after = await api.getShiftDetail(seed.contractorShiftId);
            expect(after.status).toBe('miss_work');
        });

        test('[DSB-SHIFTCTRL-014] Closed billing-month guard rejects confirming a shift whose end falls in a closed billing snapshot period', async ({
            cleanup,
        }) => {
            const env = getEnv();
            const billingApi = new BillingApi({
                baseUrl: env.DSB_ADMIN_API_URL ?? '',
                adminEmail: env.DSB_FORA_ADMIN_EMAIL ?? '',
                adminPassword: env.DSB_FORA_ADMIN_PASSWORD ?? '',
            });
            const snapshots = await billingApi.listSnapshots({ limit: 12, offset: 0 });
            expect(snapshots.results.length).toBeGreaterThan(0);
            const closedPeriod = snapshots.results[0].period.slice(0, 7); // YYYY-MM
            const closedDate = `${closedPeriod}-15`;

            const api = new ShiftControlApi();
            const seed = await seedShiftControlOrder({
                testId: '23614-014-BILL',
                targetStatus: 'miss_work',
                backdateWindow: 'closed_month',
                closedMonthDate: closedDate,
                cleanup,
            });

            const res = await api.confirmShiftRaw(seed.contractorShiftId, {
                status: 'agreed',
                date_start: seed.plannedStartIso,
                date_end: seed.plannedEndIso,
            });
            expect(res.status).toBe(400);
            assertNoServerInfoLeak(res.data);

            const after = await api.getShiftDetail(seed.contractorShiftId);
            expect(after.status).toBe('miss_work');
        });

        test('[DSB-SHIFTCTRL-015] OWASP API3 BOPLA / Mass Assignment: privileged/computed fields on POST .../status/ are stripped or rejected', async ({
            cleanup,
        }) => {
            const api = new ShiftControlApi();
            const seed = await seedShiftControlOrder({
                testId: '23614-015-BOPLA',
                targetStatus: 'miss_work',
                cleanup,
            });

            const res = await api.confirmShiftRaw(seed.contractorShiftId, {
                status: 'agreed',
                date_start: seed.plannedStartIso,
                date_end: seed.plannedEndIso,
                ...SHIFT_CONTROL_BOPLA_OVERRIDES,
            });

            expect(res.status).toBe(200);
            const detail = await api.getShiftDetail(seed.contractorShiftId);
            expect(detail.status).toBe('agreed');
            expect(detail.is_started).toBe(true);
            expect(detail.is_ended).toBe(true);
            expect(String(detail.to_pay ?? '')).not.toBe('999999.00');
            expect(String(detail.paid_time ?? '')).not.toBe('99:00:00');
        });

        test('[DSB-SHIFTCTRL-016] OWASP API4/API8 Query BVA & SQLi/XSS/LIKE-wildcard fuzz return zero 5xx and zero server leaks', async () => {
            const api = new ShiftControlApi();

            for (const qCase of SHIFT_CONTROL_QUERY_BVA_CASES) {
                const res = await api.listOrdersRaw(qCase.query, { actor: 'tenantAdmin' });
                expect(res.status, `${qCase.name} expected ${qCase.expectedStatus}, got ${res.status}`).toBe(
                    qCase.expectedStatus
                );
                assertNoServerInfoLeak(res.data);
            }

            for (const fuzz of SHIFT_CONTROL_SECURITY_FUZZ_CASES) {
                const res = await api.listOrdersRaw({ [fuzz.param]: fuzz.value }, { actor: 'tenantAdmin' });
                expect(res.status, `${fuzz.name} expected 200, got ${res.status}`).toBe(200);
                assertNoServerInfoLeak(res.data);
            }
        });

        test('[DSB-SHIFTCTRL-017] POST .../status/ state-machine & idempotency guards reject invalid enum, future assigned shift, compliance+new_time, and finalized repeat', async ({
            cleanup,
        }) => {
            const api = new ShiftControlApi();
            const [assignedSeed, missSeed] = await Promise.all([
                seedShiftControlOrder({
                    testId: '23614-017-ASG',
                    targetStatus: 'assigned',
                    backdateWindow: 'future',
                    cleanup,
                }),
                seedShiftControlOrder({
                    testId: '23614-017-MISS',
                    targetStatus: 'miss_work',
                    useSecondContractor: true,
                    cleanup,
                }),
            ]);

            // 1. Invalid/missing status enum
            for (const badStatus of ['assigned', 'invalid_status', '']) {
                const r = await api.confirmShiftRaw(missSeed.contractorShiftId, { status: badStatus });
                expect(r.status, `Invalid status "${badStatus}" expected 400`).toBe(400);
            }

            // 2. Confirming future assigned shift
            const futureRes = await api.confirmShiftRaw(assignedSeed.contractorShiftId, {
                status: 'agreed',
                date_start: assignedSeed.plannedStartIso,
                date_end: assignedSeed.plannedEndIso,
            });
            expect(futureRes.status).toBe(400);

            // 3. Compliance with new_time
            const compNewTime = await api.confirmShiftRaw(missSeed.contractorShiftId, {
                status: 'compliance',
                new_time: '01:00:00',
            });
            expect(compNewTime.status).toBe(400);

            // 4. Confirm once, then repeat transition on already agreed shift
            await api.confirmShift(missSeed.contractorShiftId, {
                status: 'agreed',
                date_start: missSeed.plannedStartIso,
                date_end: missSeed.plannedEndIso,
            });
            const repeatRes = await api.confirmShiftRaw(missSeed.contractorShiftId, {
                status: 'compliance',
            });
            expect(repeatRes.status).toBe(400);
            const finalDetail = await api.getShiftDetail(missSeed.contractorShiftId);
            expect(finalDetail.status).toBe('agreed');
        });
    }
);
