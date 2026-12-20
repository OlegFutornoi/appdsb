import allure from '@wdio/allure-reporter';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

/**
 * DSB (`ua.com.dospravy.business.app`) iOS Profile screen object.
 */
export class DsbProfileScreen extends BaseScreen {
    private get coachMarkOkSelector(): string {
        return this.byAccessibilityId('Зрозуміло');
    }

    private get logoutSelector(): string {
        return this.byPredicate(
            'label == "Вихід з облікового запису" OR name == "Вихід з облікового запису" OR (type == "XCUIElementTypeButton" AND (label CONTAINS "Вийти" OR label CONTAINS "Вихід"))'
        );
    }

    private get confirmLogoutSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND (label == "Вийти" OR label == "Так")');
    }

    private get loginPhoneInputSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeTextField" AND (name CONTAINS "XX" OR value CONTAINS "XX")');
    }

    async dismissCoachMarkIfPresent(): Promise<void> {
        if (await this.isDisplayed(this.coachMarkOkSelector, 1500)) {
            await this.tap(this.coachMarkOkSelector, 'DSB Profile: Dismiss coach mark');
        }
    }

    async logout(): Promise<void> {
        await allure.step('DSB Profile: Log out from contractor account', async () => {
            await this.dismissCoachMarkIfPresent();

            for (let attempt = 0; attempt < 6; attempt++) {
                if (await this.isDisplayed(this.logoutSelector, 1500)) {
                    break;
                }
                await this.swipe('up');
            }

            await this.tap(this.logoutSelector, 'Tap logout button in DSB Profile');

            if (await this.isDisplayed(this.confirmLogoutSelector, 3000)) {
                await this.tap(this.confirmLogoutSelector, 'Confirm logout in DSB dialog');
            }

            await this.waitForDisplayed(this.loginPhoneInputSelector, 30000);
        });
    }
}
