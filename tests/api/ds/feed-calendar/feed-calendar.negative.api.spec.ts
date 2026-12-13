import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { FeedFiltersApi } from '@shared/api/ds/feedFiltersApi.js';
import { feedOpenOrdersPageSchema, shiftDateErrorSchema } from '@shared/api/ds/schemas/feedFilters.schema.js';
import type { HttpResponse } from '@shared/api/httpClient.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    assertNoHrPiiOrQrShiftLeak,
    buildKyivOrderTimeEntryForDay,
    buildMr677LockedV1Endpoints,
    buildMr677PublicV2Endpoints,
    FEED_CALENDAR_SECURITY_FUZZ_CASES,
    getFeedCalendarDateBvaCases,
    getKyivDateOffset,
    type FeedCalendarDateBvaCase,
    type FeedCalendarFuzzCase,
} from '@shared/helpers/feedCalendarCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function requireContractorCredentials(): { phone: string; otp: string } {
    const env = getEnv();
    const phone = env.DS_CONTRACTOR_1_PHONE ?? env.DS_CONTRACTOR_PHONE;
    const otp = env.DS_CONTRACTOR_1_OTP ?? env.DS_CONTRACTOR_OTP;
    return {
        phone: requireDefined(
            phone,
            `Missing DS_CONTRACTOR_1_PHONE / DS_CONTRACTOR_PHONE for TEST_ENV=${env.TEST_ENV}`
        ),
        otp: requireDefined(otp, `Missing DS_CONTRACTOR_1_OTP / DS_CONTRACTOR_OTP for TEST_ENV=${env.TEST_ENV}`),
    };
}

function assertShiftDateBvaResponse(res: HttpResponse<unknown>, testCase: FeedCalendarDateBvaCase): void {
    const label = `[${testCase.id}] ${testCase.description}`;
    expect(res.status, `${label}: expected HTTP ${testCase.expectedStatus}, got ${res.status}`).toBe(
        testCase.expectedStatus
    );
    assertNoServerInfoLeak(res.data);

    if (testCase.expectedStatus === 400) {
        const parsedError = assertSchema(shiftDateErrorSchema, res.data, label);
        expect(parsedError.shift_date.length, `${label}: expected non-empty shift_date error list`).toBeGreaterThan(0);
        return;
    }

    const parsedPage = assertSchema(feedOpenOrdersPageSchema, res.data, label);
    if (testCase.expectEmpty) {
        expect(parsedPage.count, `${label}: expected count=0`).toBe(0);
        expect(parsedPage.results, `${label}: expected empty results`).toEqual([]);
    }
}

function assertShiftDateFuzzRejected(res: HttpResponse<unknown>, fuzz: FeedCalendarFuzzCase): void {
    const label = `[${fuzz.id}] ${fuzz.description}`;
    expect(
        fuzz.expectedStatuses,
        `${label}: expected one of [${fuzz.expectedStatuses.join(', ')}], got ${res.status}`
    ).toContain(res.status);
    assertNoServerInfoLeak(res.data);

    if (res.status === 200) {
        const parsed = assertSchema(feedOpenOrdersPageSchema, res.data, `fuzz:${fuzz.id}`);
        expect(parsed.results, `${label}: fuzz payload must never match orders`).toHaveLength(0);
    }
}

async function resolveSampleOrderId(feedApi: FeedFiltersApi, ordersApi: OrdersApi, label: string): Promise<string> {
    const openPage = await feedApi.listOpenOrders({ limit: 1 });
    if (openPage.results[0]?.id) {
        return openPage.results[0].id;
    }
    const activeCrmOrders = await ordersApi.listCrmOrders({ limit: 1, status: 'active' });
    return requireDefined(activeCrmOrders[0]?.id, `Expected at least 1 active order for ${label}`);
}

function extractPagedOrderIds(payload: unknown): string[] {
    if (typeof payload !== 'object' || payload === null || !('results' in payload)) {
        return [];
    }
    const results = (payload as { results?: unknown }).results;
    if (!Array.isArray(results)) {
        return [];
    }
    return results
        .map((item) =>
            typeof item === 'object' && item !== null && 'id' in item ? (item as { id?: unknown }).id : null
        )
        .filter((id): id is string => typeof id === 'string' && id.length > 0);
}

function getV2ParityTargets(
    orderId: string,
    shiftDate: string
): Array<{ id: string; description: string; targetPath: string }> {
    return buildMr677PublicV2Endpoints(orderId).map((ep) => ({
        id: ep.id,
        description: ep.description,
        targetPath: ep.id === 'v2-open-orders' ? `${ep.path}?shift_date=${shiftDate}&limit=100` : ep.path,
    }));
}

