import allure from '@wdio/allure-reporter';
import { $, driver } from '@wdio/globals';

export type SwipeDirection = 'up' | 'down' | 'left' | 'right';

export abstract class BaseScreen {
    protected byAccessibilityId(id: string): string {
        return `~${id}`;
    }

    protected byPredicate(predicate: string): string {
        return `-ios predicate string:${predicate}`;
    }

    protected escapePredicate(value: string): string {
        return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    }

    protected byClassChain(chain: string): string {
        return `-ios class chain:${chain}`;
    }

    async waitForDisplayed(selector: string, timeout = 15000): Promise<void> {
        const element = await $(selector);
        await element.waitForDisplayed({ timeout });
    }

    async waitForNotDisplayed(selector: string, timeout = 15000): Promise<void> {
        const element = await $(selector);
        await element.waitForDisplayed({ timeout, reverse: true });
    }

    async isDisplayed(selector: string, timeout = 3000): Promise<boolean> {
        try {
            const element = await $(selector);
            await element.waitForDisplayed({ timeout });
            return true;
        } catch {
            return false;
        }
    }

    async tap(selector: string, stepName?: string, timeout = 15000): Promise<void> {
        const action = async () => {
            const element = await $(selector);
            await element.waitForDisplayed({ timeout });
            await element.click();
        };

        if (stepName) {
            await allure.step(stepName, action);
        } else {
            await action();
        }
    }

    async type(selector: string, value: string, stepName?: string, timeout = 15000): Promise<void> {
        const action = async () => {
            const element = await $(selector);
            await element.waitForDisplayed({ timeout });
            await element.clearValue();
            await element.setValue(value);
        };

        if (stepName) {
            await allure.step(stepName, action);
        } else {
            await action();
        }
    }

    async getText(selector: string, timeout = 15000): Promise<string> {
        const element = await $(selector);
        await element.waitForDisplayed({ timeout });
        return element.getText();
    }

    async swipe(direction: SwipeDirection): Promise<void> {
        await driver.execute('mobile: swipe', { direction });
    }

    async scrollToPredicate(predicateString: string, direction: SwipeDirection = 'down'): Promise<void> {
        await driver.execute('mobile: scroll', { direction, predicateString });
    }

    async hideKeyboard(): Promise<void> {
        try {
            if (await driver.isKeyboardShown()) {
                await driver.hideKeyboard();
            }
        } catch {
            // Keyboard might already be dismissed
        }
    }

    async acceptAlertIfPresent(): Promise<boolean> {
        try {
            await driver.execute('mobile: alert', { action: 'accept' });
            return true;
        } catch {
            return false;
        }
    }

    async dismissAlertIfPresent(): Promise<boolean> {
        try {
            await driver.execute('mobile: alert', { action: 'dismiss' });
            return true;
        } catch {
            return false;
        }
    }
}
