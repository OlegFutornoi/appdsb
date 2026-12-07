import { expect, test } from '@playwright/test';
import { requireDsCrmWebEnv } from '@config/env.js';
import { ActiveOrdersPage } from '@tests/web/ds/crm/pages/ActiveOrdersPage.js';

test.describe(
    'DS CRM Order Search & Filters Web UI (Negative & Security — Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23585 https://redmine.eco-n-tech.co.uk/issues/23536',
    {
        tag: [
            '@ds_crm', // product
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
        test('[CRM-ORDERSEARCH-004] Unauthenticated /activeOrders redirects to /login, non-matching and special-char queries preserve status=active with zero results and zero runtime errors', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            const env = requireDsCrmWebEnv();
            const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);

            // 1. AuthN guard on /activeOrders
            await activeOrdersPage.gotoActiveOrdersExpectUnauthenticatedRedirect();

            // 2. Authenticated negative & boundary search probes
            activeOrdersPage.startRuntimeGuard();
            try {
                await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);
                await activeOrdersPage.gotoActiveOrdersTabAndCapture();

                const noMatchQuery = '__AQA_NO_SUCH_CRM_ORDER_23585__';
                const noMatchRes = await activeOrdersPage.searchOrdersAndCapture(noMatchQuery);
                activeOrdersPage.assertListResponseMatchesFilter(noMatchRes, {
                    statuses: ['active'],
                    isOpen: 'true',
                    search: noMatchQuery,
                });
                expect(noMatchRes.items, 'Non-matching search must return 0 items').toHaveLength(0);
                await activeOrdersPage.assertEmptyListState();

                // Special characters / punctuation boundary in UI search must not break filter or execute script
                const specialQuery = `"test'()[]`;
                const specialRes = await activeOrdersPage.searchOrdersAndCapture(specialQuery);
                activeOrdersPage.assertListResponseMatchesFilter(specialRes, {
                    statuses: ['active'],
                    isOpen: 'true',
                    search: specialQuery,
                });
                expect(specialRes.items, 'Non-matching special-char search must return 0 items').toHaveLength(0);
                await activeOrdersPage.assertEmptyListState();

                activeOrdersPage.assertZeroRuntimeErrors();
            } finally {
                activeOrdersPage.stopRuntimeGuard();
            }
        });
    }
);
