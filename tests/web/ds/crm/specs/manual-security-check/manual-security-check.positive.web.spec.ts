import { expect, test } from '@playwright/test';
import { requireDsCrmWebEnv } from '@config/env.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { seedManualSecurityCheckScenario } from '@shared/helpers/manualSecurityCheckSetup.js';
import { acquireSlotLease, defaultLeaseOwner } from '@shared/helpers/slotLease.js';
import { OrderSecurityModerationPage } from '@tests/web/ds/crm/pages/OrderSecurityModerationPage.js';

test.describe
    .serial('DS CRM Manual Security Check Web UI (Positive) — https://redmine.eco-n-tech.co.uk/issues/23593', () => {
    test.describe(
        'Smoke manual SB confirm and reject in CRM UI',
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
            test('[CRM-MANUALSEC-001] Hybrid API+UI: /activeOrders blocks assign with На перевірці СБ, manual Підтвердити unlocks main Підтвердити, and assign persists assigned in backend', async ({
                page,
            }) => {
                test.setTimeout(120_000);
                const env = requireDsCrmWebEnv();
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[CRM-MANUALSEC-001]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const shiftsApi = new ShiftsApi(env.apiUrl);
                    const moderationPage = new OrderSecurityModerationPage(page, env.crmWebUrl);
                    moderationPage.startRuntimeGuard();
                    try {
                        const seeded = await seedManualSecurityCheckScenario({
                            testId: 'CRM-001',
                            cleanup,
                            shiftCount: 1,
                        });
                        const shiftId = seeded.sbContractorShiftIds[0];

                        await moderationPage.loginAs(env.agentEmail, env.agentPassword);
                        await moderationPage.openApplyRequestsAndVerifySecurityCheckGate(
                            seeded.contractorPhone,
                            seeded.sbOrderTitle
                        );

                        await moderationPage.confirmSecurityCheckInUiAndVerifyUnlock(seeded.contractorPhone, shiftId);
                        const afterConfirm = await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shiftId);
                        expect(afterConfirm.status).toBe('applied');

                        await moderationPage.assignUnlockedShiftInUi(seeded.contractorPhone, seeded.contractorId);
                        const afterAssign = await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shiftId);
                        expect(afterAssign.status).toBe('assigned');

                        moderationPage.assertZeroRuntimeErrors();
                    } finally {
                        moderationPage.stopRuntimeGuard();
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });

            test('[CRM-MANUALSEC-002] Hybrid API+UI: /activeOrders manual Відхилити inside На перевірці СБ fires POST reject-security-check (200) and persists refused in backend', async ({
                page,
            }) => {
                test.setTimeout(120_000);
                const env = requireDsCrmWebEnv();
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[CRM-MANUALSEC-002]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const shiftsApi = new ShiftsApi(env.apiUrl);
                    const moderationPage = new OrderSecurityModerationPage(page, env.crmWebUrl);
                    moderationPage.startRuntimeGuard();
                    try {
                        const seeded = await seedManualSecurityCheckScenario({
                            testId: 'CRM-002',
                            cleanup,
                            shiftCount: 1,
                        });
                        const shiftId = seeded.sbContractorShiftIds[0];

                        await moderationPage.loginAs(env.agentEmail, env.agentPassword);
                        await moderationPage.openApplyRequestsAndVerifySecurityCheckGate(
                            seeded.contractorPhone,
                            seeded.sbOrderTitle
                        );

                        await moderationPage.rejectSecurityCheckInUi(seeded.contractorPhone, shiftId);

                        const afterReject = await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shiftId);
                        expect(afterReject.status).toBe('refused');

                        moderationPage.assertZeroRuntimeErrors();
                    } finally {
                        moderationPage.stopRuntimeGuard();
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });
        }
    );

    test.describe(
        'Regression non-SB decoy precision in CRM UI',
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
            test('[CRM-MANUALSEC-003] Hybrid API+UI: non-SB decoy order (is_security_check_required=false) renders no На перевірці СБ block and keeps main Підтвердити enabled', async ({
                page,
            }) => {
                test.setTimeout(120_000);
                const env = requireDsCrmWebEnv();
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[CRM-MANUALSEC-003]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const moderationPage = new OrderSecurityModerationPage(page, env.crmWebUrl);
                    moderationPage.startRuntimeGuard();
                    try {
                        const seeded = await seedManualSecurityCheckScenario({
                            testId: 'CRM-003',
                            cleanup,
                            shiftCount: 1,
                            includeDecoyOrder: true,
                        });

                        await moderationPage.loginAs(env.agentEmail, env.agentPassword);
                        expect(seeded.decoyOrderTitle).toBeTruthy();
                        await moderationPage.assertDecoyCardWithoutSecurityGate(
                            seeded.contractorPhone,
                            seeded.decoyOrderTitle!
                        );

                        moderationPage.assertZeroRuntimeErrors();
                    } finally {
                        moderationPage.stopRuntimeGuard();
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });
        }
    );
});
