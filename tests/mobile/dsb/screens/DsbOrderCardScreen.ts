import assert from 'node:assert/strict';
import allure from '@wdio/allure-reporter';
import { $, $$, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';
import { decodePngRgba } from '@shared/helpers/iosBadgeDetector.js';

export class DsbOrderCardScreen extends BaseScreen {
    private readonly selectShift = this.byAccessibilityId('Обрати зміну');
    private readonly calendar = this.byAccessibilityId('Доступні зміни на вибір');
    private readonly pickerTitle = this.byAccessibilityId('Оберіть час зміни:');
    private readonly chooseTime = this.byAccessibilityId('Обрати час');
    private readonly applyButton = this.byPredicate(
        'type == "XCUIElementTypeButton" AND name BEGINSWITH "Відгукнутись"'
    );

    private staticTextContaining(text: string) {
        return this.byPredicate(
            `type == "XCUIElementTypeStaticText" AND name CONTAINS "${this.escapePredicate(text)}"`
        );
    }

    async readFeedCard(name: string, street: string) {
        await this.waitForDisplayed(this.selectShift);
        const selector = this.byPredicate(
            `type == "XCUIElementTypeOther" AND name CONTAINS "${this.escapePredicate(name)}" AND name CONTAINS "${this.escapePredicate(street)}"`
        );
        await this.waitForDisplayed(selector);
        return (await $(selector).getAttribute('name')) ?? '';
    }

    async assertWeeklyPayout(card: string) {
        const payout = 'виплата щотижня';
        assert.ok(card.toLowerCase().includes(payout), 'The feed card must show «виплата щотижня»');
    }

    async openSeededOrder(marker: string) {
        for (let page = 0; page < 8; page++) {
            await this.waitForDisplayed(this.selectShift);
            const buttons = await $$(this.selectShift);
            let visibleCount = 0;
            for (const button of buttons) if (await button.isDisplayed()) visibleCount++;
            for (let index = 0; index < visibleCount; index++) {
                const current = await $$(this.selectShift);
                const visible = [];
                for (const button of current) if (await button.isDisplayed()) visible.push(button);
                if (!visible[index]) throw new Error('The list of visible order cards changed');
                await visible[index].click();
                await this.waitForDisplayed(this.calendar);
                if (await this.isDisplayed(this.staticTextContaining(marker), 1500)) return;
                await this.tap(this.byAccessibilityId('Назад'));
                await this.waitForDisplayed(this.selectShift);
            }
            await this.swipe('up');
        }
        throw new Error(`Seeded order ${marker} was not found in the feed`);
    }

    async assertStickyRate(rate: number, street: string) {
        const rateSelector = this.staticTextContaining(String(rate));
        const address = this.staticTextContaining(street);
        const before = await $(address).getLocation('y');
        await this.waitForDisplayed(rateSelector);
        await this.swipe('up');
        await this.waitForDisplayed(rateSelector);
        await driver.waitUntil(
            async () => {
                await this.waitForDisplayed(rateSelector, 1000);
                if (!(await this.isDisplayed(address, 600))) return true;
                const after = await $(address).getLocation('y');
                return after < before;
            },
            { timeout: 5000, timeoutMsg: 'Details must scroll underneath the visible rate' }
        );
    }

    async openDay(date: string, daysAfterToday: 1 | 2) {
        const native = this.byAccessibilityId(String(Number(date.slice(-2))));
        if (await this.isDisplayed(native, 900)) {
            await this.tap(native);
        } else {
            await this.waitForDisplayed(this.calendar);
            const window = await driver.getWindowSize();
            const y = await $(this.calendar).getLocation('y');
            assert.equal(window.width, 390, 'Calendar tap fallback is verified on the iPhone 12 layout');
            assert.ok(y > 170 && y < 540, 'Expected the calendar header inside the visible order detail');
            // This build renders days without accessible labels. The row starts at the current day.
            await driver.execute('mobile: tap', { x: 38 + 52 * daysAfterToday, y: Math.round(y + 70) });
        }
        await this.waitForDisplayed(this.pickerTitle);
    }

    async assertTimes(labels: string[]) {
        for (const label of labels) await this.waitForDisplayed(this.byAccessibilityId(label));
    }

    async selectTime(label: string) {
        await this.tap(this.byAccessibilityId(label));
        await this.tap(this.chooseTime);
        await this.waitForNotDisplayed(this.pickerTitle);
        await this.waitForDisplayed(this.staticTextContaining(label.replace('-', '–')));
    }

    async assertCount(count: number) {
        const label = await $(this.applyButton).getAttribute('name');
        assert.match(label ?? '', new RegExp(`(?:^|\\s)${count}\\s+змін`));
    }

    async tapApply() {
        await this.tap(this.applyButton);
    }

    async assertUnselected() {
        await this.waitForDisplayed(this.byAccessibilityId('Оберіть день і зміну, щоб відгукнутись'));
    }

    async calendarBackground(): Promise<[number, number, number]> {
        const location = await $(this.calendar).getLocation();
        const window = await driver.getWindowSize();
        const decoded = decodePngRgba(Buffer.from(await driver.takeScreenshot(), 'base64'));
        const x = Math.round((window.width * 0.025 * decoded.width) / window.width);
        const y = Math.round(((location.y + 10) * decoded.height) / window.height);
        const index = (y * decoded.width + x) * 4;
        return [decoded.rgba[index], decoded.rgba[index + 1], decoded.rgba[index + 2]];
    }

    async assertSuccess() {
        await this.waitForDisplayed(this.staticTextContaining('Ваш запит успішно відправлено'));
    }

    async capture(name: string) {
        await allure.addAttachment(name, Buffer.from(await driver.takeScreenshot(), 'base64'), 'image/png');
    }

    async openShiftTab() {
        const tab = this.byPredicate('type == "XCUIElementTypeButton" AND name BEGINSWITH "Зміна"');
        await this.tap(tab);
        await driver.waitUntil(async () => (await $(tab).getAttribute('value')) === '1', {
            timeout: 5000,
            timeoutMsg: 'The Shift tab did not become selected',
        });
    }
}
