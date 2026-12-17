import { expect, test } from '@shared/fixtures/apiTest.js';
import { requireDsbBillingWebEnv } from '@config/env.js';
import { ShiftControlApi } from '@shared/api/dsb/shiftControlApi.js';
import { seedShiftControlOrder } from '@shared/helpers/shiftControlSetup.js';
import { ShiftControlPage } from '@tests/web/dsb/crm/pages/ShiftControlPage.js';

test.describe(
    'DSB Tenant Admin Shift Control Web UI (Negative Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23614',
    {
        tag: [
            '@dsb_crm', // product / layer
            '@prod_safe', // env safety (read-only)
            '@smoke', // suite level
            '@regression', // suite level
            '@negative', // test type
            '@security', // test type
            '@auth', // feature
            '@orders', // feature
        ],
    },
    () => {
        test('[DSBCRM-SHIFTCTRL-004] Unauthenticated navigation to /shifts redirects to /login with zero orders data leak', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const shiftPage = new ShiftControlPage(page, env.crmWebUrl);
            await shiftPage.gotoShiftControlExpectUnauthenticatedRedirect();
            expect(page.url()).toContain('/login');
        });
    }
);

test.describe(
    'DSB Tenant Admin Shift Control Web UI (Negative Mutating) — https://redmine.eco-n-tech.co.uk/issues/23614',
    {
        tag: [
            '@dsb_crm', // product / layer
            '@mutating', // env safety
            '@regression', // suite level
            '@negative', // test type
            '@boundary', // test type
            '@orders', // feature
        ],
    },
    () => {
        test('[DSBCRM-SHIFTCTRL-005] Modal validation blocks invalid actual time (break exceeding duration) and preserves miss_work state', async ({
            page,
            cleanup,
        }) => {
            test.setTimeout(60_000);
            const env = requireDsbBillingWebEnv();
            const api = new ShiftControlApi();
            const missSeed = await seedShiftControlOrder({
                testId: '23614-WEB-005-VAL',
                targetStatus: 'miss_work',
                cleanup,
            });

            const shiftPage = new ShiftControlPage(page, env.crmWebUrl);
            await shiftPage.loginAs(env.adminEmail, env.adminPassword);
            await shiftPage.gotoShiftControlViaSidebar();
            await shiftPage.applyFilter({ notWorked: true });
            await shiftPage.expandOrderRow(missSeed.formNumber);
            await shiftPage.openConfirmModalForVisibleShift();

            await shiftPage.enterExcessiveBreakAndVerifyBlocked();

            const after = await api.getShiftDetail(missSeed.contractorShiftId);
            expect(after.status).toBe('miss_work');
        });
    }
);
