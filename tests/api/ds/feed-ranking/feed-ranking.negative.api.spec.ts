import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

const FEED_QUERY_BVA_CASES: Array<{ label: string; query: Record<string, string | number> }> = [
    { label: 'limit=0', query: { limit: 0 } },
    { label: 'limit=-1', query: { limit: -1 } },
    { label: 'offset=-1', query: { offset: -1 } },
    { label: 'invalid ordering field', query: { ordering: 'nonexistent_field_xyz' } },
    { label: 'empty search string', query: { search: '' } },
    { label: 'oversized search string (256 chars)', query: { search: 'a'.repeat(256) } },
];

test.describe(
    'DS Open Feed Ranking & Jooble Display (Negative & BVA) — https://redmine.eco-n-tech.co.uk/issues/23514 https://redmine.eco-n-tech.co.uk/issues/23538',
    {
        tag: [
            '@ds_api', // product
            '@prod', // env
            '@prod_safe', // safety
            '@regression', // level
            '@negative', // type
            '@boundary', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-FEED-003] Open feed query BVA returns clean 200/400 without 500 or server info leaks', async () => {
            const env = getEnv();
            const cleanup = new CleanupRegistry();
            const contractorsApi = new ContractorsApi();
            const shiftsApi = new ShiftsApi();
            try {
                const { token } = await contractorsApi.ensureContractorSession(
                    requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                    requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                    cleanup
                );

                for (const c of FEED_QUERY_BVA_CASES) {
                    const res = await shiftsApi.probeOpenFeedRaw(token, c.query);
                    expect([200, 400], `Feed query BVA (${c.label}) returned unexpected HTTP ${res.status}`).toContain(
                        res.status
                    );
                    assertNoServerInfoLeak(typeof res.data === 'string' ? res.data : JSON.stringify(res.data));
                }
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
