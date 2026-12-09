import { expect, test } from '@playwright/test';
import { requireDsCrmWebEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import { CompanySecurityPage } from '@tests/web/ds/crm/pages/CompanySecurityPage.js';

test.describe(
    'DS CRM Company Security Check Web UI (Negative & Read-Only Guard) — https://redmine.eco-n-tech.co.uk/issues/23557 https://redmine.eco-n-tech.co.uk/issues/23556',
    {
        tag: [
            '@ds_crm', // product
            '@prod_safe', // safety
            '@regression', // level
            '@negative', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[CRM-SECCHECK-002] Unauthenticated /companies/{id} redirects to /login; clicking Скасувати discards draft edits with zero PATCH requests', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            const env = requireDsCrmWebEnv();
            const ordersApi = new OrdersApi(env.apiUrl);
            const securityApi = new CompanySecurityApi(env.apiUrl);
            const hrProfile = await ordersApi.getHrProfile();
            const companyId = hrProfile.company.id;
            const baselineSnapshot = await securityApi.snapshotCompanySecurity(companyId);

            const companyPage = new CompanySecurityPage(page, env.crmWebUrl);

            // 1. Unauthenticated access must redirect to /login and hide Security block
            await companyPage.gotoCompanyDetailExpectUnauthenticatedRedirect(companyId);

            // 2. Authenticated cancel guard: draft edits + Скасувати must fire 0 PATCH requests and keep DB unchanged
            companyPage.startRuntimeGuard();
            try {
                await companyPage.loginAs(env.agentEmail, env.agentPassword);
                await companyPage.gotoCompanyDetail(companyId);

                await companyPage.editDraftAndCancelVerifyZeroRequests(companyId, {
                    name: 'DRAFT_MUST_NOT_SAVE',
                    contact: '+380990000000',
                    toggleCheckbox: true,
                });

                await companyPage.assertSecurityFieldsInEditor({
                    isRequired: baselineSnapshot.is_security_check_required,
                    name: baselineSnapshot.security_name,
                    contact: baselineSnapshot.security_contact,
                });

                const afterCancelSnapshot = await securityApi.snapshotCompanySecurity(companyId);
                expect(afterCancelSnapshot).toEqual(baselineSnapshot);

                companyPage.assertZeroRuntimeErrors();
            } finally {
                companyPage.stopRuntimeGuard();
            }
        });
    }
);
