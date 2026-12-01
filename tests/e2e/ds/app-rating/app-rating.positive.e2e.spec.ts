import allure from '@wdio/allure-reporter';
import { driver, expect } from '@wdio/globals';
import {
    captureIosFirebaseSyslog,
    checkForRatingPromptAfterConfirm,
    createFreshContractorViaApi,
    executeShiftCycleInUi,
    executeShiftCycleViaApi,
    loginContractorInUi,
    persistAndAttachRatingTelemetry,
} from '@shared/helpers/appRatingFlow.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

describe('E2E App Rating Popup (Positive — Like -> App Store) @e2e @ds @regression @positive @mutating @orders', () => {
    let cleanup: CleanupRegistry;

    beforeEach(() => {
        cleanup = new CleanupRegistry();
    });

    afterEach(async () => {
        await cleanup.runAll();
    });

    it('[E2E-RATE-001] should show "Як вам застосунок?" popup after 3rd confirmed shift and route "Подобається" to App Store In-App Review', async () => {
        await allure.addFeature('App Rating Popup E2E');
        await allure.addSeverity('critical');

        // 0. Fast API setup: register fresh Contractor 2 + complete & confirm Shifts #1 and #2
        const ctx = await createFreshContractorViaApi('E2E-RATE-001', 2, cleanup);
        await executeShiftCycleViaApi(ctx, 1);
        await executeShiftCycleViaApi(ctx, 2);

        // 1. Log in on real iPhone and verify popup is NOT shown yet at 2 confirmed shifts
        await loginContractorInUi(ctx);
        expect(await ctx.ratingSheet.isRatingPromptVisible(3000)).toBe(false);

        // 2. Shift #3 in DS iOS UI -> HR confirms -> popup MUST appear
        await executeShiftCycleInUi(ctx, 3);
        const shownAfterShift3 = await checkForRatingPromptAfterConfirm(ctx);
        const triggerPng = await driver.takeScreenshot();
        await allure.addAttachment('01-shift-3-rating-prompt.png', Buffer.from(triggerPng, 'base64'), 'image/png');
        const syslog = await captureIosFirebaseSyslog('E2E-RATE-001');
        if (!shownAfterShift3) {
            await persistAndAttachRatingTelemetry(ctx, syslog);
        }
        expect(shownAfterShift3).toBe(true);

        // 3. Positive branch: "Подобається" -> "Оцініть нас у App Store" -> "Оцінити застосунок" -> In-App Review
        await ctx.ratingSheet.tapLike();
        await ctx.ratingSheet.waitForAppStoreSheet();
        const storeSheetPng = await driver.takeScreenshot();
        await allure.addAttachment('02-app-store-sheet.png', Buffer.from(storeSheetPng, 'base64'), 'image/png');

        await ctx.ratingSheet.tapRateInAppStore();
        const nativeAlertShown = await ctx.ratingSheet.isNativeStoreReviewAlertVisible(6000);
        const afterStoreTapPng = await driver.takeScreenshot();
        await allure.addAttachment(
            '03-after-rate-in-store-tap.png',
            Buffer.from(afterStoreTapPng, 'base64'),
            'image/png'
        );

        if (nativeAlertShown) {
            await ctx.ratingSheet.dismissNativeStoreReviewIfVisible();
        } else {
            ctx.telemetry.recordAnomaly(
                'info',
                'TESTFLIGHT_NATIVE_REVIEW_SUPPRESSED',
                'App routed to "Оцініть нас у App Store" and tapped "Оцінити застосунок", but iOS TestFlight suppressed SKStoreReviewController alert'
            );
        }

        await persistAndAttachRatingTelemetry(ctx, syslog);
    });
});
