import { expect, test } from '@playwright/test';
import { requireDsHrWebEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { HrOrderSecurityPage } from '@tests/web/ds/hr/pages/HrOrderSecurityPage.js';

test.describe(
    'DS HR Order Creation Security Check Web UI (Positive) — https://redmine.eco-n-tech.co.uk/issues/23557 https://redmine.eco-n-tech.co.uk/issues/23556',
    {
        tag: [
            '@ds_hr', // product
            '@mutating', // safety
            '@smoke', // level
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[HR-SECCHECK-001] HR Create Order Step 2 prefills security checkbox, name, and contact from company bootstrap API and allows per-order overrides', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsHrWebEnv();
            const ordersApi = new OrdersApi(env.apiUrl);
            const securityApi = new CompanySecurityApi(env.apiUrl);
            const cleanup = new CleanupRegistry();

            const hrProfile = await ordersApi.getHrProfile();
            const companyId = hrProfile.company.id;
            const originalSnapshot = await securityApi.snapshotCompanySecurity(companyId);
            cleanup.register(`restore company ${companyId} security snapshot`, async () => {
                await securityApi.restoreCompanySecurity(companyId, originalSnapshot);
            });

            const uid = Date.now().toString(36).toUpperCase();
            const seededName = `AQA HR SB ${uid}`;
            const seededContact = `+38093222${uid.slice(-4).padStart(4, '0').replace(/\D/g, '5')}`;

            const hrPage = new HrOrderSecurityPage(page, env.businessWebUrl);
            hrPage.startRuntimeGuard();
            try {
                await securityApi.updateCompanySecurity(companyId, {
                    is_security_check_required: true,
                    security_name: seededName,
                    security_contact: seededContact,
                });

                await hrPage.loginWithPhoneOtp(env.hrPhone, env.hrOtp);
                const bootstrap = await hrPage.openCreateOrderStep2AndCaptureBootstrap();

                expect(bootstrap.is_security_check_required).toBe(true);
                expect(bootstrap.security_name).toBe(seededName);
                expect(bootstrap.security_contact).toBe(seededContact);

                await hrPage.assertPrefilledSecurityValues({
                    isRequired: true,
                    name: seededName,
                    contact: seededContact,
                });

                // Verify per-order override controls work cleanly in Step 2 UI
                await hrPage.overrideOrderSecurityFields({
                    isRequired: false,
                    name: `Order Override ${uid}`,
                    contact: '+380671234567',
                });

                hrPage.assertZeroRuntimeErrors();
            } finally {
                hrPage.stopRuntimeGuard();
                await cleanup.runAll();
            }
        });
    }
);
