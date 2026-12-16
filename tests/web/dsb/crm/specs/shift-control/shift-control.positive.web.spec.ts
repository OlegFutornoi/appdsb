import { expect, test } from '@shared/fixtures/apiTest.js';
import { requireDsbBillingWebEnv } from '@config/env.js';
import { ShiftControlApi } from '@shared/api/dsb/shiftControlApi.js';
import { seedShiftControlOrder } from '@shared/helpers/shiftControlSetup.js';
import { ShiftControlPage } from '@tests/web/dsb/crm/pages/ShiftControlPage.js';

test.describe(
    'DSB Tenant Admin Shift Control Web UI (Positive) — https://redmine.eco-n-tech.co.uk/issues/23614',
    {
        tag: [
            '@dsb_crm', // product / layer
            '@mutating', // env safety
            '@smoke', // suite level
            '@regression', // suite level
            '@positive', // test type
            '@orders', // feature
        ],
    },
    () => {
        test('[DSBCRM-SHIFTCTRL-001] Sidebar Контроль змін navigates to /shifts with API-matching Активні/Архівні counts and zero create-shift controls', async ({
            page,
            cleanup,
        }) => {
            const env = requireDsbBillingWebEnv();
            const api = new ShiftControlApi();
            await Promise.all([
                seedShiftControlOrder({ testId: '23614-WEB-001-ACT', targetStatus: 'miss_work', cleanup }),
                seedShiftControlOrder({
                    testId: '23614-WEB-001-ARC',
                    targetStatus: 'miss_work',
                    archiveOrder: true,
                    useSecondContractor: true,
                    cleanup,
                }),
            ]);

            const [activeApi, archiveApi] = await Promise.all([
                api.listOrders({ limit: 1, tab: 'all_active' }),
                api.listOrders({ limit: 1, tab: 'archive' }),
            ]);

            const shiftPage = new ShiftControlPage(page, env.crmWebUrl);
            shiftPage.startRuntimeGuard();
            try {
                await shiftPage.loginAs(env.adminEmail, env.adminPassword);
                await shiftPage.gotoShiftControlViaSidebar();
                await shiftPage.assertNoCreateShiftControls();

                expect(await shiftPage.getTabBadgeCount('active')).toBe(activeApi.count);
                expect(await shiftPage.getTabBadgeCount('archive')).toBe(archiveApi.count);

                await shiftPage.switchTab('archive');
                await shiftPage.switchTab('active');
                shiftPage.assertZeroRuntimeErrors();
            } finally {
                shiftPage.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-SHIFTCTRL-002] Filters (Не відпрацьовані, Очікують підтвердження, Очистити всі) match API and expanded rows show correct button states & deadline', async ({
            page,
            cleanup,
        }) => {
            test.setTimeout(60_000);
            const env = requireDsbBillingWebEnv();
            const missSeed = await seedShiftControlOrder({
                testId: '23614-WEB-002-MISS',
                targetStatus: 'miss_work',
                cleanup,
            });
            const reportedSeed = await seedShiftControlOrder({
                testId: '23614-WEB-002-REP',
                targetStatus: 'reported',
                useSecondContractor: true,
                cleanup,
            });

            const shiftPage = new ShiftControlPage(page, env.crmWebUrl);
            shiftPage.startRuntimeGuard();
            try {
                await shiftPage.loginAs(env.adminEmail, env.adminPassword);
                await shiftPage.gotoShiftControlViaSidebar();

                const nwUrl = await shiftPage.applyFilter({ notWorked: true });
                expect(nwUrl).toContain('not_worked=true');
                await expect(shiftPage.orderRowByFormNumber(missSeed.formNumber)).toBeVisible({ timeout: 15_000 });
                await expect(shiftPage.orderRowByFormNumber(reportedSeed.formNumber)).toHaveCount(0);

                await shiftPage.expandOrderRow(missSeed.formNumber);
                await shiftPage.assertNotWorkedRowActionStates();

                await shiftPage.clearAllFilters();
                const pendUrl = await shiftPage.applyFilter({ pendingConfirmation: true });
                expect(pendUrl).toContain('confirmation=pending');
                await expect(shiftPage.orderRowByFormNumber(reportedSeed.formNumber)).toBeVisible({ timeout: 15_000 });
                await shiftPage.expandOrderRow(reportedSeed.formNumber);
                await shiftPage.assertPendingDeadlineVisible();

                shiftPage.assertZeroRuntimeErrors();
            } finally {
                shiftPage.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-SHIFTCTRL-003] Confirming not-worked shift via Підтвердження зміни modal updates UI and persists agreed + is_started/is_ended in backend', async ({
            page,
            cleanup,
        }) => {
            test.setTimeout(60_000);
            const env = requireDsbBillingWebEnv();
            const api = new ShiftControlApi();
            const missSeed = await seedShiftControlOrder({
                testId: '23614-WEB-003-CONF',
                targetStatus: 'miss_work',
                cleanup,
            });

            const shiftPage = new ShiftControlPage(page, env.crmWebUrl);
            shiftPage.startRuntimeGuard();
            try {
                await shiftPage.loginAs(env.adminEmail, env.adminPassword);
                await shiftPage.gotoShiftControlViaSidebar();
                await shiftPage.applyFilter({ notWorked: true });
                await shiftPage.expandOrderRow(missSeed.formNumber);
                await shiftPage.openConfirmModalForVisibleShift();

                await expect(shiftPage.confirmModal).toContainText('Запланований час');
                await expect(shiftPage.confirmModal).toContainText('Початок зміни');
                await expect(shiftPage.confirmModal).toContainText('Перерви');
                await expect(shiftPage.confirmModal).toContainText('Кінець зміни');

                await shiftPage.checkActualMatchesPlannedIfUnchecked();
                const { status } = await shiftPage.submitConfirmModalAndCaptureStatus();
                expect(status).toBe(200);
                await expect(shiftPage.confirmModal).toBeHidden({ timeout: 10_000 });

                const persisted = await api.getShiftDetail(missSeed.contractorShiftId);
                expect(persisted.status).toBe('agreed');
                expect(persisted.is_started).toBe(true);
                expect(persisted.is_ended).toBe(true);
                shiftPage.assertZeroRuntimeErrors();
            } finally {
                shiftPage.stopRuntimeGuard();
            }
        });
    }
);
