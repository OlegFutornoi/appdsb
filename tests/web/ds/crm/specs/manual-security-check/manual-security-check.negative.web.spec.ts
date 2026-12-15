import { expect, test } from '@playwright/test';
import { requireDsCrmWebEnv } from '@config/env.js';
import { OrderSecurityModerationPage } from '@tests/web/ds/crm/pages/OrderSecurityModerationPage.js';

test.describe(
    'DS CRM Manual Security Check Web UI (Negative & Auth Guard) — https://redmine.eco-n-tech.co.uk/issues/23593',
    {
        tag: [
            '@ds_crm', // product
            '@prod_safe', // safety
            '@regression', // level
            '@negative', // type
            '@security', // feature
            '@orders', // feature
        ],
    },
    () => {
        test('[CRM-MANUALSEC-004] Unauthenticated navigation to /activeOrders redirects strictly to /login with zero protected apply-requests leaked', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            const env = requireDsCrmWebEnv();
            const moderationPage = new OrderSecurityModerationPage(page, env.crmWebUrl);
            await moderationPage.gotoActiveOrdersExpectUnauthenticatedRedirect();
            expect(page.url()).toContain('/login');
        });
    }
);
