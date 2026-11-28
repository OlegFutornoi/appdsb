import allure from '@wdio/allure-reporter';
import { driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

export class HomeScreen extends BaseScreen {
    private get loginCtaSelector(): string {
        return this.byAccessibilityId('Увійдіть, щоб подавати заявки');
    }

    private get authenticatedBannerSelector(): string {
        return this.byPredicate('label CONTAINS "Завдання поруч. До Справи!"');
    }

    private get profileTabSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label CONTAINS "Профіль"');
    }

    private get searchTabSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label CONTAINS "Пошук"');
    }

    private get tasksTabSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label CONTAINS "Завдання"');
    }

    private get shiftTabSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label CONTAINS "Зміна"');
    }

    async waitForLoaded(timeout = 20000): Promise<void> {
        await allure.step('Wait for DS Home screen to load', async () => {
            await driver.waitUntil(
                async () => {
                    const [guest, auth] = await Promise.all([
                        this.isDisplayed(this.loginCtaSelector, 500),
                        this.isDisplayed(this.authenticatedBannerSelector, 500),
                    ]);
                    return guest || auth;
                },
                {
                    timeout,
                    interval: 500,
                    timeoutMsg: 'DS Home screen did not reach guest or authenticated state in time',
                }
            );
        });
    }

    async dismissOnboardingIfPresent(): Promise<void> {
        await allure.step('Dismiss TestFlight / onboarding screens if shown', async () => {
            const buttons = [
                this.byPredicate('label == "Продовжити" OR label == "Continue"'),
                this.byPredicate('label == "Почати тестування" OR label == "Start Testing"'),
                this.byAccessibilityId('Далі'),
                this.byAccessibilityId('Почати'),
            ];

            for (let attempt = 0; attempt < 6; attempt++) {
                if (
                    (await this.isDisplayed(this.loginCtaSelector, 500)) ||
                    (await this.isDisplayed(this.authenticatedBannerSelector, 500))
                ) {
                    return;
                }

                let tapped = false;
                for (const selector of buttons) {
                    if (await this.isDisplayed(selector, 800)) {
                        await this.tap(selector);
                        tapped = true;
                        break;
                    }
                }
                if (!tapped) {
                    return;
                }
            }
        });
    }

    async isGuest(): Promise<boolean> {
        return this.isDisplayed(this.loginCtaSelector, 2500);
    }

    async isAuthenticated(): Promise<boolean> {
        const hasBanner = await this.isDisplayed(this.authenticatedBannerSelector, 5000);
        const hasGuestCta = await this.isDisplayed(this.loginCtaSelector, 1000);
        return hasBanner && !hasGuestCta;
    }

    async openLoginModal(): Promise<void> {
        await this.tap(this.loginCtaSelector, 'Tap "Увійдіть, щоб подавати заявки"');
    }

    async openProfileTab(): Promise<void> {
        await this.tap(this.profileTabSelector, 'Open "Профіль" tab');
    }

    async openSearchTab(): Promise<void> {
        await this.tap(this.searchTabSelector, 'Open "Пошук" tab');
    }

    async openTasksTab(): Promise<void> {
        await this.tap(this.tasksTabSelector, 'Open "Завдання" tab');
    }

    async openShiftTab(): Promise<void> {
        await this.tap(this.shiftTabSelector, 'Open "Зміна" tab');
    }

    async openVacancyByTitleFragment(fragment: string, maxScrolls = 5): Promise<void> {
        const escaped = this.escapePredicate(fragment);
        const selector = this.byPredicate(`label CONTAINS "${escaped}" OR name CONTAINS "${escaped}"`);
        await allure.step(`Find and open vacancy containing "${fragment}"`, async () => {
            for (let attempt = 0; attempt <= maxScrolls; attempt++) {
                if (await this.isDisplayed(selector, 3500)) {
                    await this.tap(selector, `Tap vacancy "${fragment}"`);
                    return;
                }
                if (attempt < maxScrolls) {
                    await this.swipe('up');
                }
            }
            throw new Error(`Vacancy containing "${fragment}" not found in DS Search feed after ${maxScrolls} scrolls`);
        });
    }
}
