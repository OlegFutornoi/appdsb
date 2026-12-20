import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    assertProdFeedDeprioritization,
    assertProdJoobleCompanyDisplay,
} from '@tests/api/ds/feed-ranking/support/feed-ranking.positive.api.support.js';

test.describe(
    'DS Open Feed Ranking & Jooble Display (Positive) — https://redmine.eco-n-tech.co.uk/issues/23514 https://redmine.eco-n-tech.co.uk/issues/23440 https://redmine.eco-n-tech.co.uk/issues/23538',
    {
        tag: [
            '@ds_api', // product
            '@prod', // env
            '@prod_safe', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test(
            '[API-FEED-001] Open feed returns valid orders and deprioritizes ДоСправи client orders strictly after all other companies on PROD',
            { tag: ['@smoke'] },
            async () => {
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

                    const feed = await shiftsApi.listOpenFeed(token, { limit: 200 });
                    expect(feed.length, 'Open feed must return at least 1 active order').toBeGreaterThan(0);
                    assertProdFeedDeprioritization(feed, env.TEST_ENV === 'prod');
                } finally {
                    await cleanup.runAll();
                }
            }
        );

        test('[API-FEED-002] Jooble / ДоСправи orders in PROD open feed display real company name and valid HTTPS logo or fallback', async () => {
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

                const feed = await shiftsApi.listOpenFeed(token, { limit: 200 });
                expect(feed.length, 'Open feed must return at least 1 order').toBeGreaterThan(0);
                assertProdJoobleCompanyDisplay(feed, env.TEST_ENV === 'prod');
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
