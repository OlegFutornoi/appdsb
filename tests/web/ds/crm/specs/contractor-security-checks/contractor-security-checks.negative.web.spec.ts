import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorSecurityChecksApi } from '@shared/api/ds/contractorSecurityChecksApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { seedContractorSecurityChecksContext } from '@shared/helpers/contractorSecurityChecksSetup.js';
import { acquireSlotLease, defaultLeaseOwner } from '@shared/helpers/slotLease.js';
import { ContractorSecurityChecksPage } from '@tests/web/ds/crm/pages/ContractorSecurityChecksPage.js';

test.describe
    .serial('DS CRM Contractor Security Checks Web (Negative) — https://redmine.eco-n-tech.co.uk/issues/23694', () => {
    test.describe(
        'Guards: cancel failed dialog, no delete button, required company validation',
        {
            tag: [
                '@ds_crm', // product
                '@mutating', // safety
                '@regression', // level
                '@negative', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[CRM-CSB-004] Cancel Failed confirmation sends no PATCH; edit modal has no delete button; add modal requires company', async ({
                page,
            }) => {
                test.setTimeout(120_000);
                const env = getEnv();
                const crmUrl = requireDefined(env.CRM_WEB_URL, `Missing CRM_WEB_URL for TEST_ENV=${env.TEST_ENV}`);
                const email = requireDefined(env.CRM_AGENT_EMAIL, 'Missing CRM_AGENT_EMAIL');
                const password = requireDefined(env.CRM_AGENT_PASSWORD, 'Missing CRM_AGENT_PASSWORD');

                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[CRM-CSB-004]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    const ui = new ContractorSecurityChecksPage(page, crmUrl);
                    ui.startRuntimeGuard();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: 'CRM004',
                            cleanup,
                        });

                        await csbApi.create(ctx.contractorId, {
                            client: ctx.companyId,
                            status: 'pending',
                            comment: 'AQA guarded check',
                        });

                        await ui.loginAs(email, password);
                        await ui.openContractorSecurityChecksTab(ctx.contractorId);

                        // 1. Add modal requires company selection
                        await ui.openAddModal();
                        await ui.submitAddButton.click();
                        await ui.assertCompanyValidationErrorVisible();
                        await ui.closeModalWithCancel();

                        // 2. Edit modal has no delete button; cancelling Failed confirmation sends no PATCH
                        const patchTracker = ui.trackSecurityCheckPatchRequests();
                        try {
                            await ui.openEditModalForCompany(ctx.companyName);
                            await ui.assertNoDeleteButtonInEditModal();
                            await ui.selectStatus('Не пройдено');
                            await ui.clickSaveExpectConfirmDialog();
                            await ui.cancelConfirmDialog();
                            expect(patchTracker.urls, 'Cancelling confirmation must not send PATCH').toHaveLength(0);
                        } finally {
                            patchTracker.stop();
                        }

                        const checksAfter = await csbApi.list(ctx.contractorId);
                        expect(checksAfter).toHaveLength(1);
                        expect(checksAfter[0].status).toBe('pending');
                        expect(checksAfter[0].comment).toBe('AQA guarded check');

                        ui.assertZeroRuntimeErrors();
                    } finally {
                        ui.stopRuntimeGuard();
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });
        }
    );
});
