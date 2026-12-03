import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { requireDefined, type OpenOrderItem } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

const DOSPRAVY_DEPRIORITIZED_CLIENT_ID = 'eca648bf-92d0-429c-b430-6564d45b716c';

function assertProdFeedDeprioritization(feed: OpenOrderItem[], isProd: boolean): void {
    if (!isProd) return;
    const deprioritizedIndexes: number[] = [];
    const regularIndexes: number[] = [];

    feed.forEach((order, idx) => {
        if (order.client?.id?.toLowerCase() === DOSPRAVY_DEPRIORITIZED_CLIENT_ID) {
            deprioritizedIndexes.push(idx);
        } else {
            regularIndexes.push(idx);
        }
    });

    if (deprioritizedIndexes.length === 0) {
        throw new Error('Expected at least 1 ДоСправи order in PROD open feed (limit=200) to verify deprioritization');
    }
    if (regularIndexes.length === 0) return;

    const firstDeprioritized = deprioritizedIndexes[0];
    const lastRegular = regularIndexes[regularIndexes.length - 1];
    if (firstDeprioritized <= lastRegular) {
        throw new Error(
            `First ДоСправи order at index ${firstDeprioritized} must appear strictly after last regular order at index ${lastRegular}`
        );
    }
}

function assertProdJoobleCompanyDisplay(feed: OpenOrderItem[], isProd: boolean): void {
    const dospravyOrders = feed.filter((o) => o.client?.id?.toLowerCase() === DOSPRAVY_DEPRIORITIZED_CLIENT_ID);
    if (!isProd) return;
    if (dospravyOrders.length === 0) {
        throw new Error(
            'Expected at least 1 ДоСправи/Jooble order in PROD open feed (limit=200) to verify display name'
        );
    }

    const withRealName = dospravyOrders.filter((o) => {
        const displayName = (o.order_display_company_name || o.client?.name || '').trim();
        return displayName.length > 0 && !/^до\s*справи$/i.test(displayName);
    });
    if (withRealName.length === 0) {
        throw new Error(
            `Expected mapped Jooble/ДоСправи orders on PROD to expose real company names, found 0/${dospravyOrders.length}`
        );
    }

    for (const order of withRealName) {
        const logo = order.order_display_company_logo ?? order.client?.logo ?? order.client?.image;
        if (logo && !/^https?:\/\/.+/i.test(logo)) {
            throw new Error(`Order ${order.id} logo must be a valid HTTP(S) URL, got "${logo}"`);
        }
    }
}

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
