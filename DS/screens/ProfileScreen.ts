import allure from '@wdio/allure-reporter';
import { driver } from '@wdio/globals';
import { BaseScreen } from '../../shared/helpers/BaseScreen.js';

export class ProfileScreen extends BaseScreen {
    private get coachMarkOkSelector(): string {
        return this.byAccessibilityId('Зрозуміло');
    }

    private get logoutSelector(): string {
        return this.byAccessibilityId('Вихід з облікового запису');
    }

    private get confirmLogoutSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND (label == "Вийти" OR label == "Так")');
    }

    private get loginCtaSelector(): string {
        return this.byAccessibilityId('Увійдіть, щоб подавати заявки');
    }

    async dismissCoachMarkIfPresent(): Promise<void> {
        if (await this.isDisplayed(this.coachMarkOkSelector, 2000)) {
            await this.tap(this.coachMarkOkSelector, 'Dismiss Profile coach mark');
        }
    }

    async hasPhoneDisplayed(phone: string): Promise<boolean> {
        await this.dismissCoachMarkIfPresent();
        const normalized = phone.replace(/\s+/g, '');
        const selector = this.byPredicate(`label CONTAINS "${normalized}"`);
        const element = await driver.$(selector);
        return element.isExisting();
    }

    async logout(): Promise<void> {
        await allure.step('Log out from DS account', async () => {
            await this.dismissCoachMarkIfPresent();

            // Scroll down until "Вихід з облікового запису" is visible and tappable
            for (let attempt = 0; attempt < 5; attempt++) {
                if (await this.isDisplayed(this.logoutSelector, 1500)) {
                    break;
                }
                await this.swipe('up');
            }

            await this.tap(this.logoutSelector, 'Tap "Вихід з облікового запису"');

            if (await this.isDisplayed(this.confirmLogoutSelector, 3000)) {
                await this.tap(this.confirmLogoutSelector, 'Confirm logout');
            }

            await this.waitForDisplayed(this.loginCtaSelector, 15000);
        });
    }
}
