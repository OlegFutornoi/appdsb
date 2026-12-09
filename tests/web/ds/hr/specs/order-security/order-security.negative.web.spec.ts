import { expect, test } from '@playwright/test';
import { requireDsHrWebEnv } from '@config/env.js';
import { HrOrderSecurityPage } from '@tests/web/ds/hr/pages/HrOrderSecurityPage.js';

test.describe(
    'DS HR Order Creation Security Check Web UI (Negative & Read-Only Guard) — https://redmine.eco-n-tech.co.uk/issues/23557 https://redmine.eco-n-tech.co.uk/issues/23556',
    {
        tag: [
            '@ds_hr', // product
            '@prod_safe', // safety
            '@regression', // level
            '@negative', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[HR-SECCHECK-002] Unauthenticated /workspace redirects to /login with zero bootstrap leak; authenticated HR Step 2 matches live company bootstrap values', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsHrWebEnv();
            const hrPage = new HrOrderSecurityPage(page, env.businessWebUrl);

            // 1. AuthN guard on /workspace
            await hrPage.gotoWorkspaceExpectUnauthenticatedRedirect();

            // 2. Read-only parity between live company bootstrap API and HR Create Order Step 2 form
            hrPage.startRuntimeGuard();
            try {
                await hrPage.loginWithPhoneOtp(env.hrPhone, env.hrOtp);
                const bootstrap = await hrPage.openCreateOrderStep2AndCaptureBootstrap();

                expect(typeof bootstrap.is_security_check_required).toBe('boolean');
                await hrPage.assertPrefilledSecurityValues({
                    isRequired: bootstrap.is_security_check_required,
                    name: bootstrap.security_name ?? '',
                    contact: bootstrap.security_contact ?? '',
                });

                hrPage.assertZeroRuntimeErrors();
            } finally {
                hrPage.stopRuntimeGuard();
            }
        });
    }
);
