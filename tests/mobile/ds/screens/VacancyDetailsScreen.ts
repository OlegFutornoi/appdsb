import allure from '@wdio/allure-reporter';
import { $$, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

export class VacancyDetailsScreen extends BaseScreen {
    private get applyButtonSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (label BEGINSWITH "Відгукнутись" OR label BEGINSWITH "Відгукнутися")'
        );
    }

    private get selectShiftHeaderSelector(): string {
        return this.byAccessibilityId('Оберіть зміну/и');
    }

    private get backButtonSelector(): string {
        return this.byAccessibilityId('Назад');
    }

    private get applySuccessBannerSelector(): string {
        return this.byPredicate('label CONTAINS "Ваш запит успішно відправлено"');
    }

    async dismissCoachMarks(): Promise<void> {
        await allure.step('Dismiss vacancy details onboarding coach marks if shown', async () => {
            const labels = ['Далі', 'Зрозуміло', 'Готово', 'Пропустити'];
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
                if (!dismissed) {
                    return;
                }
            }
        });
    }

    async waitForLoaded(timeout = 15000): Promise<void> {
        await allure.step('Wait for Vacancy Details screen and dismiss coach marks', async () => {
            const coachLabels = ['Далі', 'Зрозуміло', 'Готово', 'Пропустити'];
            const deadline = Date.now() + timeout;
            while (Date.now() < deadline) {
                let dismissedAny = false;
                for (const lbl of coachLabels) {
                    const sel = this.byPredicate(`type == "XCUIElementTypeButton" AND label == "${lbl}"`);
                    if (await this.isDisplayed(sel, 700)) {
                        await this.tap(sel, `Dismiss coach mark "${lbl}"`);
                        dismissedAny = true;
                        break;
                    }
                }
                if (dismissedAny) {
                    continue;
                }
                if (await this.isDisplayed(this.applyButtonSelector, 1200)) {
                    return;
                }
            }
            await this.waitForDisplayed(this.applyButtonSelector, 3000);
        });
    }

    async hasTextDisplayed(fragment: string): Promise<boolean> {
        const escaped = this.escapePredicate(fragment);
        return this.isDisplayed(this.byPredicate(`label CONTAINS "${escaped}" OR name CONTAINS "${escaped}"`), 5000);
    }

    async selectFirstDayAndShiftAndApply(): Promise<void> {
        await allure.step('Select today day chip, pick shift time slot, and tap "Відгукнутись"', async () => {
            // Day chip buttons have labels like "Пн\n26", "Вт\n27", "Сб\n28"
            const dayPredicate =
                'type == "XCUIElementTypeButton" AND (' +
                'label BEGINSWITH "Пн" OR label BEGINSWITH "Вт" OR label BEGINSWITH "Ср" OR ' +
                'label BEGINSWITH "Чт" OR label BEGINSWITH "Пт" OR label BEGINSWITH "Сб" OR label BEGINSWITH "Нд")';
            const daySelector = this.byPredicate(dayPredicate);
            await this.waitForDisplayed(daySelector, 8000);
            const dayButtons = await $$(daySelector);
            const dayCount = await dayButtons.length;
            if (dayCount === 0) {
                throw new Error('No day chip buttons found under "Оберіть зміну/и"');
            }
            const shiftTimeSelector = this.byPredicate(
                'type == "XCUIElementTypeButton" AND (label CONTAINS ":" OR name CONTAINS ":")'
            );
            let foundShiftTime = false;
            for (let i = 0; i < dayCount; i++) {
                const dayButton = dayButtons[i];
                const enabled = await dayButton.isEnabled().catch(() => true);
                if (!enabled) {
                    continue;
                }
                // The Flutter day chip spans "Сб" (top) + bordered number "28" (bottom ~72% height); tap the number box directly
                const loc = await dayButton.getLocation();
                const size = await dayButton.getSize();
                await driver.execute('mobile: tap', {
                    x: Math.round(loc.x + size.width / 2),
                    y: Math.round(loc.y + size.height * 0.72),
                });
                if (await this.isDisplayed(shiftTimeSelector, 2500)) {
                    foundShiftTime = true;
                    break;
                }
            }
            if (!foundShiftTime) {
                await this.waitForDisplayed(shiftTimeSelector, 8000);
            }
            await this.tap(shiftTimeSelector, 'Select shift time slot');
            await this.confirmSelectedShiftTimes();

            await this.tap(this.applyButtonSelector, 'Tap "Відгукнутись"');

            // Verify success confirmation screen ("Ваш запит успішно відправлено" or "Зміну підтверджено!") and continue to My Shifts
            const successBanner = this.byPredicate(
                'label CONTAINS "Ваш запит успішно відправлено" OR label CONTAINS "Зміну підтверджено"'
            );
            await this.waitForDisplayed(successBanner, 15000);
            const viewMyTasksBtn = this.byPredicate(
                'type == "XCUIElementTypeButton" AND label CONTAINS "Переглянути свої завдання"'
            );
            if (await this.isDisplayed(viewMyTasksBtn, 3000)) {
                await this.tap(viewMyTasksBtn, 'Tap "Переглянути свої завдання"');
            }
        });
    }

    async selectDayByNumber(dayNumber: string): Promise<void> {
        await allure.step(`Select day chip "${dayNumber}" on Vacancy Details`, async () => {
            const dayPredicate =
                'type == "XCUIElementTypeButton" AND (' +
                'label BEGINSWITH "Пн" OR label BEGINSWITH "Вт" OR label BEGINSWITH "Ср" OR ' +
                'label BEGINSWITH "Чт" OR label BEGINSWITH "Пт" OR label BEGINSWITH "Сб" OR label BEGINSWITH "Нд")';
            const daySelector = this.byPredicate(dayPredicate);
            await this.waitForDisplayed(daySelector, 10_000);
            const dayButtons = await $$(daySelector);
            let targetBtn: WebdriverIO.Element | null = null;
            for (const btn of dayButtons) {
                try {
                    const label = (await btn.getAttribute('label')) || '';
                    const parts = label.split(/\s+/);
                    if (parts.includes(dayNumber) || label.endsWith(dayNumber)) {
                        targetBtn = btn;
                        break;
                    }
                } catch {
                    continue;
                }
            }
            if (!targetBtn) {
                throw new Error(`Day chip "${dayNumber}" not found under shift picker`);
            }
            const loc = await targetBtn.getLocation();
            const size = await targetBtn.getSize();
            await driver.execute('mobile: tap', {
                x: Math.round(loc.x + size.width / 2),
                y: Math.round(loc.y + size.height * 0.72),
            });
        });
    }

    async selectShiftTimeSlot(startTimeFragment: string): Promise<void> {
        await allure.step(`Select shift time slot containing "${startTimeFragment}"`, async () => {
            const unpadded = startTimeFragment.replace(/^0/, '');
            const escA = this.escapePredicate(startTimeFragment);
            const escB = this.escapePredicate(unpadded);
            const matchClause =
                escA === escB
                    ? `(label CONTAINS "${escA}" OR name CONTAINS "${escA}")`
                    : `(label CONTAINS "${escA}" OR name CONTAINS "${escA}" OR label CONTAINS "${escB}" OR name CONTAINS "${escB}")`;
            const selector = this.byPredicate(
                `(type == "XCUIElementTypeButton" OR type == "XCUIElementTypeOther" OR type == "XCUIElementTypeStaticText") AND ${matchClause}`
            );
            await this.waitForDisplayed(selector, 10_000);
            await this.tap(selector, `Tap shift time slot "${startTimeFragment}"`);
        });
    }

    async confirmSelectedShiftTimes(): Promise<void> {
        const confirmTimeBtn = this.byPredicate('type == "XCUIElementTypeButton" AND label == "Обрати час"');
        if (await this.isDisplayed(confirmTimeBtn, 3000)) {
            await this.tap(confirmTimeBtn, 'Tap "Обрати час" on shift time sheet');
        }
    }

    async tapApply(): Promise<void> {
        await this.tap(this.applyButtonSelector, 'Tap "Відгукнутись"');
    }

    async waitForApplySuccessBanner(timeout = 15_000): Promise<void> {
        await allure.step('Wait for "Ваш запит успішно відправлено" confirmation', async () => {
            await this.waitForDisplayed(this.applySuccessBannerSelector, timeout);
            const viewMyTasksBtn = this.byPredicate(
                'type == "XCUIElementTypeButton" AND label CONTAINS "Переглянути свої завдання"'
            );
            if (await this.isDisplayed(viewMyTasksBtn, 3000)) {
                await this.tap(viewMyTasksBtn, 'Tap "Переглянути свої завдання"');
            }
        });
    }

    async isApplyButtonVisible(timeout = 5000): Promise<boolean> {
        return this.isDisplayed(this.applyButtonSelector, timeout);
    }

    async goBack(): Promise<void> {
        if (await this.isDisplayed(this.backButtonSelector, 2000)) {
            await this.tap(this.backButtonSelector, 'Navigate back from Vacancy Details');
        }
    }

    async tapApplyWithoutSelectingShift(): Promise<void> {
        await this.tap(this.applyButtonSelector, 'Tap "Відгукнутись" without shift selected');
    }

    async isShiftPickerVisible(): Promise<boolean> {
        return this.isDisplayed(this.selectShiftHeaderSelector, 3000);
    }

    async waitForDetailsLoaded(timeout = 15000, options?: { requireApplyButton?: boolean }): Promise<void> {
        const requireApplyButton = options?.requireApplyButton ?? true;
        if (requireApplyButton) {
            await this.waitForLoaded(timeout);
            return;
        }
        await allure.step('Wait for Vacancy Details screen (no CTA required)', async () => {
            await this.dismissCoachMarks();
            const anchor = this.byPredicate(
                'type == "XCUIElementTypeButton" AND (' +
                    'label BEGINSWITH "Пн" OR label BEGINSWITH "Вт" OR label BEGINSWITH "Ср" OR ' +
                    'label BEGINSWITH "Чт" OR label BEGINSWITH "Пт" OR label BEGINSWITH "Сб" OR label BEGINSWITH "Нд")'
            );
            await this.waitForDisplayed(anchor, timeout);
        });
    }

    async getVisibleCalendarDayLabels(): Promise<string[]> {
        const dayPredicate =
            'type == "XCUIElementTypeButton" AND (' +
            'label BEGINSWITH "Пн" OR label BEGINSWITH "Вт" OR label BEGINSWITH "Ср" OR ' +
            'label BEGINSWITH "Чт" OR label BEGINSWITH "Пт" OR label BEGINSWITH "Сб" OR label BEGINSWITH "Нд")';
        const dayButtons = await $$(this.byPredicate(dayPredicate));
        const labels: string[] = [];
        for (const btn of dayButtons) {
            try {
                const lbl = (await btn.getAttribute('label')) || '';
                if (lbl.trim()) {
                    labels.push(lbl.trim());
                }
            } catch {
                continue;
            }
        }
        return labels;
    }

    async selectCalendarDay(dayNumber: string, maxScrolls = 4): Promise<void> {
        await allure.step(`Select calendar day "${dayNumber}" (exact token match + horizontal scroll)`, async () => {
            const dayPredicate =
                'type == "XCUIElementTypeButton" AND (' +
                'label BEGINSWITH "Пн" OR label BEGINSWITH "Вт" OR label BEGINSWITH "Ср" OR ' +
                'label BEGINSWITH "Чт" OR label BEGINSWITH "Пт" OR label BEGINSWITH "Сб" OR label BEGINSWITH "Нд")';
            const daySelector = this.byPredicate(dayPredicate);
            await this.waitForDisplayed(daySelector, 10_000);

            for (let attempt = 0; attempt <= maxScrolls; attempt++) {
                const dayButtons = await $$(daySelector);
                for (const btn of dayButtons) {
                    try {
                        const label = (await btn.getAttribute('label')) || '';
                        const tokens = label.split(/\s+/).filter(Boolean);
                        if (tokens.includes(dayNumber)) {
                            await btn.click();
                            return;
                        }
                    } catch {
                        continue;
                    }
                }
                if (attempt < maxScrolls && (await dayButtons.length) > 0) {
                    const lastBtn = dayButtons[(await dayButtons.length) - 1];
                    const firstBtn = dayButtons[0];
                    const lastLoc = await lastBtn.getLocation();
                    const firstLoc = await firstBtn.getLocation();
                    await driver.execute('mobile: dragFromToForDuration', {
                        duration: 0.3,
                        fromX: Math.round(lastLoc.x),
                        fromY: Math.round(lastLoc.y + 10),
                        toX: Math.round(firstLoc.x),
                        toY: Math.round(firstLoc.y + 10),
                    });
                }
            }
            throw new Error(`Calendar day "${dayNumber}" not found after ${maxScrolls} horizontal scrolls`);
        });
    }

    async confirmSelectedShiftTimesStrict(): Promise<void> {
        const confirmTimeBtn = this.byPredicate('type == "XCUIElementTypeButton" AND label == "Обрати час"');
        await this.waitForDisplayed(confirmTimeBtn, 5000);
        await this.tap(confirmTimeBtn, 'Tap "Обрати час" on shift time sheet (strict)');
    }

    async hasLegacyStartEndDateLabels(): Promise<boolean> {
        const legacySel = this.byPredicate('label CONTAINS "Початок зміни" OR label CONTAINS "Кінець зміни"');
        return this.isDisplayed(legacySel, 1500);
    }

    async isTimeSheetVisible(): Promise<boolean> {
        const confirmTimeBtn = this.byPredicate('type == "XCUIElementTypeButton" AND label == "Обрати час"');
        return this.isDisplayed(confirmTimeBtn, 3000);
    }

    async dismissTimeSheetWithoutConfirm(): Promise<void> {
        const confirmTimeBtn = this.byPredicate('type == "XCUIElementTypeButton" AND label == "Обрати час"');
        const win = await driver.getWindowRect();
        await driver.execute('mobile: tap', {
            x: Math.round(win.width * 0.5),
            y: Math.round(win.height * 0.15),
        });
        if (await this.isDisplayed(confirmTimeBtn, 1200)) {
            await this.swipe('down');
        }
        await this.waitForNotDisplayed(confirmTimeBtn, 5000);
    }

    async getApplyButtonLabel(): Promise<string> {
        await this.waitForDisplayed(this.applyButtonSelector, 5000);
        return (await $(this.applyButtonSelector).getAttribute('label')) || '';
    }

    async hasSecurityCheck60hWarning(): Promise<boolean> {
        const sel = this.byPredicate(
            'label CONTAINS "60" AND (label CONTAINS "перевір" OR label CONTAINS "безпек" OR label CONTAINS "год")'
        );
        return this.isDisplayed(sel, 3000);
    }

    async hasShiftStatusBadge(kind: 'confirmed' | 'pending' | 'queued' | 'security_check'): Promise<boolean> {
        const fragments: Record<typeof kind, string> = {
            confirmed: 'label CONTAINS "Підтверджено"',
            pending: 'label CONTAINS "Очікує підтвердження"',
            queued: 'label CONTAINS "В черзі"',
            security_check: 'label CONTAINS "Перевірка безпеки" OR label CONTAINS "Очікує перевірки"',
        };
        return this.isDisplayed(this.byPredicate(fragments[kind]), 3000);
    }

    async hasYourShiftLabel(expectedFragment: string): Promise<boolean> {
        const escaped = this.escapePredicate(expectedFragment);
        return this.isDisplayed(this.byPredicate(`label CONTAINS "Ваша зміна:" AND label CONTAINS "${escaped}"`), 5000);
    }
}
