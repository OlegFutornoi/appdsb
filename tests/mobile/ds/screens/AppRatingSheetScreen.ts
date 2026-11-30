import allure from '@wdio/allure-reporter';
import { $, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

/**
 * Screen Object for the App Rating flow triggered after >= 3 confirmed shifts in DS iOS.
 * Matches Figma section `⭐️ Rate` (node 24855:292203):
 * - Sheet 1: "Як вам застосунок?" ("Подобається" / "Є зауваження")
 * - Sheet 2A (Like): "Оцініть нас у App Store" ("Оцінити застосунок" / "Нагадати пізніше") -> Native SKStoreReviewController
 * - Sheet 2B (Dislike): "Що можна покращити?" (chips + comment + "Відправити відгук")
 * - Sheet 3B (Thank You): "Дякуємо!" ("Закрити")
 */
export class AppRatingSheetScreen extends BaseScreen {
    private get confirmedShiftTitleSelector(): string {
        return this.byPredicate('label CONTAINS "Зміну підтверджено" OR name CONTAINS "Зміну підтверджено"');
    }

    private get ratingPromptTitleSelector(): string {
        return this.byPredicate('label CONTAINS "Як вам застосунок" OR name CONTAINS "Як вам застосунок"');
    }

    private get likeButtonSelector(): string {
        return this.byPredicate('label CONTAINS "Подобається" OR name CONTAINS "Подобається"');
    }

    private get dislikeButtonSelector(): string {
        return this.byPredicate('label CONTAINS "Є зауваження" OR name CONTAINS "Є зауваження"');
    }

    private get appStoreSheetTitleSelector(): string {
        return this.byPredicate('label CONTAINS "Оцініть нас" OR name CONTAINS "Оцініть нас"');
    }

    private get rateInStoreButtonSelector(): string {
        return this.byPredicate('label CONTAINS "Оцінити застосунок" OR name CONTAINS "Оцінити застосунок"');
    }

    private get remindLaterButtonSelector(): string {
        return this.byPredicate('label CONTAINS "Нагадати пізніше" OR name CONTAINS "Нагадати пізніше"');
    }

    private get nativeReviewAlertSelector(): string {
        return this.byPredicate(
            'label CONTAINS "Подобається ДоСправи" OR label CONTAINS "Оцінити в App Store" OR label CONTAINS "Enjoying" OR label CONTAINS "Tap a star to rate"'
        );
    }

    private get nativeReviewDismissSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (label == "Не зараз" OR label == "Not Now" OR label == "Скасувати" OR label == "Cancel")'
        );
    }

    private get feedbackFormTitleSelector(): string {
        return this.byPredicate('label CONTAINS "Що можна покращити" OR name CONTAINS "Що можна покращити"');
    }

    private get feedbackInputSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeTextView" OR type == "XCUIElementTypeTextField" OR label CONTAINS "Розкажіть детальніше"'
        );
    }

    private get submitFeedbackButtonSelector(): string {
        return this.byPredicate('label CONTAINS "Відправити відгук" OR name CONTAINS "Відправити відгук"');
    }

    private get thankYouTitleSelector(): string {
        return this.byPredicate('label CONTAINS "Дякуємо" OR name CONTAINS "Дякуємо"');
    }

    private get closeThankYouButtonSelector(): string {
        return this.byAccessibilityId('Закрити');
    }

    async isConfirmedShiftScreenVisible(timeout = 4000): Promise<boolean> {
        return this.isDisplayed(this.confirmedShiftTitleSelector, timeout);
    }

    async isRatingPromptVisible(timeout = 5000): Promise<boolean> {
        return this.isDisplayed(this.ratingPromptTitleSelector, timeout);
    }

    async waitForRatingPrompt(timeout = 15000): Promise<void> {
        await allure.step('Wait for "Як вам застосунок?" rating bottom sheet', async () => {
            await this.waitForDisplayed(this.ratingPromptTitleSelector, timeout);
        });
    }

    async tapLike(): Promise<void> {
        await this.tap(this.likeButtonSelector, 'Tap "Подобається" on rating prompt');
    }

    async tapDislike(): Promise<void> {
        await this.tap(this.dislikeButtonSelector, 'Tap "Є зауваження" on rating prompt');
    }

    async waitForAppStoreSheet(timeout = 10000): Promise<void> {
        await allure.step('Wait for "Оцініть нас у App Store" bottom sheet', async () => {
            await this.waitForDisplayed(this.appStoreSheetTitleSelector, timeout);
            await this.waitForDisplayed(this.rateInStoreButtonSelector, timeout);
        });
    }

    async tapRateInAppStore(): Promise<void> {
        await this.tap(this.rateInStoreButtonSelector, 'Tap "Оцінити застосунок"');
    }

    async tapRemindLater(): Promise<void> {
        await this.tap(this.remindLaterButtonSelector, 'Tap "Нагадати пізніше"');
    }

    async isNativeStoreReviewAlertVisible(timeout = 6000): Promise<boolean> {
        return this.isDisplayed(this.nativeReviewAlertSelector, timeout);
    }

    async dismissNativeStoreReviewIfVisible(): Promise<boolean> {
        if (await this.isDisplayed(this.nativeReviewDismissSelector, 2500)) {
            await this.tap(this.nativeReviewDismissSelector, 'Dismiss native iOS Store Review alert');
            return true;
        }
        return false;
    }

    async waitForFeedbackForm(timeout = 10000): Promise<void> {
        await allure.step('Wait for "Що можна покращити?" feedback form sheet', async () => {
            await this.waitForDisplayed(this.feedbackFormTitleSelector, timeout);
        });
    }

    async isSubmitFeedbackEnabled(): Promise<boolean> {
        if (!(await this.isDisplayed(this.submitFeedbackButtonSelector, 2000))) {
            return false;
        }
        const el = await $(this.submitFeedbackButtonSelector);
        return el.isEnabled();
    }

    async selectFeedbackChip(label: string): Promise<void> {
        const escaped = this.escapePredicate(label);
        const chipSelector = this.byPredicate(`label CONTAINS "${escaped}" OR name CONTAINS "${escaped}"`);
        await this.tap(chipSelector, `Select feedback chip "${label}"`);
    }

    async enterFeedbackComment(comment: string): Promise<void> {
        await allure.step('Enter feedback comment in "Розкажіть детальніше" input', async () => {
            await this.waitForDisplayed(this.feedbackInputSelector, 10000);
            const input = await $(this.feedbackInputSelector);
            await input.click();
            await input.setValue(comment);
            // Dismiss iOS keyboard by tapping the sheet headline if keyboard covers submit button
            if (await driver.isKeyboardShown()) {
                const headline = await $(this.feedbackFormTitleSelector);
                if (await headline.isDisplayed()) {
                    await headline.click();
                }
            }
        });
    }

    async tapSubmitFeedback(): Promise<void> {
        await this.tap(this.submitFeedbackButtonSelector, 'Tap "Відправити відгук"');
    }

    async waitForThankYouSheet(timeout = 10000): Promise<void> {
        await allure.step('Wait for "Дякуємо!" confirmation sheet', async () => {
            await this.waitForDisplayed(this.thankYouTitleSelector, timeout);
        });
    }

    async tapCloseThankYou(): Promise<void> {
        await this.tap(this.closeThankYouButtonSelector, 'Tap "Закрити" on Thank You sheet');
    }

    async waitForSheetDismissed(timeout = 8000): Promise<void> {
        await allure.step('Wait for rating/feedback bottom sheet to dismiss', async () => {
            await driver.waitUntil(
                async () => {
                    // Check sequentially to prevent concurrent WDA HTTP contention on single-threaded iOS sessions
                    if (await this.isDisplayed(this.ratingPromptTitleSelector, 400)) return false;
                    if (await this.isDisplayed(this.appStoreSheetTitleSelector, 400)) return false;
                    if (await this.isDisplayed(this.feedbackFormTitleSelector, 400)) return false;
                    if (await this.isDisplayed(this.thankYouTitleSelector, 400)) return false;
                    return true;
                },
                { timeout, interval: 500, timeoutMsg: 'App rating bottom sheet did not dismiss in time' }
            );
        });
    }
}
