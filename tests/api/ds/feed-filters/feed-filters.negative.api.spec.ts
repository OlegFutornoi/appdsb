import { expect, test } from '@playwright/test';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { FeedFiltersApi } from '@shared/api/ds/feedFiltersApi.js';
import { feedOpenOrdersPageSchema } from '@shared/api/ds/schemas/feedFilters.schema.js';
import {
    FEED_BRAND_NEGATIVE_BVA_CASES,
    FEED_FILTERS_SECURITY_FUZZ_CASES,
    FEED_TAG_NEGATIVE_BVA_CASES,
    type FeedSecurityFuzzCase,
} from '@shared/helpers/feedFiltersCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function assertOpenOrdersNegativeResponse(status: number, rawData: unknown, expectEmpty: boolean, label: string): void {
    expect(status, `${label} returned HTTP ${status}`).toBe(200);
    assertNoServerInfoLeak(rawData);
    const parsed = assertSchema(feedOpenOrdersPageSchema, rawData, label);
    if (expectEmpty) {
        expect(parsed.count, `${label} must return count=0`).toBe(0);
        expect(parsed.results).toEqual([]);
    }
}

async function runSecurityFuzzProbe(feedApi: FeedFiltersApi, fuzz: FeedSecurityFuzzCase): Promise<void> {
    const query = fuzz.param === 'tags' ? { tags: fuzz.payload, limit: 20 } : { brands: [fuzz.payload], limit: 20 };
    const res = await feedApi.probeOpenOrdersRaw(query);
    expect([200, 400, 422], `[${fuzz.id}] ${fuzz.description} must return 200 or 400/422 (never 5xx)`).toContain(
        res.status
    );
    assertNoServerInfoLeak(res.data);
    if (res.status === 200) {
        const parsed = assertSchema(feedOpenOrdersPageSchema, res.data, `security:${fuzz.id}`);
        expect(
            parsed.results,
            `[${fuzz.id}] ${fuzz.description}: security fuzz payload must never match orders`
        ).toHaveLength(0);
    }
}

test.describe(
    'DS Feed Quick Filters API (Negative & Boundary — Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23553',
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
        const feedApi = new FeedFiltersApi();

        test('[API-FEEDFILTER-006] Unavailable, unknown, mixed, and boundary tags query params return safe 200 responses', async () => {
            for (const testCase of FEED_TAG_NEGATIVE_BVA_CASES) {
                const res = await feedApi.probeOpenOrdersRaw({ tags: testCase.tagsParam, limit: 20 });
                expect(res.status, `[${testCase.id}] ${testCase.description} returned HTTP ${res.status}`).toBe(200);
                assertOpenOrdersNegativeResponse(
                    res.status,
                    res.data,
                    testCase.expectEmpty,
                    `[${testCase.id}] ${testCase.description}`
                );
            }
        });

        test('[API-FEEDFILTER-007] Brand negative & boundary cases (nonexistent, comma-joined, empty, whitespace) behave safely', async () => {
            for (const testCase of FEED_BRAND_NEGATIVE_BVA_CASES) {
                const res = await feedApi.probeOpenOrdersRaw({ brands: testCase.brands, limit: 20 });
                expect(res.status, `[${testCase.id}] ${testCase.description} returned HTTP ${res.status}`).toBe(200);
                assertOpenOrdersNegativeResponse(
                    res.status,
                    res.data,
                    testCase.expectEmpty,
                    `[${testCase.id}] ${testCase.description}`
                );
            }
        });
    }
);

test.describe(
    'DS Feed Quick Filters API (Security — Mutating) — https://redmine.eco-n-tech.co.uk/issues/23553',
    {
        tag: [
            '@ds_api', // product
            '@mutating', // safety
            '@regression', // level
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        const feedApi = new FeedFiltersApi();

        test('[API-FEEDFILTER-008] OWASP security: SQLi/XSS/wildcard fuzzing, unauthenticated dictionaries (401), and HTTP method restrictions (405)', async () => {
            for (const fuzz of FEED_FILTERS_SECURITY_FUZZ_CASES) {
                await runSecurityFuzzProbe(feedApi, fuzz);
            }

            for (const dictPath of [
                '/v1/orders/order-advantages/',
                '/v1/orders/key-requirements/',
                '/v1/orders/expirience-requirements/',
            ]) {
                const res = await feedApi.probeRaw(dictPath, { method: 'GET', auth: 'none' });
                expect(res.status, `Unauthenticated GET ${dictPath} must return 401`).toBe(401);
                assertNoServerInfoLeak(res.data);
            }

            for (const method of ['POST', 'PUT', 'DELETE'] as const) {
                const res = await feedApi.probeRaw('/v2/orders/order/feed-filters/', {
                    method,
                    body: method === 'DELETE' ? undefined : { code: 'injected' },
                    auth: 'crm',
                });
                expect([403, 405], `${method} /v2/orders/order/feed-filters/ must be rejected with 405`).toContain(
                    res.status
                );
                assertNoServerInfoLeak(res.data);
            }
        });
    }
);