function assertV2PublicEndpointPayload(
    endpointId: string,
    payload: unknown,
    seededOrderId: string,
    targetPath: string
): void {
    if (endpointId === 'v2-open-orders') {
        const page = assertSchema(feedOpenOrdersPageSchema, payload, endpointId);
        expect(page.results.length, 'Expected non-empty v2 open orders list').toBeGreaterThan(0);
        expect(
            page.results.some((o) => o.id === seededOrderId),
            `Seeded order ${seededOrderId} must be returned by ${targetPath}`
        ).toBe(true);
    } else if (endpointId === 'v2-order-detail') {
        expect(
            typeof payload === 'object' &&
                payload !== null &&
                'id' in payload &&
                (payload as { id?: unknown }).id === seededOrderId,
            `v2 order detail must match seeded order ${seededOrderId}`
        ).toBe(true);
    } else if (endpointId === 'v2-order-shifts') {
        expect(
            Array.isArray(payload) && payload.length > 0,
            `v2 order shifts for ${seededOrderId} must be non-empty`
        ).toBe(true);
    }
    assertNoHrPiiOrQrShiftLeak(payload, endpointId);
}

test.describe('DS Feed Header Calendar API (Negative & Security) — https://redmine.eco-n-tech.co.uk/issues/23555 & https://redmine.eco-n-tech.co.uk/issues/23573', () => {
    const feedApi = new FeedFiltersApi();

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
                    const res = await feedApi.probeOpenOrdersRaw({ shift_date: testCase.shiftDate, limit: 20 });
                    assertShiftDateBvaResponse(res, testCase);
                }
            });

            test('[API-FEEDCAL-007] Mutating HTTP methods on /v2/orders/order/open/ with shift_date are rejected (401/403/405)', async () => {
                const endpoint = `/v2/orders/order/open/?shift_date=${getKyivDateOffset(1)}`;
                for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
                    const res = await feedApi.probeRaw(endpoint, {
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
                const sampleOrderId = await resolveSampleOrderId(feedApi, ordersApi, 'v1 lockdown probe');
                for (const ep of buildMr677LockedV1Endpoints(sampleOrderId)) {
                    const anonRes = await feedApi.probeRaw(ep.path, { method: 'GET', auth: 'none' });
                    expect(anonRes.status, `${ep.description} [anon] (got ${anonRes.status})`).toBe(401);
                    assertNoServerInfoLeak(anonRes.data);

                    const invalidJwtRes = await feedApi.probeRaw(ep.path, {
                        method: 'GET',
                        token: 'invalid.jwt.token',
                    });
                    expect(invalidJwtRes.status, `${ep.description} [invalid-jwt] (got ${invalidJwtRes.status})`).toBe(
                        401
                    );
                    assertNoServerInfoLeak(invalidJwtRes.data);
                }

                const v2GuestRes = await feedApi.probeOpenOrdersRaw({ shift_date: getKyivDateOffset(1), limit: 5 });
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
                const sampleOrderId = await resolveSampleOrderId(feedApi, ordersApi, 'contractor BFLA probe');

                for (const ep of buildMr677LockedV1Endpoints(sampleOrderId)) {
                    const res = await feedApi.probeRaw(ep.path, { method: 'GET', token: contractorAuth.token });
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
                    feedApi.probeRaw('/v1/orders/order/?limit=5', { method: 'GET', auth: 'hr' }),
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
                    const crmRes = await feedApi.probeRaw(ep.path, { method: 'GET', auth: 'crm' });
                    expect(crmRes.status, `CRM Agent ${ep.path} must return 200 (got ${crmRes.status})`).toBe(200);
                }

                const hrOpenRes = await feedApi.probeRaw('/v1/orders/order/open/', { method: 'GET', auth: 'hr' });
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
                    feedApi.probeRaw(`/v1/orders/order/${hrOwnOrderId}/`, { method: 'GET', auth: 'hr' }),
                    feedApi.probeRaw(`/v1/orders/order/${hrOwnOrderId}/shifts/`, { method: 'GET', auth: 'hr' }),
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
                    feedApi.probeRaw(`/v1/orders/order/${otherCompanyOrder.id}/`, { method: 'GET', auth: 'hr' }),
                    feedApi.probeRaw(`/v1/orders/order/${otherCompanyOrder.id}/shifts/`, { method: 'GET', auth: 'hr' }),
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
            const ordersApi = new OrdersApi();
            const contractorsApi = new ContractorsApi();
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
                    const res = await feedApi.probeOpenOrdersRaw({ shift_date: fuzz.payload, limit: 20 });
                    assertShiftDateFuzzRejected(res, fuzz);
                }
            });

            test('[API-FEEDCAL-012] MR 677 v2 public parity: guest access to v2 open/detail/shifts returns 200 without HR PII or QR shift leak', async () => {
                test.setTimeout(90_000);
                const leafCategories = await contractorsApi.getLeafCategories();
                const category = requireDefined(leafCategories[0], 'Expected at least 1 leaf category');
                const day2 = buildKyivOrderTimeEntryForDay(2);

                const seeded = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `FEEDCAL-012-V2-${Date.now()}`,
                    extraPayloadFields: { order_time: [day2.orderTimeEntry] },
                });
                cleanup.register(`cleanup v2 parity order ${seeded.order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(seeded.order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(seeded.order.id, 'active');

                for (const ep of getV2ParityTargets(seeded.order.id, day2.dateStr)) {
                    const res = await feedApi.probeRaw(ep.targetPath, { method: 'GET', auth: 'none' });
                    expect(res.status, `${ep.description} (got ${res.status})`).toBe(200);
                    assertV2PublicEndpointPayload(ep.id, res.data, seeded.order.id, ep.targetPath);
                }
            });
        }
    );
});
