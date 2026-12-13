import { expect, test } from '@playwright/test';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { FeedFiltersApi } from '@shared/api/ds/feedFiltersApi.js';
import { feedOpenOrdersPageSchema, shiftDateErrorSchema } from '@shared/api/ds/schemas/feedFilters.schema.js';
import type { HttpResponse } from '@shared/api/httpClient.js';
import {
    buildMr677LockedV1Endpoints,
    FEED_CALENDAR_SECURITY_FUZZ_CASES,
    getFeedCalendarDateBvaCases,
    getKyivDateOffset,
    type FeedCalendarDateBvaCase,
    type FeedCalendarFuzzCase,
} from '@shared/helpers/feedCalendarCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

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

            test('[API-FEEDCAL-008] MR 677 lockdown: anonymous /v1/orders/order/* endpoints return 401 while v2 open feed stays public', async () => {
                const openPage = await feedApi.listOpenOrders({ limit: 1 });
                const sampleOrderId = openPage.results[0]?.id ?? '00000000-0000-0000-0000-000000000000';
                for (const ep of buildMr677LockedV1Endpoints(sampleOrderId)) {
                    const res = await feedApi.probeRaw(ep.path, { method: 'GET', auth: 'none' });
                    expect(res.status, `${ep.description} (got ${res.status})`).toBe(401);
                    assertNoServerInfoLeak(res.data);
                }

                const v2GuestRes = await feedApi.probeOpenOrdersRaw({ shift_date: getKyivDateOffset(1), limit: 5 });
                expect(
                    v2GuestRes.status,
                    'GET /v2/orders/order/open/?shift_date=... must stay guest-accessible (200)'
                ).toBe(200);
                assertSchema(feedOpenOrdersPageSchema, v2GuestRes.data, 'GET /v2/orders/order/open/?shift_date=...');
            });
        }
    );

    test.describe(
        'Mutating OWASP fuzzing on shift_date',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@regression', // level
                '@negative', // type
                '@security', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-FEEDCAL-006] OWASP shift_date fuzzing (SQLi, XSS, traversal, CRLF, 10KB) never leaks 5xx or stack traces', async () => {
                expect(FEED_CALENDAR_SECURITY_FUZZ_CASES.length).toBeGreaterThan(0);
                for (const fuzz of FEED_CALENDAR_SECURITY_FUZZ_CASES) {
                    const res = await feedApi.probeOpenOrdersRaw({ shift_date: fuzz.payload, limit: 20 });
                    assertShiftDateFuzzRejected(res, fuzz);
                }
            });
        }
    );
});
