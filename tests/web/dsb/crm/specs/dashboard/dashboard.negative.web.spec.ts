import { expect, test } from '@playwright/test';
import { requireDsbBillingWebEnv } from '@config/env.js';
import { DashboardPage } from '@tests/web/dsb/crm/pages/DashboardPage.js';

test.describe(
    'DSB Dashboard Part 3 Web UI (Negative & RBAC) — https://redmine.eco-n-tech.co.uk/issues/23505',
    {
        tag: [
            '@dsb_crm', // product / layer
            '@regression', // suite level
            '@negative', // test type
            '@security', // RBAC
            '@prod_safe', // env safety (read-only)
            '@profile', // feature
        ],
    },
    () => {
        test('[DSBCRM-DASH-006] Unauthenticated visitor is redirected to /login and cannot load tenant dashboard data', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, env.crmWebUrl);
            await dashboard.gotoDashboardExpectUnauthenticatedRedirect();
            expect(page.url()).toContain('/login');
        });
    }
);
