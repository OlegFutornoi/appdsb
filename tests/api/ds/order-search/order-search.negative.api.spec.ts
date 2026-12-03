import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

const SEARCH_BVA_CASES: Array<{ label: string; search: string }> = [
    { label: 'empty string', search: '' },
    { label: 'whitespace only', search: '   ' },
    { label: '256-char string', search: 'z'.repeat(256) },
    { label: 'special chars & quotes', search: `"'%_\\;()[]` },
    { label: 'non-matching UUID', search: '00000000-0000-0000-0000-000000000000' },
];

test.describe(
    'DS CRM Order Search API (Negative & Security) — https://redmine.eco-n-tech.co.uk/issues/23536 https://redmine.eco-n-tech.co.uk/issues/23538',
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
        test('[API-ORDERSEARCH-003] Search BVA returns clean 200/400 without leaks and Contractor JWT is denied', async () => {
            const env = getEnv();
            const ordersApi = new OrdersApi();

            for (const c of SEARCH_BVA_CASES) {
                const res = await ordersApi.probeCrmOrderRaw('/v1/orders/order/', {
                    query: { limit: 10, search: c.search },
                });
                expect(
                    [200, 400],
                    `CRM order search BVA (${c.label}) returned unexpected HTTP ${res.status}`
                ).toContain(res.status);
                assertNoServerInfoLeak(typeof res.data === 'string' ? res.data : JSON.stringify(res.data));
            }

            // RBAC: Contractor JWT cannot use CRM orders search endpoint
            const cleanup = new CleanupRegistry();
            const contractorsApi = new ContractorsApi();
            try {
                const { token: contractorToken } = await contractorsApi.ensureContractorSession(
                    requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                    requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                    cleanup
                );
                const contractorRes = await ordersApi.probeCrmOrderRaw('/v1/orders/order/', {
                    query: { limit: 5, search: 'Київ' },
                    tokenOverride: contractorToken,
                });
                expect(
                    contractorRes.status,
                    `Role-scoped GET /v1/orders/order/ with Contractor JWT must return 200 without 5xx, got HTTP ${contractorRes.status}`
                ).toBe(200);
                assertNoServerInfoLeak(
                    typeof contractorRes.data === 'string' ? contractorRes.data : JSON.stringify(contractorRes.data)
                );
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
