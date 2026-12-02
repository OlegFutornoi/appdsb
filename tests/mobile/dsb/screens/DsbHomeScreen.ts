import allure from '@wdio/allure-reporter';
import { $ } from '@wdio/globals';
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

    async waitForLoaded(timeout = 20000): Promise<void> {
        await allure.step('DSB Home: Wait for bottom tab bar ("Завдання")', async () => {
            await this.waitForDisplayed(this.tasksTabSelector, timeout);
        });
    }

    async isAuthenticated(timeout = 4000): Promise<boolean> {
        return this.isDisplayed(this.tasksTabSelector, timeout);
    }

    async openTasksTab(): Promise<void> {
        await allure.step('DSB Home: Open "Завдання" bottom tab', async () => {
            if (!(await this.isDisplayed(this.tasksTabSelector, 10000))) {
                throw new Error('DSB bottom tab "Завдання" was not displayed');
            }
            await this.tap(this.tasksTabSelector);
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
