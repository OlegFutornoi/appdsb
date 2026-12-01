import allure from '@wdio/allure-reporter';
import { driver, expect } from '@wdio/globals';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import {
    createFreshContractorViaApi,
    drainIosSyslog,
    executeShiftCycleInUi,
    executeShiftCycleViaApi,
    loginContractorInUi,
    persistAndAttachRatingTelemetry,
} from '@shared/helpers/appRatingFlow.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    collectMilestonePushEvidence,
    snapshotExistingIosPushes,
    verifyControlPushAfterModeration,
    verifyDevicePushTokenRegistered,
} from '@shared/helpers/milestonePushDiagnostics.js';

const SHIFT_HR_RATINGS: ReadonlyArray<{ rating: number; comment: string }> = [
    { rating: 5, comment: 'Відмінна робота на зміні #1, все чітко і вчасно.' },
    { rating: 4, comment: 'Гарна робота на зміні #2, відповідальний виконавець.' },
    { rating: 5, comment: 'Чудова робота на зміні #3, рекомендуємо!' },
    { rating: 5, comment: 'Бездоганне виконання зміни #4, дякуємо!' },
    { rating: 5, comment: '5-та зміна виконана бездоганно! Надійний виконавець.' },
];

describe('E2E Milestone Push — 5th Finished Shift (FIFTH_FINISHED_SHIFT) @e2e @ds @regression @positive @mutating @orders', () => {
    let cleanup: CleanupRegistry;

    beforeEach(() => {
        cleanup = new CleanupRegistry();
    });

    afterEach(async () => {
        await cleanup.runAll();
    });

    it('[E2E-PUSH-001] should complete 4 API shifts + 5th UI shift with HR ratings (4-5) before confirm and verify FIFTH_FINISHED_SHIFT push delivery', async () => {
        await allure.addFeature('Milestone Push Notifications E2E');
        await allure.addSeverity('critical');

        // 0. Fast API setup: register fresh Contractor 2 (0 completed shifts)
        const ctx = await createFreshContractorViaApi('E2E-PUSH-001', 2, cleanup);
        const notificationsApi = new NotificationsApi();

        // 1. Shifts #1-#4 purely via API: HR rates (5, 4, 5, 5) BEFORE confirming agreed
        for (let shiftNum = 1; shiftNum <= 4; shiftNum++) {
            await executeShiftCycleViaApi(ctx, shiftNum, {
                rateBeforeConfirm: SHIFT_HR_RATINGS[shiftNum - 1],
            });
        }

        const profileAfter4 = await ctx.authApi.getContractorProfile(ctx.contractorToken);
        expect(Number(profileAfter4.completed_shifts_count ?? 0)).toBe(4);
        ctx.telemetry.setEntity('profileAfter4Shifts', {
            completed_shifts_count: profileAfter4.completed_shifts_count,
            rating: profileAfter4.rating ?? null,
        });

        // 2. Log in on real iPhone & verify backend registered iOS push token
        await loginContractorInUi(ctx);
        const deviceToken = await verifyDevicePushTokenRegistered(notificationsApi, ctx.contractorToken, ctx.telemetry);

        // Snapshot existing Notification Center items + drain syslog BEFORE Shift #5 moderation
        // so we can verify the control push ("we found a new job for you") after CRM approves Shift #5
        const preModerationSnapshot = await snapshotExistingIosPushes(ctx.bundleId);
        await drainIosSyslog();

        // 3. Shift #5: API create/approve -> canary check "new job" push -> apply/assign -> iOS UI Start -> Work -> Stop -> Report
        //    -> snapshot existing pushes -> HR rates (5) -> HR confirms (agreed)
        let preConfirmPushSnapshot = new Set<string>();
        await executeShiftCycleInUi(ctx, 5, {
            rateBeforeConfirm: SHIFT_HR_RATINGS[4],
            afterModerationHook: async ({ id, name }) => {
                await verifyControlPushAfterModeration({
                    orderId: id,
                    orderName: name,
                    bundleId: ctx.bundleId,
                    preModerationSnapshot,
                    telemetry: ctx.telemetry,
                    pollTimeoutMs: 15_000,
                });
            },
            beforeConfirmHook: async () => {
                preConfirmPushSnapshot = await snapshotExistingIosPushes(ctx.bundleId);
            },
        });

        // 4. Verify backend profile updated to 5 completed shifts + good rating
        const profileAfter5 = await ctx.authApi.getContractorProfile(ctx.contractorToken);
        expect(Number(profileAfter5.completed_shifts_count ?? 0)).toBe(5);
        ctx.telemetry.setEntity('profileAfter5Shifts', {
            completed_shifts_count: profileAfter5.completed_shifts_count,
            rating: profileAfter5.rating ?? null,
        });

        // 5. Navigate to "Завдання" (shift list) and open confirmed Shift #5 ("Зміну підтверджено")
        await allure.step('Open "Завдання" shift list and open confirmed Shift #5 ("Зміну підтверджено")', async () => {
            await ctx.activeShiftScreen.tapCloseSummary();
            await ctx.homeScreen.openTasksTab();
            await ctx.myShiftsScreen.waitForLoaded(10_000);
            if (ctx.lastUiShiftOrderName) {
                await ctx.myShiftsScreen.openShiftCard(ctx.lastUiShiftOrderName);
            }
            const confirmedPng = await driver.takeScreenshot();
            await allure.addAttachment(
                '03-shift-5-confirmed-screen.png',
                Buffer.from(confirmedPng, 'base64'),
                'image/png'
            );
        });

        // 6. 5-layer forensic push verification (device UID + FG + Notification Center + WS + iOS syslog)
        const evidence = await collectMilestonePushEvidence({
            testId: 'E2E-PUSH-001',
            bundleId: ctx.bundleId,
            deviceToken,
            preConfirmPushSnapshot,
            notificationsApi,
            contractorToken: ctx.contractorToken,
            telemetry: ctx.telemetry,
            pollTimeoutMs: 20_000,
        });

        await persistAndAttachRatingTelemetry(ctx);

        // Hard assertion: FIFTH_FINISHED_SHIFT push must arrive on real iPhone
        if (!evidence.matchedMilestonePush) {
            throw new Error(
                `FIFTH_FINISHED_SHIFT push was NOT received on iOS (verdict=${evidence.verdict}, deviceTokenRegistered=${evidence.deviceToken.registered}, newIosPushes=${evidence.allNewIosPushes.length}, syslogMilestoneLines=${evidence.syslog.milestoneMatchedLines.length}). See logs/e2e-push-001-push-evidence.json & logs/e2e-push-001-ios-push-syslog.txt`
            );
        }
        expect(evidence.matchedMilestonePush).not.toBeNull();
    });
});
