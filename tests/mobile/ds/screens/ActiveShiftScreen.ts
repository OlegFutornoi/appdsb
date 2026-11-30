import allure from '@wdio/allure-reporter';
import { $, $$, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

export class ActiveShiftScreen extends BaseScreen {
    private get timerTabSelector(): string {
        return this.byAccessibilityId('Таймер');
    }

    private get startStateContainerSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeOther" AND label CONTAINS "Старт"');
    }

    private get workingStateContainerSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeOther" AND label CONTAINS "Стоп" AND label CONTAINS "Пауза"');
    }

    private get completedBannerSelector(): string {
        return this.byAccessibilityId('Місія виконана!');
    }

    private get supervisorPhoneHintSelector(): string {
        return this.byPredicate('label CONTAINS "Введіть номер перевіряючого"');
    }

    private get sendForReviewButtonSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (label CONTAINS "Перевірити на місці" OR label CONTAINS "Відправити на перевірку" OR label CONTAINS "Надіслати на перевірку" OR label CONTAINS "На перевірку" OR label CONTAINS "Підтвердити")'
        );
    }

    async dismissCoachMarksAndOverlays(): Promise<void> {
        await allure.step('Dismiss shift coach marks / rating hints if shown', async () => {
            const labels = ['Зрозуміло', 'Далі', 'Готово', 'Пропустити'];
            for (let attempt = 0; attempt < 6; attempt++) {
                let dismissed = false;
                for (const lbl of labels) {
                    const sel = this.byPredicate(`type == "XCUIElementTypeButton" AND label == "${lbl}"`);
                    if (await this.isDisplayed(sel, 900)) {
                        await this.tap(sel);
                        dismissed = true;
                        break;
                    }
                }
                if (!dismissed && (await this.isDisplayed(this.supervisorPhoneHintSelector, 900))) {
                    const rect = await driver.getWindowRect();
                    await driver.execute('mobile: tap', {
                        x: Math.round(rect.width * 0.5),
                        y: Math.round(rect.height * 0.25),
                    });
                    dismissed = true;
                }
                if (!dismissed) {
                    return;
                }
            }
        });
    }

    async waitForStartReady(timeout = 20000): Promise<void> {
        await allure.step('Wait for assigned shift "Старт" screen on "Зміна" tab', async () => {
            await this.dismissCoachMarksAndOverlays();
            await driver.waitUntil(
                async () => {
                    await this.dismissCoachMarksAndOverlays();
                    const visible = await this.isDisplayed(this.startStateContainerSelector, 1500);
                    return visible;
                },
                { timeout, interval: 1000, timeoutMsg: 'Assigned shift "Старт" screen did not appear' }
            );
        });
    }

    /**
     * Taps the centered 60x60 Flutter icon Start button (no text label in XCUITest).
     */
    async tapStartShift(): Promise<void> {
        await allure.step('Tap Start shift button on iOS', async () => {
            const rect = await driver.getWindowRect();
            const candidates = await $$(this.byPredicate('type == "XCUIElementTypeButton" AND visible == true'));
            for (const btn of candidates) {
                try {
                    const size = await btn.getSize();
                    if (size.width >= 56 && size.width <= 68 && size.height >= 56 && size.height <= 68) {
                        const loc = await btn.getLocation();
                        const centerX = loc.x + size.width / 2;
                        if (Math.abs(centerX - rect.width / 2) < 60) {
                            await btn.click();
                            await this.confirmDialogIfShown();
                            return;
                        }
                    }
                } catch {
                    // Skip stale elements if the Flutter timer re-rendered mid-iteration
                }
            }
            // Viewport-relative fallback for the centered Start button (x=195/390, y=532/844)
            await driver.execute('mobile: tap', {
                x: Math.round(rect.width * 0.5),
                y: Math.round(rect.height * 0.63),
            });
            await this.confirmDialogIfShown();
        });
    }

    async waitForWorkingState(timeout = 20000): Promise<void> {
        await allure.step('Wait for active shift timer ("Стоп" / "Пауза") to appear', async () => {
            await driver.waitUntil(
                async () => {
                    await this.dismissCoachMarksAndOverlays();
                    return this.isDisplayed(this.workingStateContainerSelector, 1500);
                },
                { timeout, interval: 1000, timeoutMsg: 'Active shift timer ("Стоп"/"Пауза") did not appear' }
            );
        });
    }

    /**
     * Taps the left 60x60 Stop button (x~95..155 on 390pt viewport) and confirms stop modal if shown.
     */
    async tapStopShift(): Promise<void> {
        await allure.step('Tap Stop shift button on iOS', async () => {
            const rect = await driver.getWindowRect();
            const candidates = await $$(this.byPredicate('type == "XCUIElementTypeButton" AND visible == true'));
            const actionButtons: Array<{ el: WebdriverIO.Element; x: number }> = [];
            for (const btn of candidates) {
                try {
                    const size = await btn.getSize();
                    if (size.width >= 56 && size.width <= 68 && size.height >= 56 && size.height <= 68) {
                        const loc = await btn.getLocation();
                        // Exclude floating bottom-left DEV Tools button (x < 80, y > height - 220)
                        if (loc.x < 80 && loc.y > rect.height - 220) {
                            continue;
                        }
                        actionButtons.push({ el: btn, x: loc.x });
                    }
                } catch {
                    // Skip stale elements if the Flutter timer re-rendered mid-iteration
                }
            }
            if (actionButtons.length > 0) {
                actionButtons.sort((a, b) => a.x - b.x);
                await actionButtons[0].el.click();
                await this.confirmDialogIfShown();
                return;
            }
            // Fallback: left action circle (x=125/390, y=486/844)
            await driver.execute('mobile: tap', {
                x: Math.round(rect.width * 0.32),
                y: Math.round(rect.height * 0.576),
            });
            await this.confirmDialogIfShown();
        });
    }

    async waitForCompletedSummary(timeout = 20000): Promise<void> {
        await allure.step('Wait for "Місія виконана!" shift summary screen', async () => {
            await this.waitForDisplayed(this.completedBannerSelector, timeout);
        });
    }

    async tapSendForReview(maxScrolls = 4): Promise<boolean> {
        return allure.step('Scroll to and tap "Відправити на перевірку"', async () => {
            for (let attempt = 0; attempt <= maxScrolls; attempt++) {
                if (await this.isDisplayed(this.sendForReviewButtonSelector, 2500)) {
                    await this.tap(this.sendForReviewButtonSelector, 'Tap "Відправити на перевірку"');
                    await this.confirmDialogIfShown();
                    return true;
                }
                if (attempt < maxScrolls) {
                    await this.swipe('up');
                }
            }
            return false;
        });
    }

    /**
     * Taps the top-right close ("X") button on the "Місія виконана!" summary screen if visible.
     */
    async tapCloseSummary(): Promise<void> {
        await allure.step('Tap top-right close ("X") button on summary screen', async () => {
            const labeledClose = this.byPredicate(
                'type == "XCUIElementTypeButton" AND visible == true AND label IN {"Закрити", "Close", "X", "×"}'
            );
            if (await this.isDisplayed(labeledClose, 1500)) {
                await this.tap(labeledClose, 'Tap top-right close button');
                return;
            }

            const rect = await driver.getWindowRect();
            const candidates = await $$(this.byPredicate('type == "XCUIElementTypeButton" AND visible == true'));
            for (const btn of candidates) {
                try {
                    const loc = await btn.getLocation();
                    const size = await btn.getSize();
                    if (
                        loc.x >= rect.width * 0.78 &&
                        loc.y <= rect.height * 0.16 &&
                        size.width <= 60 &&
                        size.height <= 60
                    ) {
                        await btn.click();
                        return;
                    }
                } catch {
                    // Skip stale elements during screen transition
                }
            }
            throw new Error('Could not find close ("X") button on shift summary screen');
        });
    }

    async isTimerHeaderVisible(): Promise<boolean> {
        return this.isDisplayed(this.timerTabSelector, 3000);
    }

    private async confirmDialogIfShown(): Promise<void> {
        const combined = this.byPredicate(
            'type == "XCUIElementTypeButton" AND label IN {"Завершити", "Так", "Підтвердити", "Почати", "Відправити", "Ок", "Добре"}'
        );
        if (await this.isDisplayed(combined, 1500)) {
            const el = await $(combined);
            await el.click();
        }
    }
}
