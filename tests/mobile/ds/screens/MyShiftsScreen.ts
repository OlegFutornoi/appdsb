import allure from '@wdio/allure-reporter';
import { $, $$, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';
import {
    detectOrangeBadgeInRect,
    type OrangeBadgeCheckOptions,
    type OrangeBadgeSample,
    type ScreenRect,
} from '@shared/helpers/iosBadgeDetector.js';

export class MyShiftsScreen extends BaseScreen {
    private get plannedHeaderSelector(): string {
        return this.byAccessibilityId('Заплановані');
    }

    private get invitedTabSelector(): string {
        return this.byPredicate(
            'name CONTAINS "Запрошені" OR label CONTAINS "Запрошені" OR name BEGINSWITH "Пропозиції" OR label BEGINSWITH "Пропозиції"'
        );
    }

    private get acceptButtonsSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (name == "Прийняти" OR label == "Прийняти" OR name CONTAINS "Прийняти" OR label CONTAINS "Прийняти")'
        );
    }

    private get declineButtonsSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (name == "Відмовитися" OR label == "Відмовитися" OR name CONTAINS "Відмовитися" OR label CONTAINS "Відмовитися")'
        );
    }

    private get confirmModalButtonSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (name == "Підтвердити" OR label == "Підтвердити" OR name == "Так" OR label == "Так")'
        );
    }

    private get shiftTimeElementsSelector(): string {
        return this.byPredicate(
            '(name CONTAINS ":" OR label CONTAINS ":") AND (name CONTAINS "-" OR label CONTAINS "-" OR name CONTAINS "–" OR label CONTAINS "–")'
        );
    }

    private get shiftCheckboxSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeSwitch"');
    }

    private get declineScreenHeaderSelector(): string {
        return this.byPredicate(
            'name CONTAINS "Шкода, що ви відмовились" OR label CONTAINS "Шкода, що ви відмовились" OR name CONTAINS "Шкода, що ти відмовився" OR label CONTAINS "Шкода, що ти відмовився" OR name CONTAINS "Чому ти відмовився" OR label CONTAINS "Чому ти відмовився"'
        );
    }

    private get declineReasonInputSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeTextField" OR type == "XCUIElementTypeTextView"');
    }

    private get declineReasonChipSelector(): string {
        return this.byAccessibilityId('не актуально, вже працюю');
    }

    private get declineSendButtonSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND (name == "Надіслати" OR label == "Надіслати")');
    }

    private get declineSkipButtonSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND (name == "Пропустити" OR label == "Пропустити")');
    }

    private get respondButtonSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (name == "Відгукнутись" OR label == "Відгукнутись")'
        );
    }

    private get viewMyTasksButtonSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (label CONTAINS "Переглянути" OR label == "Зрозуміло" OR label == "Готово")'
        );
    }

    private get multiShiftPickerHeaderSelector(): string {
        return this.byPredicate(
            'name CONTAINS "Оберіть дату і час" OR label CONTAINS "Оберіть дату і час" OR name CONTAINS "Доступні зміни на вибір" OR label CONTAINS "Доступні зміни на вибір"'
        );
    }

    private get backButtonSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (name == "Назад" OR label == "Назад" OR name == "Back" OR label == "Back" OR name == "Закрити" OR label == "Закрити")'
        );
    }

    private byCategoryTitle(categoryTitle: string): string {
        const escaped = this.escapePredicate(categoryTitle);
        return this.byPredicate(`name CONTAINS "${escaped}" OR label CONTAINS "${escaped}"`);
    }

    private byCalendarInviteSlot(categoryTitle: string): string {
        const escaped = this.escapePredicate(categoryTitle);
        return this.byPredicate(
            `type == "XCUIElementTypeImage" AND (name CONTAINS "Обране для тебе" OR label CONTAINS "Обране для тебе") AND (name CONTAINS "${escaped}" OR label CONTAINS "${escaped}")`
        );
    }

    async waitForLoaded(timeout = 15000): Promise<void> {
        await allure.step('Wait for "Завдання" (My Shifts) screen to load', async () => {
            await this.waitForDisplayed(this.plannedHeaderSelector, timeout);
        });
    }

    async hasShiftCardDisplayed(titleFragment: string): Promise<boolean> {
        const escaped = this.escapePredicate(titleFragment);
        const selector = this.byPredicate(`label CONTAINS "${escaped}" OR name CONTAINS "${escaped}"`);
        return this.isDisplayed(selector, 8000);
    }

    async openShiftCard(titleFragment: string, maxScrolls = 4): Promise<boolean> {
        const escaped = this.escapePredicate(titleFragment);
        const selector = this.byPredicate(`label CONTAINS "${escaped}" OR name CONTAINS "${escaped}"`);
        return allure.step(`Open shift card "${titleFragment}" in "Завдання"`, async () => {
            for (let attempt = 0; attempt <= maxScrolls; attempt++) {
                if (await this.isDisplayed(selector, 3000)) {
                    await this.tap(selector, `Tap shift card "${titleFragment}"`);
                    return true;
                }
                if (attempt < maxScrolls) {
                    await this.swipe('up');
                }
            }
            return false;
        });
    }

    async selectPlannedTab(): Promise<void> {
        await allure.step('DS Tasks: Select "Заплановані" calendar tab', async () => {
            await this.waitForDisplayed(this.plannedHeaderSelector, 10000);
            await this.tap(this.plannedHeaderSelector);
        });
    }

    async scrollToCalendarInviteSlot(categoryTitle: string, maxScrolls = 4): Promise<boolean> {
        const selector = this.byCalendarInviteSlot(categoryTitle);
        for (let attempt = 0; attempt <= maxScrolls; attempt++) {
            if (await this.isDisplayed(selector, 3000)) {
                return true;
            }
            if (attempt < maxScrolls) {
                await this.swipe('up');
            }
        }
        return false;
    }

    async assertCalendarInviteSlotVisible(categoryTitle: string, timeout = 10000): Promise<void> {
        await allure.step(
            `DS Tasks: Assert "Обране для тебе" calendar slot for "${categoryTitle}" is visible in "Заплановані"`,
            async () => {
                const selector = this.byCalendarInviteSlot(categoryTitle);
                const found =
                    (await this.isDisplayed(selector, timeout)) ||
                    (await this.scrollToCalendarInviteSlot(categoryTitle));
                if (!found) {
                    throw new Error(
                        `Calendar invite slot ("Обране для тебе") for "${categoryTitle}" was not displayed in "Заплановані"`
                    );
                }
                if (!(await this.isDisplayed(this.acceptButtonsSelector, 5000))) {
                    throw new Error(`Missing "Прийняти" button on calendar invite slot for "${categoryTitle}"`);
                }
                if (!(await this.isDisplayed(this.declineButtonsSelector, 5000))) {
                    throw new Error(`Missing "Відмовитися" button on calendar invite slot for "${categoryTitle}"`);
                }
            }
        );
    }

    async assertCalendarInviteSlotAbsent(categoryTitle: string, timeout = 4000): Promise<void> {
        await allure.step(
            `DS Tasks: Assert "Обране для тебе" calendar slot for "${categoryTitle}" is absent from "Заплановані"`,
            async () => {
                const selector = this.byCalendarInviteSlot(categoryTitle);
                if (await this.isDisplayed(selector, timeout)) {
                    throw new Error(
                        `Calendar invite slot ("Обране для тебе") for "${categoryTitle}" remained visible after resolution`
                    );
                }
            }
        );
    }

    private async tapButtonNearestToSelector(
        anchorSelector: string,
        anchorDescription: string,
        buttonsSelector: string,
        label: string
    ): Promise<void> {
        const anchorEl = await $(anchorSelector);
        await anchorEl.waitForDisplayed({ timeout: 10000 });
        const anchorLoc = await anchorEl.getLocation();

        const candidates = await $$(buttonsSelector).getElements();
        let bestIndex = -1;
        let bestDeltaY = Number.POSITIVE_INFINITY;

        for (let i = 0; i < candidates.length; i++) {
            try {
                const candidate = candidates[i];
                if (!(await candidate.isDisplayed())) {
                    continue;
                }
                const loc = await candidate.getLocation();
                const deltaY = Math.abs(loc.y - anchorLoc.y);
                if (loc.y >= anchorLoc.y - 20 && deltaY < bestDeltaY) {
                    bestDeltaY = deltaY;
                    bestIndex = i;
                }
            } catch (err) {
                console.warn(
                    `[MyShiftsScreen] Skipping stale "${label}" candidate[${i}]:`,
                    err instanceof Error ? err.message : String(err)
                );
            }
        }

        if (bestIndex < 0) {
            throw new Error(`Could not locate visible "${label}" button near ${anchorDescription}`);
        }
        await candidates[bestIndex].click();
    }

    async tapAcceptOnCalendarSlot(categoryTitle: string): Promise<void> {
        await allure.step(`DS Tasks: Tap "Прийняти" on calendar invite slot "${categoryTitle}"`, async () => {
            await this.assertCalendarInviteSlotVisible(categoryTitle);
            await this.tapButtonNearestToSelector(
                this.byCalendarInviteSlot(categoryTitle),
                `calendar invite slot "${categoryTitle}"`,
                this.acceptButtonsSelector,
                'Прийняти'
            );
        });
    }

    async tapDeclineOnCalendarSlot(categoryTitle: string): Promise<void> {
        await allure.step(`DS Tasks: Tap "Відмовитися" on calendar invite slot "${categoryTitle}"`, async () => {
            await this.assertCalendarInviteSlotVisible(categoryTitle);
            await this.tapButtonNearestToSelector(
                this.byCalendarInviteSlot(categoryTitle),
                `calendar invite slot "${categoryTitle}"`,
                this.declineButtonsSelector,
                'Відмовитися'
            );
        });
    }

    async assertOffersTabCardHasNoInlineActionButtons(categoryTitle: string): Promise<void> {
        await allure.step(
            `DS Tasks: Assert "${categoryTitle}" card in "Пропозиції вам" has NO inline Accept/Decline buttons`,
            async () => {
                await this.assertOfferCardVisible(categoryTitle);
                if (await this.isDisplayed(this.acceptButtonsSelector, 2000)) {
                    throw new Error(
                        'DS Marketplace "Пропозиції вам" tab unexpectedly displayed inline "Прийняти" button'
                    );
                }
                if (await this.isDisplayed(this.declineButtonsSelector, 2000)) {
                    throw new Error(
                        'DS Marketplace "Пропозиції вам" tab unexpectedly displayed inline "Відмовитися" button'
                    );
                }
            }
        );
    }

    async openOfferCardDetailsFromOffersTab(categoryTitle: string): Promise<void> {
        await allure.step(`DS Tasks: Open "${categoryTitle}" card details from "Пропозиції вам" tab`, async () => {
            const selector = this.byCategoryTitle(categoryTitle);
            await this.waitForDisplayed(selector, 10000);
            await this.tap(selector, `Tap offer card "${categoryTitle}"`);
        });
    }

    async dismissMultiShiftPickerWithoutConfirming(): Promise<void> {
        await allure.step('DS Tasks: Dismiss multi-shift picker without confirming', async () => {
            if (await this.isDisplayed(this.backButtonSelector, 5000)) {
                await this.tap(this.backButtonSelector, 'Tap Back button to close multi-shift picker');
            } else {
                await driver.back();
            }
            await this.waitForLoaded(10000);
        });
    }

    async selectInvitedTab(): Promise<void> {
        await allure.step('DS Tasks: Select "Запрошені" / "Пропозиції вам" tab', async () => {
            if (!(await this.isDisplayed(this.invitedTabSelector, 10000))) {
                throw new Error('DS Tasks "Запрошені" / "Пропозиції вам" tab was not displayed');
            }
            await this.tap(this.invitedTabSelector);
        });
    }

    private get tasksBottomTabSelector(): string {
        return this.byAccessibilityId('Завдання\nЗавдання\nЗавдання');
    }

    private get tasksBottomTabFallbackSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label CONTAINS "Завдання"');
    }

    async hasTasksTabBadge(options: OrangeBadgeCheckOptions = {}): Promise<OrangeBadgeSample> {
        return allure.step('DS Tasks: Check orange pulsing badge on bottom "Завдання" tab', async () => {
            const primary = await $(this.tasksBottomTabSelector);
            const target = (await primary.isDisplayed().catch(() => false))
                ? primary
                : await $(this.tasksBottomTabFallbackSelector);
            await target.waitForDisplayed({ timeout: 10_000 });
            const loc = await target.getLocation();
            const size = await target.getSize();
            return detectOrangeBadgeInRect({ x: loc.x, y: loc.y, width: size.width, height: size.height }, options);
        });
    }

    async getInvitedTabRect(): Promise<ScreenRect> {
        const el = await $(this.invitedTabSelector);
        await el.waitForDisplayed({ timeout: 10000 });
        const location = await el.getLocation();
        const size = await el.getSize();
        return { x: location.x, y: location.y, width: size.width, height: size.height };
    }

    async hasInvitedTabBadge(options: OrangeBadgeCheckOptions = {}): Promise<OrangeBadgeSample> {
        return allure.step('DS Tasks: Check orange pulsing badge on "Запрошені" tab', async () => {
            const rect = await this.getInvitedTabRect();
            return detectOrangeBadgeInRect(rect, options);
        });
    }

    async assertOfferCardVisible(categoryTitle: string, timeout = 10000): Promise<void> {
        await allure.step(`DS Tasks: Assert invited card "${categoryTitle}" is visible`, async () => {
            if (!(await this.isDisplayed(this.byCategoryTitle(categoryTitle), timeout))) {
                throw new Error(`Invited card "${categoryTitle}" was not displayed in "Запрошені" tab`);
            }
        });
    }

    private async tapButtonNearestToCategory(
        categoryTitle: string,
        buttonsSelector: string,
        label: string
    ): Promise<void> {
        const categoryEl = await $(this.byCategoryTitle(categoryTitle));
        await categoryEl.waitForDisplayed({ timeout: 10000 });
        const categoryLoc = await categoryEl.getLocation();

        const candidates = await $$(buttonsSelector).getElements();
        let bestIndex = -1;
        let bestDeltaY = Number.POSITIVE_INFINITY;

        for (let i = 0; i < candidates.length; i++) {
            try {
                const candidate = candidates[i];
                if (!(await candidate.isDisplayed())) {
                    continue;
                }
                const loc = await candidate.getLocation();
                const deltaY = Math.abs(loc.y - categoryLoc.y);
                if (loc.y >= categoryLoc.y - 20 && deltaY < bestDeltaY) {
                    bestDeltaY = deltaY;
                    bestIndex = i;
                }
            } catch (err) {
                console.warn(
                    `[MyShiftsScreen] Skipping stale "${label}" candidate[${i}]:`,
                    err instanceof Error ? err.message : String(err)
                );
            }
        }

        if (bestIndex < 0) {
            throw new Error(`Could not locate visible "${label}" button on invite card "${categoryTitle}"`);
        }
        await candidates[bestIndex].click();
    }

    async tapAcceptOnInviteCard(categoryTitle: string): Promise<void> {
        await allure.step(`DS Tasks: Tap "Прийняти" on invite card "${categoryTitle}"`, async () => {
            await this.tapButtonNearestToCategory(categoryTitle, this.acceptButtonsSelector, 'Прийняти');
        });
    }

    async tapDeclineOnInviteCard(categoryTitle: string): Promise<void> {
        await allure.step(`DS Tasks: Tap "Відмовитися" on invite card "${categoryTitle}"`, async () => {
            await this.tapButtonNearestToCategory(categoryTitle, this.declineButtonsSelector, 'Відмовитися');
        });
    }

    async dismissPostConfirmIfPresent(): Promise<void> {
        if (await this.isDisplayed(this.viewMyTasksButtonSelector, 5000)) {
            await this.tap(this.viewMyTasksButtonSelector, 'Dismiss confirmation screen');
            await this.waitForLoaded(10_000);
            return;
        }
        if (await this.isDisplayed(this.plannedHeaderSelector, 2000)) {
            return;
        }
    }

    async completeDeclineFlow(reasonText?: string): Promise<void> {
        await allure.step('DS Tasks: Complete decline reason screen', async () => {
            if (await this.isDisplayed(this.declineScreenHeaderSelector, 6000)) {
                if (reasonText) {
                    if (await this.isDisplayed(this.declineReasonInputSelector, 3000)) {
                        await this.type(this.declineReasonInputSelector, reasonText, 'Enter decline reason');
                        await this.tap(this.declineScreenHeaderSelector, 'Dismiss keyboard').catch(() => undefined);
                    }
                    await this.tap(this.declineSendButtonSelector, 'Tap "Надіслати"');
                } else if (await this.isDisplayed(this.declineReasonChipSelector, 2500)) {
                    await this.tap(this.declineReasonChipSelector, 'Select quick decline reason chip');
                    await this.tap(this.declineSendButtonSelector, 'Tap "Надіслати"');
                } else {
                    await this.tap(this.declineSkipButtonSelector, 'Tap "Пропустити"');
                }
                return;
            }
            if (await this.isDisplayed(this.confirmModalButtonSelector, 3000)) {
                await this.tap(this.confirmModalButtonSelector, 'Confirm decline modal');
            }
        });
    }

    async isMultiShiftPickerVisible(timeout = 8000): Promise<boolean> {
        try {
            await driver.waitUntil(
                async () => {
                    if (await this.isDisplayed(this.multiShiftPickerHeaderSelector, 800)) {
                        return true;
                    }
                    if (await this.isDisplayed(this.shiftCheckboxSelector, 800)) {
                        return true;
                    }
                    const timeItems = await $$(this.shiftTimeElementsSelector).getElements();
                    let visibleCount = 0;
                    for (const item of timeItems) {
                        try {
                            if (await item.isDisplayed()) {
                                visibleCount += 1;
                            }
                        } catch (err) {
                            console.warn(
                                '[MyShiftsScreen] Skipping stale shift time item:',
                                err instanceof Error ? err.message : String(err)
                            );
                        }
                    }
                    return visibleCount >= 2 && (await this.isDisplayed(this.acceptButtonsSelector, 1000));
                },
                { timeout, interval: 400 }
            );
            return true;
        } catch {
            return false;
        }
    }

    async selectShiftAndConfirmInDetails(shiftIndex = 0): Promise<void> {
        await allure.step(`DS Tasks: Select shift #${shiftIndex + 1} in multi-shift details and confirm`, async () => {
            const switches = await $$(this.shiftCheckboxSelector).getElements();
            const visibleSwitches: number[] = [];
            for (let i = 0; i < switches.length; i++) {
                try {
                    if (await switches[i].isDisplayed()) {
                        visibleSwitches.push(i);
                    }
                } catch (err) {
                    console.warn(
                        `[MyShiftsScreen] Skipping stale shift switch[${i}]:`,
                        err instanceof Error ? err.message : String(err)
                    );
                }
            }

            if (visibleSwitches.length > shiftIndex) {
                await switches[visibleSwitches[shiftIndex]].click();
            } else {
                const timeItems = await $$(this.shiftTimeElementsSelector).getElements();
                const visibleTimes: number[] = [];
                for (let i = 0; i < timeItems.length; i++) {
                    try {
                        if (await timeItems[i].isDisplayed()) {
                            visibleTimes.push(i);
                        }
                    } catch (err) {
                        console.warn(
                            `[MyShiftsScreen] Skipping stale shift timeItem[${i}]:`,
                            err instanceof Error ? err.message : String(err)
                        );
                    }
                }
                if (visibleTimes.length <= shiftIndex) {
                    throw new Error(
                        `Multi-shift details screen did not render shift option #${shiftIndex + 1} (found ${visibleTimes.length})`
                    );
                }
                await timeItems[visibleTimes[shiftIndex]].click();
            }

            if (await this.isDisplayed(this.respondButtonSelector, 3000)) {
                await this.tap(this.respondButtonSelector, 'Tap "Відгукнутись" CTA in multi-shift details');
                await this.dismissPostConfirmIfPresent();
                return;
            }
            if (await this.isDisplayed(this.confirmModalButtonSelector, 3000)) {
                await this.tap(this.confirmModalButtonSelector, 'Tap confirm CTA in multi-shift details');
                await this.dismissPostConfirmIfPresent();
                return;
            }
            if (await this.isDisplayed(this.acceptButtonsSelector, 5000)) {
                await this.tap(this.acceptButtonsSelector, 'Tap "Прийняти" CTA in multi-shift details');
                await this.dismissPostConfirmIfPresent();
                return;
            }
            throw new Error(
                'Multi-shift details screen did not display a confirm ("Відгукнутись" / "Підтвердити" / "Прийняти") button'
            );
        });
    }

    async selectDayAndShiftAndConfirmInDetails(dayOfMonth: number, shiftIndex = 0): Promise<void> {
        await allure.step(
            `DS Tasks: Select day ${dayOfMonth}, shift #${shiftIndex + 1} in details and confirm`,
            async () => {
                const dayStr = this.escapePredicate(String(dayOfMonth));
                const dayButtonSelector = this.byPredicate(
                    `name == "${dayStr}" OR label == "${dayStr}" OR name ENDSWITH "\\n${dayStr}" OR label ENDSWITH "\\n${dayStr}"`
                );
                if (await this.isDisplayed(dayButtonSelector, 4000)) {
                    const dayEl = await $(dayButtonSelector);
                    const dayLoc = await dayEl.getLocation();
                    const daySize = await dayEl.getSize();
                    await driver.execute('mobile: tap', {
                        x: Math.round(dayLoc.x + daySize.width / 2),
                        y: Math.round(dayLoc.y + daySize.height * 0.72),
                    });
                }
                await this.selectShiftAndConfirmInDetails(shiftIndex);
            }
        );
    }
}
