import { expect, test } from '@playwright/test';
import {
    FEED_BRAND_NEGATIVE_BVA_CASES,
    FEED_FILTERS_SECURITY_FUZZ_CASES,
    FEED_TAG_NEGATIVE_BVA_CASES,
} from '@shared/helpers/feedFiltersCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';
import {
    assertOpenOrdersNegativeResponse,
    runSecurityFuzzProbe,
    suite1,
    suite2,
} from '@tests/api/ds/feed-filters/support/feed-filters.negative.api.support.js';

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
        test('[API-FEEDFILTER-006] Unavailable, unknown, mixed, and boundary tags query params return safe 200 responses', async () => {
            for (const testCase of FEED_TAG_NEGATIVE_BVA_CASES) {
                const res = await suite1.feedApi.probeOpenOrdersRaw({ tags: testCase.tagsParam, limit: 20 });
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
                const res = await suite1.feedApi.probeOpenOrdersRaw({ brands: testCase.brands, limit: 20 });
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
        test('[API-FEEDFILTER-008] OWASP security: SQLi/XSS/wildcard fuzzing, unauthenticated dictionaries (401), and HTTP method restrictions (405)', async () => {
            for (const fuzz of FEED_FILTERS_SECURITY_FUZZ_CASES) {
                await runSecurityFuzzProbe(suite2.feedApi, fuzz);
            }

            for (const dictPath of [
                '/v1/orders/order-advantages/',
                '/v1/orders/key-requirements/',
                '/v1/orders/expirience-requirements/',
            ]) {
                const res = await suite2.feedApi.probeRaw(dictPath, { method: 'GET', auth: 'none' });
                expect(res.status, `Unauthenticated GET ${dictPath} must return 401`).toBe(401);
                assertNoServerInfoLeak(res.data);
            }

            for (const method of ['POST', 'PUT', 'DELETE'] as const) {
                const res = await suite2.feedApi.probeRaw('/v2/orders/order/feed-filters/', {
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
