import { expect, test } from '@playwright/test';
import { requireDsbBillingWebEnv } from '@config/env.js';
import { DashboardPage } from '@tests/web/dsb/crm/pages/DashboardPage.js';

test.describe(
    'DSB Dashboard Funnel with_worked Web UI (Negative Auth Guard) — https://redmine.eco-n-tech.co.uk/issues/23570',
    {
        tag: [
            '@dsb_crm', // product / layer
            '@prod_safe', // env safety (read-only)
            '@regression', // suite level
            '@negative', // test type
            '@security', // unauthenticated access guard
            '@orders', // feature
        ],
    },
    () => {
        test('[DSBCRM-DASH-014] Unauthenticated visitor is redirected to /login with zero leaked dashboard funnel data', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, env.crmWebUrl);

            await dashboard.gotoDashboardExpectUnauthenticatedRedirect();
            expect(page.url()).toContain('/login');
            await expect(dashboard.funnelHeading).toBeHidden({ timeout: 5_000 });
            await expect(dashboard.pageTitle).toBeHidden({ timeout: 5_000 });
        });
    }
);
