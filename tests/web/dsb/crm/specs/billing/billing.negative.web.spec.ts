import { expect, test } from '@playwright/test';
import { requireDsbBillingWebEnv } from '@config/env.js';
import { BillingPage } from '@tests/web/dsb/crm/pages/BillingPage.js';

test.describe(
    'DSB Billing & Invoices Web UI (Negative & RBAC) — https://redmine.eco-n-tech.co.uk/issues/23169',
    {
        tag: [
            '@dsb_crm', // product / layer
            '@regression', // suite level
            '@negative', // test type
            '@security', // RBAC access control
            '@prod_safe', // env safety (read-only)
            '@auth', // feature
        ],
    },
    () => {
        test('[DSBCRM-BILLING-004] Non-admin CRM Agent cannot view /billing dashboard or billing API data', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const billingPage = new BillingPage(page, env.crmWebUrl);

            await billingPage.loginAs(env.agentEmail, env.agentPassword);
            await billingPage.gotoBillingExpectDenied();
            await expect(billingPage.pageTitle).toBeHidden();
        });
    }
);
