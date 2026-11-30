import { expect, test } from '@playwright/test';
import { requireDsbBillingWebEnv } from '@config/env.js';
import { BillingApi } from '@shared/api/admin/billingApi.js';
import { formatPeriodMonthUk } from '@shared/helpers/billingAssertions.js';
import { BillingPage } from '@tests/web/crm/pages/BillingPage.js';

test.describe(
    'DSB Billing & Invoices Web UI (Positive) — https://redmine.eco-n-tech.co.uk/issues/23169',
    {
        tag: [
            '@dsb_crm', // product / layer
            '@smoke', // suite level (fast smoke)
            '@regression', // suite level (full regression)
            '@positive', // test type
            '@prod_safe', // env safety (read-only)
            '@profile', // feature
        ],
    },
    () => {
        test('[DSBCRM-BILLING-001] Tenant Admin /billing page displays current period, backend payment profile, and snapshot cards with VAT total & status', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const billingApi = new BillingApi({
                baseUrl: env.apiUrl,
                adminEmail: env.adminEmail,
                adminPassword: env.adminPassword,
            });
            const [dashboard, snapshot] = await Promise.all([
                billingApi.getDashboard(),
                billingApi.getLatestBillableSnapshot(),
            ]);

            const billingPage = new BillingPage(page, env.crmWebUrl);
            await billingPage.loginAs(env.adminEmail, env.adminPassword);
            await billingPage.gotoBilling();
            expect(page.url()).toContain('/billing');

            await billingPage.assertCurrentPeriod(dashboard);
            await billingPage.assertPaymentProfile(dashboard);
            await billingPage.assertSnapshotCard(snapshot);
        });

        test('[DSBCRM-BILLING-002] Date range inputs and search filter snapshot cards on /billing', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const billingApi = new BillingApi({
                baseUrl: env.apiUrl,
                adminEmail: env.adminEmail,
                adminPassword: env.adminPassword,
            });
            const snapshots = await billingApi.listSnapshots({ limit: 120, offset: 0 });
            expect(snapshots.results.length).toBeGreaterThan(0);
            const latest = snapshots.results[0];
            const { nominative } = formatPeriodMonthUk(latest.period);

            const billingPage = new BillingPage(page, env.crmWebUrl);
            await billingPage.loginAs(env.adminEmail, env.adminPassword);
            await billingPage.gotoBilling();

            await expect(billingPage.startDateInput).toBeVisible();
            await expect(billingPage.endDateInput).toBeVisible();
            await expect(page.getByText(nominative).first()).toBeVisible();

            await billingPage.searchSnapshots('ZZZZ_NO_MATCH_99999');
            await billingPage.assertSnapshotMonthHidden(latest.period);

            await billingPage.searchSnapshots('');
            await expect(page.getByText(nominative).first()).toBeVisible();
        });

        test('[DSBCRM-BILLING-003] Clicking Рахунок and Звіт downloads valid Invoice and Report PDFs', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const billingApi = new BillingApi({
                baseUrl: env.apiUrl,
                adminEmail: env.adminEmail,
                adminPassword: env.adminPassword,
            });
            const latest = await billingApi.getLatestBillableSnapshot();
            const { reportButtonMonth } = formatPeriodMonthUk(latest.period);

            const billingPage = new BillingPage(page, env.crmWebUrl);
            await billingPage.loginAs(env.adminEmail, env.adminPassword);
            await billingPage.gotoBilling();

            const invoiceBytes = await billingPage.downloadPdfFromButton(/Рахунок/, 'rakhunok-');
            const reportBytes = await billingPage.downloadPdfFromButton(
                new RegExp(`Звіт за ${reportButtonMonth}`),
                'zvit-'
            );
            expect(invoiceBytes).toBeGreaterThan(1024);
            expect(reportBytes).toBeGreaterThan(1024);
        });
    }
);
