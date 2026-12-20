import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { feedOpenOrdersPageSchema } from '@shared/api/ds/schemas/feedFilters.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    assertNoHrPiiOrQrShiftLeak,
    buildKyivOrderTimeEntryForDay,
    buildMr677LockedV1Endpoints,
    FEED_CALENDAR_SECURITY_FUZZ_CASES,
    getFeedCalendarDateBvaCases,
    getKyivDateOffset,
} from '@shared/helpers/feedCalendarCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';
import {
    requireContractorCredentials,
    assertShiftDateBvaResponse,
    assertShiftDateFuzzRejected,
    resolveSampleOrderId,
    extractPagedOrderIds,
    getV2ParityTargets,
    assertV2PublicEndpointPayload,
    readOnlyFilters,
    mutatingFilters,
} from '@tests/api/ds/feed-calendar/support/feed-calendar.negative.api.support.js';

test.describe('DS Feed Header Calendar API (Negative & Security) — https://redmine.eco-n-tech.co.uk/issues/23555 & https://redmine.eco-n-tech.co.uk/issues/23573', () => {
    test.describe(
        'Read-only shift_date BVA, method enforcement, and MR 677 lockdown',
        {
            tag: [
                '@ds_api', // product
                '@prod_safe', // safety
                '@regression', // level
                '@negative', // type
                '@boundary', // type
                '@security', // type
                '@auth', // feature
                '@orders', // feature
            ],
        },
        () => {
            test('[API-FEEDCAL-005] shift_date BVA rejects invalid/impossible dates with 400 and handles empty/out-of-range dates cleanly', async () => {
                const bvaCases = getFeedCalendarDateBvaCases();
                expect(bvaCases.length).toBeGreaterThan(0);
                for (const testCase of bvaCases) {
                    const res = await readOnlyFilters.feedApi.probeOpenOrdersRaw({
                        shift_date: testCase.shiftDate,
                        limit: 20,
                    });
                    assertShiftDateBvaResponse(res, testCase);
                }
            });

            test('[API-FEEDCAL-007] Mutating HTTP methods on /v2/orders/order/open/ with shift_date are rejected (401/403/405)', async () => {
                const endpoint = `/v2/orders/order/open/?shift_date=${getKyivDateOffset(1)}`;
                for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
                    const res = await readOnlyFilters.feedApi.probeRaw(endpoint, {
                        method,
                        body: method === 'DELETE' ? undefined : { shift_date: getKyivDateOffset(1) },
                        auth: 'none',
                    });
                    expect([401, 403, 405], `${method} ${endpoint} must be rejected with 401/403/405`).toContain(
                        res.status
                    );
                    assertNoServerInfoLeak(res.data);
                }
            });

            test('[API-FEEDCAL-008] MR 677 lockdown: anonymous and invalid-JWT /v1/orders/order/* endpoints return 401 while v2 open feed stays public', async () => {
                const ordersApi = new OrdersApi();
                const sampleOrderId = await resolveSampleOrderId(
                    readOnlyFilters.feedApi,
                    ordersApi,
                    'v1 lockdown probe'
                );
                for (const ep of buildMr677LockedV1Endpoints(sampleOrderId)) {
                    const anonRes = await readOnlyFilters.feedApi.probeRaw(ep.path, { method: 'GET', auth: 'none' });
                    expect(anonRes.status, `${ep.description} [anon] (got ${anonRes.status})`).toBe(401);
                    assertNoServerInfoLeak(anonRes.data);

                    const invalidJwtRes = await readOnlyFilters.feedApi.probeRaw(ep.path, {
                        method: 'GET',
                        token: 'invalid.jwt.token',
                    });
                    expect(invalidJwtRes.status, `${ep.description} [invalid-jwt] (got ${invalidJwtRes.status})`).toBe(
                        401
                    );
                    assertNoServerInfoLeak(invalidJwtRes.data);
                }

                const v2GuestRes = await readOnlyFilters.feedApi.probeOpenOrdersRaw({
                    shift_date: getKyivDateOffset(1),
                    limit: 5,
                });
                expect(
                    v2GuestRes.status,
                    'GET /v2/orders/order/open/?shift_date=... must stay guest-accessible (200)'
                ).toBe(200);
                assertSchema(feedOpenOrdersPageSchema, v2GuestRes.data, 'GET /v2/orders/order/open/?shift_date=...');
            });

            test('[API-FEEDCAL-013] MR 677 BFLA: authenticated Contractor is blocked (403) on all 4 v1 order endpoints', async () => {
                const { phone, otp } = requireContractorCredentials();
                const authApi = new ToworkAuthApi(getEnv().ADMIN_API_URL);
                const ordersApi = new OrdersApi();
                const contractorAuth = await authApi.loginContractorWithOtp(phone, otp);
                const sampleOrderId = await resolveSampleOrderId(
                    readOnlyFilters.feedApi,
                    ordersApi,
                    'contractor BFLA probe'
                );

                for (const ep of buildMr677LockedV1Endpoints(sampleOrderId)) {
                    const res = await readOnlyFilters.feedApi.probeRaw(ep.path, {
                        method: 'GET',
                        token: contractorAuth.token,
                    });
                    expect(res.status, `Contractor ${ep.path} must return 403 (got ${res.status})`).toBe(403);
                    assertNoServerInfoLeak(res.data);
                    assertNoHrPiiOrQrShiftLeak(res.data, `contractor-${ep.id}`);
                }
            });

            test('[API-FEEDCAL-014] MR 677 RBAC & BOLA: CRM Agent gets 200 on v1, HR gets 200 on own detail/shifts, 403 on v1 open, and 404 on Company B detail/shifts', async () => {
                const ordersApi = new OrdersApi();
                const hrProfile = await ordersApi.getHrProfile();
                const [ownCompanyOrders, crmOrders, hrScopedListRes] = await Promise.all([
                    ordersApi.listCrmOrders({ limit: 10, client: hrProfile.company.id, status: 'active' }),
                    ordersApi.listCrmOrders({ limit: 100 }),
                    readOnlyFilters.feedApi.probeRaw('/v1/orders/order/?limit=5', { method: 'GET', auth: 'hr' }),
                ]);
                const ownOrder = requireDefined(
                    ownCompanyOrders[0],
                    `Expected at least 1 CRM order for HR company ${hrProfile.company.id}`
                );
                const otherCompanyOrder = requireDefined(
                    crmOrders.find((o) => {
                        const clientId = typeof o.client === 'string' ? o.client : o.client?.id;
                        return Boolean(clientId && clientId !== hrProfile.company.id);
                    }),
                    'Expected at least 1 CRM order belonging to another company for BOLA test'
                );

                for (const ep of buildMr677LockedV1Endpoints(ownOrder.id)) {
                    const crmRes = await readOnlyFilters.feedApi.probeRaw(ep.path, { method: 'GET', auth: 'crm' });
                    expect(crmRes.status, `CRM Agent ${ep.path} must return 200 (got ${crmRes.status})`).toBe(200);
                }

                const hrOpenRes = await readOnlyFilters.feedApi.probeRaw('/v1/orders/order/open/', {
                    method: 'GET',
                    auth: 'hr',
                });
                expect(hrOpenRes.status, `HR /v1/orders/order/open/ must return 403 (got ${hrOpenRes.status})`).toBe(
                    403
                );

                expect(
                    hrScopedListRes.status,
                    `HR /v1/orders/order/ must return 200 (got ${hrScopedListRes.status})`
                ).toBe(200);
                const hrOrderIds = extractPagedOrderIds(hrScopedListRes.data);
                const hrOwnOrderId = requireDefined(
                    hrOrderIds[0],
                    'Expected at least 1 HR-scoped order in GET /v1/orders/order/'
                );

                const [hrOwnDetailRes, hrOwnShiftsRes] = await Promise.all([
                    readOnlyFilters.feedApi.probeRaw(`/v1/orders/order/${hrOwnOrderId}/`, {
                        method: 'GET',
                        auth: 'hr',
                    }),
                    readOnlyFilters.feedApi.probeRaw(`/v1/orders/order/${hrOwnOrderId}/shifts/`, {
                        method: 'GET',
                        auth: 'hr',
                    }),
                ]);
                expect(
                    hrOwnDetailRes.status,
                    `HR own /v1/orders/order/${hrOwnOrderId}/ must return 200 (got ${hrOwnDetailRes.status})`
                ).toBe(200);
                expect(
                    hrOwnShiftsRes.status,
                    `HR own /v1/orders/order/${hrOwnOrderId}/shifts/ must return 200 (got ${hrOwnShiftsRes.status})`
                ).toBe(200);

                const [hrBolaDetailRes, hrBolaShiftsRes] = await Promise.all([
                    readOnlyFilters.feedApi.probeRaw(`/v1/orders/order/${otherCompanyOrder.id}/`, {
                        method: 'GET',
                        auth: 'hr',
                    }),
                    readOnlyFilters.feedApi.probeRaw(`/v1/orders/order/${otherCompanyOrder.id}/shifts/`, {
                        method: 'GET',
                        auth: 'hr',
                    }),
                ]);
                expect(
                    hrBolaDetailRes.status,
                    `HR cross-tenant /v1/orders/order/${otherCompanyOrder.id}/ must return 404 BOLA (got ${hrBolaDetailRes.status})`
                ).toBe(404);
                expect(
                    hrBolaShiftsRes.status,
                    `HR cross-tenant /v1/orders/order/${otherCompanyOrder.id}/shifts/ must return 404 BOLA (got ${hrBolaShiftsRes.status})`
                ).toBe(404);
            });
        }
    );

    test.describe(
        'Mutating OWASP fuzzing and v2 public parity leak guard',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@regression', // level
                '@negative', // type
                '@security', // type
                '@auth', // feature
                '@orders', // feature
            ],
        },
        () => {
            let cleanup: CleanupRegistry;

            test.beforeEach(() => {
                cleanup = new CleanupRegistry();
            });

            test.afterEach(async () => {
                await cleanup.runAll();
            });

            test('[API-FEEDCAL-006] OWASP shift_date fuzzing (SQLi, XSS, traversal, CRLF, 10KB) never leaks 5xx or stack traces', async () => {
                expect(FEED_CALENDAR_SECURITY_FUZZ_CASES.length).toBeGreaterThan(0);
                for (const fuzz of FEED_CALENDAR_SECURITY_FUZZ_CASES) {
                    const res = await readOnlyFilters.feedApi.probeOpenOrdersRaw({
                        shift_date: fuzz.payload,
                        limit: 20,
                    });
                    assertShiftDateFuzzRejected(res, fuzz);
                }
            });

            test('[API-FEEDCAL-012] MR 677 v2 public parity: guest access to v2 open/detail/shifts returns 200 without HR PII or QR shift leak', async () => {
                test.setTimeout(90_000);
                const leafCategories = await mutatingFilters.contractorsApi.getLeafCategories();
                const category = requireDefined(leafCategories[0], 'Expected at least 1 leaf category');
                const day2 = buildKyivOrderTimeEntryForDay(2);

                const seeded = await mutatingFilters.ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `FEEDCAL-012-V2-${Date.now()}`,
                    extraPayloadFields: { order_time: [day2.orderTimeEntry] },
                });
                cleanup.register(`cleanup v2 parity order ${seeded.order.id}`, async () => {
                    await mutatingFilters.ordersApi.cleanupOrderAsCrm(seeded.order.id);
                });
                await mutatingFilters.ordersApi.changeOrderStatusAsCrm(seeded.order.id, 'active');

                for (const ep of getV2ParityTargets(seeded.order.id, day2.dateStr)) {
                    const res = await readOnlyFilters.feedApi.probeRaw(ep.targetPath, { method: 'GET', auth: 'none' });
                    expect(res.status, `${ep.description} (got ${res.status})`).toBe(200);
                    assertV2PublicEndpointPayload(ep.id, res.data, seeded.order.id, ep.targetPath);
                }
            });
        }
    );
});
