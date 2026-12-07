import { expect, test } from '@playwright/test';
import { requireDsCrmWebEnv } from '@config/env.js';
import { ActiveOrdersPage } from '@tests/web/ds/crm/pages/ActiveOrdersPage.js';

test.describe(
    'DS CRM Order Clone Web UI (Negative & Read-Only Guard) — https://redmine.eco-n-tech.co.uk/issues/23572',
    {
        tag: [
            '@ds_crm', // product
            '@prod', // env
            '@prod_safe', // safety
            '@regression', // level
            '@negative', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[CRM-CLONE-002] Unauthenticated /activeOrders redirects to /login hiding Клонувати; authenticated agent sees enabled Клонувати on active order with zero runtime errors', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            const env = requireDsCrmWebEnv();
            const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);

            // 1. Unauthenticated access must redirect to /login and never render clone button
            await activeOrdersPage.gotoActiveOrdersExpectUnauthenticatedRedirect();
            await expect(activeOrdersPage.cloneOrderButton).toBeHidden();

            // 2. Read-only verification on live active order (does NOT click clone on prod)
            activeOrdersPage.startRuntimeGuard();
            try {
                await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);
                const initialLoad = await activeOrdersPage.gotoActiveOrdersTabAndCapture();
                expect(initialLoad.items.length, 'Expected at least 1 active order on environment').toBeGreaterThan(0);
                await activeOrdersPage.assertCloneButtonVisible();
                activeOrdersPage.assertZeroRuntimeErrors();
            } finally {
                activeOrdersPage.stopRuntimeGuard();
            }
        });
    }
);
