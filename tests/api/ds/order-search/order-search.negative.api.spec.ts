import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

interface BvaCase {
    label: string;
    search: string;
    expectZeroOn200?: boolean;
}

interface SecurityBypassCase {
    label: string;
    search: string;
    expectZeroResults: boolean;
    literalChar?: string;
}

const PROD_SAFE_SEARCH_BVA_CASES: BvaCase[] = [
    { label: 'empty string', search: '' },
    { label: 'whitespace only', search: '   ' },
    { label: 'single char', search: 'a' },
    { label: '256-char string', search: 'z'.repeat(256) },
    { label: '512-char string', search: 'z'.repeat(512) },
    { label: 'non-matching UUID', search: '00000000-0000-0000-0000-000000000000', expectZeroOn200: true },
];

const SECURITY_BYPASS_CASES: SecurityBypassCase[] = [
    { label: 'LIKE wildcard %', search: '%', expectZeroResults: false, literalChar: '%' },
    { label: 'LIKE wildcard _', search: '_', expectZeroResults: false, literalChar: '_' },
    { label: 'special chars & quotes', search: `"'%_\\;()[]`, expectZeroResults: true },
    { label: 'SQLi tautology payload', search: "' OR 1=1 --", expectZeroResults: true },
    { label: 'XSS script payload', search: '<script>alert(1)</script>', expectZeroResults: true },
];

function extractRawResults(data: unknown): Array<Record<string, unknown>> {
    if (Array.isArray(data)) return data as Array<Record<string, unknown>>;
    if (
        data &&
        typeof data === 'object' &&
        'results' in data &&
        Array.isArray((data as { results?: unknown }).results)
    ) {
        return (data as { results: Array<Record<string, unknown>> }).results;
    }
    return [];
}

function rawOrderContainsLiteral(order: Record<string, unknown>, literal: string): boolean {
    const serialized = JSON.stringify({
        name: order.name,
        form_number: order.form_number,
        client: order.client,
        addresses: order.addresses,
        order_display_company_name: order.order_display_company_name,
    });
    return serialized.includes(literal);
}

function assertCleanResponse(status: number, data: unknown, allowed: number[], label: string): void {
    expect(allowed, `${label} returned unexpected HTTP ${status}`).toContain(status);
    assertNoServerInfoLeak(typeof data === 'string' ? data : JSON.stringify(data));
}

function assertSafeBvaResponse(status: number, data: unknown, c: BvaCase): void {
    assertCleanResponse(status, data, [200, 400], `CRM order search BVA (${c.label})`);
    if (c.expectZeroOn200 && status === 200) {
        expect(extractRawResults(data), `${c.label} must return 0 results`).toHaveLength(0);
    }
}

function assertContractorScopedResponse(status: number, data: unknown): void {
    assertCleanResponse(status, data, [200, 403], 'Contractor JWT on GET /v1/orders/order/');
    if (status === 200) {
        const contractorItems = extractRawResults(data);
        const forbiddenStatuses = new Set(['deleted', 'archived', 'declined', 'draft']);
        expect(
            contractorItems.every((o) => !forbiddenStatuses.has(String(o.status ?? '').toLowerCase())),
            'Contractor role-scoped orders must never expose deleted/archived/declined/draft CRM orders'
        ).toBe(true);
    }
}

function assertSecurityBypassResponse(status: number, data: unknown, c: SecurityBypassCase): void {
    assertCleanResponse(status, data, [200, 400], `Security probe (${c.label})`);
    if (status !== 200) return;

    const results = extractRawResults(data);
    if (c.expectZeroResults) {
        expect(
            results,
            `Security payload (${c.label}) must not bypass search filter — expected 0 results`
        ).toHaveLength(0);
        return;
    }
    if (c.literalChar) {
        expect(
            results.every((o) => rawOrderContainsLiteral(o, c.literalChar!)),
            `LIKE wildcard (${c.label}) must not match orders that do not literally contain "${c.literalChar}"`
        ).toBe(true);
    }
}

test.describe(
    'DS CRM Order Search API (Negative & Auth — Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23536 https://redmine.eco-n-tech.co.uk/issues/23538',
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
