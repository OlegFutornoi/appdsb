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

describe('E2E App Rating Popup (Negative — Dislike -> Feedback Form) @e2e @ds @regression @negative @mutating @orders', () => {
    let cleanup: CleanupRegistry;

    beforeEach(() => {
        cleanup = new CleanupRegistry();
    });

    afterEach(async () => {
        await cleanup.runAll();
    });

    it('[E2E-RATE-002] should show "Як вам застосунок?" popup after 3rd confirmed shift and route "Є зауваження" through internal feedback form to "Дякуємо!"', async () => {
        await allure.addFeature('App Rating Popup E2E');
        await allure.addSeverity('critical');

        // 0. Fast API setup: register fresh Contractor 3 + complete & confirm Shifts #1 and #2
        const ctx = await createFreshContractorViaApi('E2E-RATE-002', 3, cleanup);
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
        const syslog = await captureIosFirebaseSyslog('E2E-RATE-002');
        if (!shownAfterShift3) {
            await persistAndAttachRatingTelemetry(ctx, syslog);
        }
        expect(shownAfterShift3).toBe(true);

        // 3. Negative branch: "Є зауваження" -> "Що можна покращити?" -> select chip + comment -> "Відправити відгук" -> "Дякуємо!"
        await ctx.ratingSheet.tapDislike();
        await ctx.ratingSheet.waitForFeedbackForm();
        const feedbackFormPng = await driver.takeScreenshot();
        await allure.addAttachment('02-feedback-form-initial.png', Buffer.from(feedbackFormPng, 'base64'), 'image/png');

        await ctx.ratingSheet.selectFeedbackChip('Зручність');
        await ctx.ratingSheet.enterFeedbackComment('AQATEST E2E-RATE-002 automated feedback verification');
        const feedbackFilledPng = await driver.takeScreenshot();
        await allure.addAttachment(
            '03-feedback-form-filled.png',
            Buffer.from(feedbackFilledPng, 'base64'),
            'image/png'
        );

        await ctx.ratingSheet.tapSubmitFeedback();
        await ctx.ratingSheet.waitForThankYouSheet();
        const thankYouPng = await driver.takeScreenshot();
        await allure.addAttachment('04-feedback-thank-you.png', Buffer.from(thankYouPng, 'base64'), 'image/png');

        await ctx.ratingSheet.tapCloseThankYou();
        await ctx.ratingSheet.waitForSheetDismissed();
        const afterClosePng = await driver.takeScreenshot();
        await allure.addAttachment('05-after-close-thank-you.png', Buffer.from(afterClosePng, 'base64'), 'image/png');

        await persistAndAttachRatingTelemetry(ctx, syslog);
    });
});
