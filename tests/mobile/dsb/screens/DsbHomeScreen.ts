import allure from '@wdio/allure-reporter';
import { $, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';
import {
    detectOrangeBadgeInRect,
    type OrangeBadgeCheckOptions,
    type OrangeBadgeSample,
    type ScreenRect,
} from '@shared/helpers/iosBadgeDetector.js';

/**
 * DSB (`ua.com.dospravy.business.app`) authenticated Home screen & bottom tab navigation.
 */
export class DsbHomeScreen extends BaseScreen {
    private get tasksTabSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (name CONTAINS "Завдання" OR label CONTAINS "Завдання")'
        );
    }

    private get searchTabSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (name CONTAINS "Пошук" OR label CONTAINS "Пошук")'
        );
    }

    private get profileTabSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (name CONTAINS "Профіль" OR label CONTAINS "Профіль")'
        );
    }

    private async dismissMessageCard(): Promise<void> {
        const card = this.byAccessibilityId('message-card-view');
        if (!(await this.isDisplayed(card, 1200))) return;
        await allure.step('Dismiss in-app card without activating its offer', async () => {
            await this.waitForDisplayed(this.byAccessibilityId('card-primary-action-button'), 3000);
            // The iOS card exposes no close control. Tap only the verified backdrop above it.
            const { x, y } = await $(card).getLocation();
            const { width } = await $(card).getSize();
            if (y < 100 || width <= 0) throw new Error('No safe backdrop above the in-app card');
            await driver.execute('mobile: tap', { x: Math.round(x + width / 2), y: Math.round(y - 25) });
            await this.waitForNotDisplayed(card, 5000);
        });
    }

    async waitForLoaded(timeout = 20000): Promise<void> {
        await allure.step('DSB Home: Wait for bottom tab bar ("Завдання")', async () => {
            await this.dismissMessageCard();
            await this.waitForDisplayed(this.tasksTabSelector, timeout);
        });
    }

    async isAuthenticated(timeout = 4000): Promise<boolean> {
        await this.dismissMessageCard();
        return this.isDisplayed(this.tasksTabSelector, timeout);
    }

    async openTasksTab(): Promise<void> {
        await allure.step('DSB Home: Open "Завдання" bottom tab', async () => {
            await this.waitForDisplayed(this.tasksTabSelector, 15000);
            await this.dismissMessageCard();
            await this.tap(this.tasksTabSelector);
            await this.dismissMessageCard();
        });
    }

    async openSearchTab(): Promise<void> {
        await allure.step('DSB Home: Open "Пошук" bottom tab', async () => {
            if (!(await this.isDisplayed(this.searchTabSelector, 10000))) {
                throw new Error('DSB bottom tab "Пошук" was not displayed');
            }
            await this.tap(this.searchTabSelector);
        });
    }

    async openProfileTab(): Promise<void> {
        await allure.step('DSB Home: Open "Профіль" bottom tab', async () => {
            await this.waitForDisplayed(this.profileTabSelector, 15000);
            await this.dismissMessageCard();
            await this.tap(this.profileTabSelector);
            await this.dismissMessageCard();
        });
    }

    async getTasksTabRect(): Promise<ScreenRect> {
        const el = await $(this.tasksTabSelector);
        await el.waitForDisplayed({ timeout: 10000 });
        const location = await el.getLocation();
        const size = await el.getSize();
        return {
            x: location.x,
            y: location.y,
            width: size.width,
            height: size.height,
        };
    }

    async hasTasksTabInviteBadge(options: OrangeBadgeCheckOptions = {}): Promise<OrangeBadgeSample> {
        return allure.step('DSB Home: Check orange pulsing invite dot on "Завдання" tab', async () => {
            const rect = await this.getTasksTabRect();
            return detectOrangeBadgeInRect(rect, options);
        });
    }
}
