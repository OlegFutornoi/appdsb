import { expect, test } from '@playwright/test';
import { requireDsbBillingWebEnv } from '@config/env.js';
import { DashboardPage } from '@tests/web/dsb/crm/pages/DashboardPage.js';
import { PromoCampaignsPage } from '@tests/web/dsb/crm/pages/PromoCampaignsPage.js';
import { day } from '@tests/web/dsb/crm/specs/promo-campaigns/support/promo-campaigns.positive.web.support.js';

test.describe(
    'DSB CRM promotion — https://redmine.eco-n-tech.co.uk/issues/23679',
    {
        tag: [
            '@dsb_crm', // product
            '@prod', // environment
            '@prod_safe', // safety
            '@smoke', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[DSBCRM-PROMO-001] Admin previews cashback for AQTEST through all four steps without publishing', async ({
            page,
        }) => {
            test.setTimeout(60000);
            const env = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, env.crmWebUrl);
            const promos = new PromoCampaignsPage(page);
            const writes: string[] = [];
            page.on('request', (req) => {
                if (
                    req.url().includes('/v1/tenants/promo-campaigns/') &&
                    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method())
                )
                    writes.push(req.method());
            });
            const today = Date.now();
            const format = new Intl.DateTimeFormat('uk-UA', {
                timeZone: 'Europe/Kyiv',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            });
            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(env.adminEmail, env.adminPassword);
                await dashboard.gotoDashboard();
                await promos.openCampaigns();
                await promos.previewCampaign('AQTEST smoke', 'AQTEST +10%', 'AQTEST', [
                    day(format, today, 20),
                    day(format, today, 21),
                ]);
                expect(writes).toEqual([]);
                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });
    }
);
