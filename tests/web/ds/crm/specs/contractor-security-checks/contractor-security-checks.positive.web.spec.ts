import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorSecurityChecksApi } from '@shared/api/ds/contractorSecurityChecksApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { seedContractorSecurityChecksContext } from '@shared/helpers/contractorSecurityChecksSetup.js';
import { acquireSlotLease, defaultLeaseOwner } from '@shared/helpers/slotLease.js';
import { ContractorSecurityChecksPage } from '@tests/web/ds/crm/pages/ContractorSecurityChecksPage.js';

test.describe
    .serial('DS CRM Contractor Security Checks Web (Positive) — https://redmine.eco-n-tech.co.uk/issues/23694', () => {
    test.describe(
        'Smoke add and edit-to-failed flows',
        {
            tag: [
                '@ds_crm', // product
                '@mutating', // safety
                '@smoke', // level
                '@positive', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[CRM-CSB-001] Add Passed security check via UI modal -> POST 2xx, card visible, persisted in API', async ({
                page,
            }) => {
                test.setTimeout(120_000);
                const env = getEnv();
                const crmUrl = requireDefined(env.CRM_WEB_URL, `Missing CRM_WEB_URL for TEST_ENV=${env.TEST_ENV}`);
                const email = requireDefined(env.CRM_AGENT_EMAIL, 'Missing CRM_AGENT_EMAIL');
                const password = requireDefined(env.CRM_AGENT_PASSWORD, 'Missing CRM_AGENT_PASSWORD');

                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[CRM-CSB-001]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    const ui = new ContractorSecurityChecksPage(page, crmUrl);
                    ui.startRuntimeGuard();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: 'CRM001',
                            cleanup,
                        });

                        await ui.loginAs(email, password);
                        await ui.openContractorSecurityChecksTab(ctx.contractorId);
                        await ui.openAddModal();

                        const note = 'AQA UI passed check';
                        await ui.selectStatus('Пройдено');
                        await ui.selectCompany(ctx.companyName);
                        await ui.fillComment(note);
                        await ui.submitAddExpectSuccess(ctx.contractorId);

                        await ui.assertCardVisible({
                            companyName: ctx.companyName,
                            badgeText: 'Пройдено',
                            comment: note,
                        });

                        const checks = await csbApi.list(ctx.contractorId);
                        expect(checks).toHaveLength(1);
                        expect(checks[0].company.id).toBe(ctx.companyId);
                        expect(checks[0].status).toBe('passed');
                        expect(checks[0].is_valid).toBe(true);
                        expect(checks[0].comment).toBe(note);

                        ui.assertZeroRuntimeErrors();
                    } finally {
                        ui.stopRuntimeGuard();
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });

            test('[CRM-CSB-002] Click card -> edit to Failed with confirmation dialog -> PATCH 200, comment preserved, SB shift refused', async ({
                page,
            }) => {
                test.setTimeout(150_000);
                const env = getEnv();
                const crmUrl = requireDefined(env.CRM_WEB_URL, `Missing CRM_WEB_URL for TEST_ENV=${env.TEST_ENV}`);
                const email = requireDefined(env.CRM_AGENT_EMAIL, 'Missing CRM_AGENT_EMAIL');
                const password = requireDefined(env.CRM_AGENT_PASSWORD, 'Missing CRM_AGENT_PASSWORD');

                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[CRM-CSB-002]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    const shiftsApi = new ShiftsApi();
                    const ui = new ContractorSecurityChecksPage(page, crmUrl);
                    ui.startRuntimeGuard();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: 'CRM002',
                            cleanup,
                            seedSbOrder: true,
                            applyToSbOrder: true,
                        });

                        const note = 'AQA initial note before fail';
                        const beforeChecks = await csbApi.list(ctx.contractorId);
                        expect(beforeChecks).toHaveLength(1);
                        await csbApi.patch(ctx.contractorId, beforeChecks[0].id, { comment: note });

                        await ui.loginAs(email, password);
                        await ui.openContractorSecurityChecksTab(ctx.contractorId);
                        await ui.openEditModalForCompany(ctx.companyName);

                        await expect(ui.commentInput).toHaveValue(note);
                        await ui.selectStatus('Не пройдено');
                        await ui.clickSaveExpectConfirmDialog();
                        await ui.confirmFailedStatusDialog(ctx.contractorId);

                        await ui.assertCardVisible({
                            companyName: ctx.companyName,
                            badgeText: 'Не пройдено',
                            comment: note,
                        });

                        const afterChecks = await csbApi.list(ctx.contractorId);
                        expect(afterChecks[0].status).toBe('failed');
                        expect(afterChecks[0].comment).toBe(note);

                        const shiftDetail = await shiftsApi.getContractorShiftDetail(
                            ctx.contractorToken,
                            ctx.sbContractorShiftId!
                        );
                        expect(shiftDetail.status, 'SB shift must become refused after failed check').toBe('refused');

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

    test.describe(
        'Regression pending and expired badge rendering with renewal',
        {
            tag: [
                '@ds_crm', // product
                '@mutating', // safety
                '@regression', // level
                '@positive', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[CRM-CSB-003] Displays На перевірці and Прострочено badges and renews check to Пройдено via API', async ({
                page,
            }) => {
                test.setTimeout(120_000);
                const env = getEnv();
                const crmUrl = requireDefined(env.CRM_WEB_URL, `Missing CRM_WEB_URL for TEST_ENV=${env.TEST_ENV}`);
                const email = requireDefined(env.CRM_AGENT_EMAIL, 'Missing CRM_AGENT_EMAIL');
                const password = requireDefined(env.CRM_AGENT_PASSWORD, 'Missing CRM_AGENT_PASSWORD');

                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[CRM-CSB-003]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    const ui = new ContractorSecurityChecksPage(page, crmUrl);
                    ui.startRuntimeGuard();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: 'CRM003',
                            cleanup,
                        });

                        const seeded = await csbApi.create(ctx.contractorId, {
                            client: ctx.companyId,
                            status: 'pending',
                            comment: 'AQA pending badge check',
                        });

                        await ui.loginAs(email, password);
                        await ui.openContractorSecurityChecksTab(ctx.contractorId);
                        await ui.assertCardVisible({
                            companyName: ctx.companyName,
                            badgeText: 'На перевірці',
                            comment: 'AQA pending badge check',
                        });

                        // AQATEST on staging has valid_until=null, so mock GET once to verify Прострочено badge UI,
                        // then unroute before real PATCH renewal.
                        const routePattern = `**/v1/users/crm/contractors/${ctx.contractorId}/security-checks/`;
                        await page.route(routePattern, async (route) => {
                            if (route.request().method() === 'GET') {
                                await route.fulfill({
                                    status: 200,
                                    contentType: 'application/json',
                                    body: JSON.stringify([
                                        {
                                            ...seeded,
                                            status: 'passed',
                                            check_date: '2024-01-15',
                                            valid_until: '2025-01-15T00:00:00Z',
                                            is_valid: false,
                                            comment: 'AQA expired badge check',
                                        },
                                    ]),
                                });
                                return;
                            }
                            await route.continue();
                        });

                        await ui.openContractorSecurityChecksTab(ctx.contractorId);
                        await ui.assertCardVisible({
                            companyName: ctx.companyName,
                            badgeText: 'Прострочено',
                            comment: 'AQA expired badge check',
                        });
                        await page.unroute(routePattern);

                        await ui.openEditModalForCompany(ctx.companyName);
                        await ui.selectStatus('Пройдено');
                        await ui.fillComment('AQA renewed from expired UI');
                        await ui.submitSaveExpectDirectPatch(ctx.contractorId);

                        const afterChecks = await csbApi.list(ctx.contractorId);
                        expect(afterChecks[0].status).toBe('passed');
                        expect(afterChecks[0].is_valid).toBe(true);
                        expect(afterChecks[0].comment).toBe('AQA renewed from expired UI');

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
