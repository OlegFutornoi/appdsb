import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    PROD_SAFE_SEARCH_BVA_CASES,
    SECURITY_BYPASS_CASES,
    offsetIsoDate,
    assertCleanResponse,
    assertSafeBvaResponse,
    assertFilterBvaResponse,
    assertContractorScopedResponse,
    assertSecurityBypassResponse,
} from '@tests/api/ds/order-search/support/order-search.negative.api.support.js';

test.describe(
    'DS CRM Order Search API (Negative & Auth — Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23536 https://redmine.eco-n-tech.co.uk/issues/23538 https://redmine.eco-n-tech.co.uk/issues/23585',
    {
        tag: [
            '@ds_crm_api', // product
            '@prod', // env
            '@prod_safe', // safety
            '@regression', // level
            '@negative', // type
            '@boundary', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-ORDERSEARCH-003] Safe search BVA returns clean 200/400, unauthenticated/invalid JWT gets 401, and Contractor JWT is role-scoped', async () => {
            test.setTimeout(60_000);
            const env = getEnv();
            const ordersApi = new OrdersApi();

            await Promise.all(
                PROD_SAFE_SEARCH_BVA_CASES.map(async (c) => {
                    const res = await ordersApi.probeCrmOrderRaw('/v1/orders/order/', {
                        query: { limit: 10, search: c.search },
                    });
                    assertSafeBvaResponse(res.status, res.data, c);
                })
            );

            const [noAuthRes, badTokenRes] = await Promise.all([
                ordersApi.probeCrmOrderRaw('/v1/orders/order/', {
                    query: { limit: 5, search: 'Київ' },
                    tokenOverride: null,
                }),
                ordersApi.probeCrmOrderRaw('/v1/orders/order/', {
                    query: { limit: 5, search: 'Київ' },
                    tokenOverride: 'invalid.jwt.token',
                }),
            ]);
            expect(noAuthRes.status, 'Unauthenticated GET /v1/orders/order/ must return 401').toBe(401);
            expect(badTokenRes.status, 'Malformed JWT on GET /v1/orders/order/ must return 401').toBe(401);
            assertCleanResponse(noAuthRes.status, noAuthRes.data, [401], 'Unauthenticated GET /v1/orders/order/');
            assertCleanResponse(badTokenRes.status, badTokenRes.data, [401], 'Malformed JWT on GET /v1/orders/order/');

            const cleanup = new CleanupRegistry();
            const contractorsApi = new ContractorsApi();
            try {
                const { token: contractorToken } = await contractorsApi.ensureContractorSession(
                    requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                    requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                    cleanup
                );
                const contractorRes = await ordersApi.probeCrmOrderRaw('/v1/orders/order/', {
                    query: { limit: 10, search: 'Київ' },
                    tokenOverride: contractorToken,
                });
                assertContractorScopedResponse(contractorRes.status, contractorRes.data);
            } finally {
                await cleanup.runAll();
            }
        });

        test('[API-ORDERSEARCH-009] Invalid status, is_open, and date_end filter BVA combined with search return clean 200/400 without leaks', async () => {
            const ordersApi = new OrdersApi();
            const filterBvaCases: Array<{
                label: string;
                query: Record<string, string | number | boolean>;
                expectZeroOn200?: boolean;
                maxItemsOn200?: number;
            }> = [
                {
                    label: 'invalid status enum with search',
                    query: { limit: 10, is_open: true, status: 'non_existent_status', search: 'Київ' },
                    expectZeroOn200: true,
                },
                {
                    label: 'invalid is_open boolean with search',
                    query: { limit: 10, is_open: 'not_a_boolean', status: 'active', search: 'Київ' },
                },
                {
                    label: 'zero limit boundary with search (API4)',
                    query: { limit: 0, is_open: true, status: 'active', search: 'Київ' },
                },
                {
                    label: 'extreme limit=10000 resource-consumption boundary (API4)',
                    query: { limit: 10000, is_open: true, status: 'active', search: 'Київ' },
                    maxItemsOn200: 1000,
                },
                {
                    label: 'malformed date_end_from with search',
                    query: { limit: 10, is_open: true, status: 'active', search: 'Київ', date_end_from: 'not-a-date' },
                },
                {
                    label: 'inverted date_end range with search',
                    query: {
                        limit: 10,
                        is_open: true,
                        status: 'active',
                        search: 'Київ',
                        date_end_from: offsetIsoDate(3650),
                        date_end_to: offsetIsoDate(-365),
                    },
                    expectZeroOn200: true,
                },
                {
                    label: 'far-future date_end window with search',
                    query: {
                        limit: 10,
                        is_open: true,
                        status: 'active',
                        search: 'Київ',
                        date_end_from: offsetIsoDate(3650),
                        date_end_to: offsetIsoDate(3650),
                    },
                    expectZeroOn200: true,
                },
            ];

            await Promise.all(
                filterBvaCases.map(async (c) => {
                    const res = await ordersApi.probeCrmOrderRaw('/v1/orders/order/', { query: c.query });
                    expect([200, 400, 429], `Filter BVA (${c.label}) returned unexpected HTTP ${res.status}`).toContain(
                        res.status
                    );
                    assertFilterBvaResponse(res.status, res.data, c);
                })
            );
        });
    }
);

test.describe(
    'DS CRM Order Search API (Security & Filter-Bypass — Non-Prod) — https://redmine.eco-n-tech.co.uk/issues/23536',
    {
        tag: [
            '@ds_crm_api', // product
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-ORDERSEARCH-006] SQLi, XSS, LIKE-wildcard, and invalid pagination never bypass filtering or leak internals', async () => {
            test.setTimeout(60_000);
            const ordersApi = new OrdersApi();

            await Promise.all(
                SECURITY_BYPASS_CASES.map(async (c) => {
                    const res = await ordersApi.probeCrmOrderRaw('/v1/orders/order/', {
                        query: { limit: 20, search: c.search },
                    });
                    expect([200, 400], `Security probe (${c.label}) returned unexpected HTTP ${res.status}`).toContain(
                        res.status
                    );
                    assertSecurityBypassResponse(res.status, res.data, c);
                })
            );

            const badPaginationCases: Array<{ label: string; query: Record<string, string | number | boolean> }> = [
                { label: 'negative limit', query: { limit: -1, search: 'Київ' } },
                { label: 'non-numeric limit', query: { limit: 'abc', search: 'Київ' } },
                { label: 'negative offset', query: { limit: 10, offset: -5, search: 'Київ' } },
            ];
            await Promise.all(
                badPaginationCases.map(async (p) => {
                    const res = await ordersApi.probeCrmOrderRaw('/v1/orders/order/', { query: p.query });
                    assertCleanResponse(res.status, res.data, [200, 400], `Invalid pagination (${p.label})`);
                })
            );
        });
    }
);
