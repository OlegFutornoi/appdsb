import allure from '@wdio/allure-reporter';
import { $, $$, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

export class FeedCalendarBar extends BaseScreen {
    private lastKnownBarY: number | null = null;

    private dayButtonSelector(label: string): string {
        const escaped = this.escapePredicate(label);
        return this.byPredicate(`type == "XCUIElementTypeButton" AND label == "${escaped}"`);
    }

    private visibleDayButtonSelector(label: string): string {
        const escaped = this.escapePredicate(label);
        return this.byPredicate(`type == "XCUIElementTypeButton" AND label == "${escaped}" AND visible == true`);
    }

    private get anyVisibleDayButtonSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND visible == true AND (' +
                'label BEGINSWITH "Пн " OR label BEGINSWITH "Вт " OR label BEGINSWITH "Ср " OR ' +
                'label BEGINSWITH "Чт " OR label BEGINSWITH "Пт " OR label BEGINSWITH "Сб " OR ' +
                'label BEGINSWITH "Нд "' +
                ')'
        );
    }

    private get greetingHeaderSelector(): string {
        return this.byPredicate('label == "Привіт!" OR label CONTAINS "Привіт,"');
    }

    private get searchSpecSelector(): string {
        return this.byAccessibilityId('Спеціалізація...');
    }

    async waitForVisible(todayLabel: string, timeout = 15000): Promise<void> {
        await allure.step(`Wait for DS feed header calendar strip (e.g. "${todayLabel}")`, async () => {
            await driver.waitUntil(
                async () => {
                    if (await this.isDisplayed(this.visibleDayButtonSelector(todayLabel), 500)) {
                        return true;
                    }
                    return this.isDisplayed(this.anyVisibleDayButtonSelector, 500);
                },
                {
                    timeout,
                    interval: 400,
                    timeoutMsg: `DS feed header calendar strip did not become visible within ${timeout}ms`,
                }
            );
        });
    }

    async isCalendarVisible(timeout = 1500): Promise<boolean> {
        return this.isDisplayed(this.anyVisibleDayButtonSelector, timeout);
    }

    async isGreetingVisible(timeout = 1200): Promise<boolean> {
        return this.isDisplayed(this.greetingHeaderSelector, timeout);
    }

    async isSearchSpecVisible(timeout = 1200): Promise<boolean> {
        return this.isDisplayed(this.searchSpecSelector, timeout);
    }

    async isDayVisible(label: string, timeout = 1500): Promise<boolean> {
        return this.isDisplayed(this.visibleDayButtonSelector(label), timeout);
    }

    async isDaySelected(label: string): Promise<boolean> {
        const selector = this.visibleDayButtonSelector(label);
        if (!(await this.isDisplayed(selector, 600))) {
            return false;
        }
        const el = await $(selector);
        const value = await el.getAttribute('value').catch(() => null);
        if (value === '1' || value === 'true') {
            return true;
        }
        const traits = await el.getAttribute('traits').catch(() => null);
        return typeof traits === 'string' && traits.includes('Selected');
    }

    async getSelectedDayLabels(candidateLabels: readonly string[]): Promise<string[]> {
        const selected: string[] = [];
        for (const label of candidateLabels) {
            if (await this.isDaySelected(label)) {
                selected.push(label);
            }
        }
        return selected;
    }

    private async resolveCalendarBarY(): Promise<number> {
        await this.waitForDisplayed(this.anyVisibleDayButtonSelector, 4000).catch(() => undefined);
        const buttons = await $$(this.anyVisibleDayButtonSelector);
        for (const btn of buttons) {
            try {
                if (await btn.isDisplayed()) {
                    const loc = await btn.getLocation();
                    const size = await btn.getSize();
                    if (size.height > 0 && loc.y > 0) {
                        const y = Math.round(loc.y + size.height / 2);
                        this.lastKnownBarY = y;
                        return y;
                    }
                }
            } catch {
                continue;
            }
        }
        if (this.lastKnownBarY !== null) {
            return this.lastKnownBarY;
        }
        throw new Error('Could not resolve DS feed calendar bar Y coordinate: no visible day button found');
    }

    private async swipeCalendarBar(direction: 'left' | 'right', barY: number): Promise<void> {
        const win = await driver.getWindowRect();
        const fromX = direction === 'left' ? Math.round(win.width * 0.78) : Math.round(win.width * 0.22);
        const toX = direction === 'left' ? Math.round(win.width * 0.22) : Math.round(win.width * 0.82);
        await driver.execute('mobile: dragFromToForDuration', {
            duration: 0.65,
            fromX,
            fromY: barY,
            toX,
            toY: barY,
        });
    }

    private async isDayInViewport(label: string): Promise<boolean> {
        const el = await $(this.visibleDayButtonSelector(label));
        if (!(await el.isDisplayed().catch(() => false))) {
            return false;
        }
        const win = await driver.getWindowRect();
        const loc = await el.getLocation();
        const size = await el.getSize();
        const centerX = loc.x + size.width / 2;
        return centerX >= 12 && centerX <= win.width - 12 && size.width > 0;
    }

    private async waitForDayPositionStable(label: string, timeout = 3000): Promise<void> {
        let lastX: number | null = null;
        await driver.waitUntil(
            async () => {
                const el = await $(this.visibleDayButtonSelector(label));
                if (!(await el.isDisplayed().catch(() => false))) {
                    return false;
                }
                const loc = await el.getLocation();
                const stable = lastX !== null && Math.abs(loc.x - lastX) <= 1;
                lastX = loc.x;
                return stable;
            },
            { timeout, interval: 180 }
        );
    }

    async scrollToStart(todayLabel: string, maxSwipes = 18): Promise<void> {
        await allure.step(`Scroll feed calendar bar back to "${todayLabel}"`, async () => {
            let barY: number | null = null;
            for (let i = 0; i < maxSwipes; i++) {
                if (await this.isDayInViewport(todayLabel)) {
                    const el = await $(this.visibleDayButtonSelector(todayLabel));
                    const loc = await el.getLocation();
                    if (loc.x <= 32) {
                        return;
                    }
                }
                if (barY === null) {
                    barY = await this.resolveCalendarBarY();
                }
                await this.swipeCalendarBar('right', barY);
            }
        });
    }

    async scrollToDay(label: string, maxSwipes = 18): Promise<void> {
        await allure.step(`Scroll feed calendar bar to "${label}"`, async () => {
            if (await this.isDayInViewport(label)) {
                return;
            }
            const barY = await this.resolveCalendarBarY();
            for (let i = 0; i < maxSwipes; i++) {
                await this.swipeCalendarBar('left', barY);
                if (await this.isDayInViewport(label)) {
                    await this.waitForDayPositionStable(label);
                    return;
                }
            }
            for (let i = 0; i < maxSwipes; i++) {
                await this.swipeCalendarBar('right', barY);
                if (await this.isDayInViewport(label)) {
                    await this.waitForDayPositionStable(label);
                    return;
                }
            }
            throw new Error(`Calendar day "${label}" was not brought into tappable viewport`);
        });
    }

    async tapDay(label: string): Promise<void> {
        await allure.step(`Tap calendar day "${label}"`, async () => {
            await this.scrollToDay(label);
            await this.tap(this.visibleDayButtonSelector(label), `Tap calendar day "${label}"`);
        });
    }

    async waitForDaySelectedState(label: string, expectedSelected: boolean, timeout = 5000): Promise<void> {
        await driver.waitUntil(async () => (await this.isDaySelected(label)) === expectedSelected, {
            timeout,
            interval: 250,
            timeoutMsg: `Calendar day "${label}" did not reach selected=${String(expectedSelected)} within ${timeout}ms`,
        });
    }

    async setDaySelected(label: string, shouldBeSelected: boolean): Promise<void> {
        await allure.step(`Set calendar day "${label}" selected=${String(shouldBeSelected)}`, async () => {
            await this.scrollToDay(label);
            const current = await this.isDaySelected(label);
            if (current === shouldBeSelected) {
                return;
            }
            await this.tap(this.visibleDayButtonSelector(label), `Toggle calendar day "${label}"`);
            await this.waitForDaySelectedState(label, shouldBeSelected);
        });
    }

    async clearSelectedDays(candidateLabels: readonly string[]): Promise<void> {
        for (const label of candidateLabels) {
            if (await this.isDaySelected(label)) {
                await this.setDaySelected(label, false);
            }
        }
    }
}
