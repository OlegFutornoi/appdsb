import allure from '@wdio/allure-reporter';
import { $, $$, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';
import {
    detectOrangeBadgeInRect,
    type OrangeBadgeCheckOptions,
    type OrangeBadgeSample,
    type ScreenRect,
} from '@shared/helpers/iosBadgeDetector.js';

/**
 * DSB (`ua.com.dospravy.business.app`) "Завдання" screen:
 * `Заплановані` calendar view, `Пропозиції вам` segment control,
 * invite cards with `Відмовитися` & `Прийняти`, multi-shift selection screen (`Оберіть дату і час змін/и`),
 * and decline reason screen (`Шкода, що ви відмовились`).
 */
export class DsbTasksScreen extends BaseScreen {
    private get plannedSegmentSelector(): string {
        return this.byPredicate('name CONTAINS "Заплановані" OR label CONTAINS "Заплановані"');
    }

    private get offersSegmentSelector(): string {
        return this.byPredicate('name BEGINSWITH "Пропозиції" OR label BEGINSWITH "Пропозиції"');
    }

    private get chosenForYouBadgeSelector(): string {
        return this.byPredicate('name CONTAINS "Обране для тебе" OR label CONTAINS "Обране для тебе"');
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

    private get freeDayTextSelector(): string {
        return this.byPredicate('name CONTAINS "Вільний день" OR label CONTAINS "Вільний день"');
    }

    private get multiShiftPickerHeaderSelector(): string {
        return this.byPredicate(
            'name CONTAINS "Оберіть дату і час" OR label CONTAINS "Оберіть дату і час" OR name CONTAINS "Доступні зміни на вибір" OR label CONTAINS "Доступні зміни на вибір"'
        );
    }

    private get respondButtonSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (name == "Відгукнутись" OR label == "Відгукнутись")'
        );
    }

    private get shiftTimeButtonSelector(): string {
        return this.byPredicate(
            '(label CONTAINS ":" OR name CONTAINS ":") AND (label CONTAINS "-" OR name CONTAINS "-" OR label CONTAINS "–" OR name CONTAINS "–")'
        );
    }

    private get successConfirmHeaderSelector(): string {
        return this.byPredicate('label CONTAINS "успішно" OR label CONTAINS "Заявку" OR label CONTAINS "Підтверджено"');
    }

    private get viewMyTasksButtonSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (label CONTAINS "Переглянути" OR label == "Зрозуміло" OR label == "Готово")'
        );
    }

    private get backButtonSelector(): string {
        return this.byAccessibilityId('Назад');
    }

    private get declineScreenHeaderSelector(): string {
        return this.byPredicate(
            'name CONTAINS "Шкода, що ви відмовились" OR label CONTAINS "Шкода, що ви відмовились"'
        );
    }

    private get declineReasonInputSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeTextField"');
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

    private get shiftTimeElementsSelector(): string {
        return this.byPredicate(
            '(name CONTAINS ":" OR label CONTAINS ":") AND (name CONTAINS "-" OR label CONTAINS "-" OR name CONTAINS "–" OR label CONTAINS "–")'
        );
    }

    private byCategoryTitle(categoryTitle: string): string {
        const escaped = this.escapePredicate(categoryTitle);
        return this.byPredicate(`name CONTAINS "${escaped}" OR label CONTAINS "${escaped}"`);
    }

    async waitForLoaded(timeout = 15000): Promise<void> {
        await allure.step('DSB Tasks: Wait for "Заплановані" and "Пропозиції вам" segments', async () => {
            await this.waitForDisplayed(this.plannedSegmentSelector, timeout);
            await this.waitForDisplayed(this.offersSegmentSelector, timeout);
        });
    }

    async selectPlannedSegment(): Promise<void> {
        await allure.step('DSB Tasks: Select "Заплановані" segment', async () => {
            if (!(await this.isDisplayed(this.plannedSegmentSelector, 10000))) {
                throw new Error('DSB Tasks "Заплановані" segment was not displayed');
            }
            await this.tap(this.plannedSegmentSelector);
        });
    }

    async selectOffersSegment(): Promise<void> {
        await allure.step('DSB Tasks: Select "Пропозиції вам" segment', async () => {
            if (!(await this.isDisplayed(this.offersSegmentSelector, 10000))) {
                throw new Error('DSB Tasks "Пропозиції вам" segment was not displayed');
            }
            await this.tap(this.offersSegmentSelector);
        });
    }

    async assertOfferCardVisible(categoryTitle: string, timeout = 10000): Promise<void> {
        await allure.step(
            `DSB Tasks: Assert invited offer card "${categoryTitle}" with "Відмовитися" & "Прийняти" is visible in "Пропозиції вам"`,
            async () => {
                if (!(await this.isDisplayed(this.byCategoryTitle(categoryTitle), timeout))) {
                    throw new Error(`Invited offer card "${categoryTitle}" was not displayed in "Пропозиції вам" tab`);
                }
                if (!(await this.isDisplayed(this.acceptButtonsSelector, 5000))) {
                    throw new Error(`Missing "Прийняти" button on offer card "${categoryTitle}" in "Пропозиції вам"`);
                }
                if (!(await this.isDisplayed(this.declineButtonsSelector, 5000))) {
                    throw new Error(
                        `Missing "Відмовитися" button on offer card "${categoryTitle}" in "Пропозиції вам"`
                    );
                }
            }
        );
    }

    async getOffersSegmentRect(): Promise<ScreenRect> {
        const el = await $(this.offersSegmentSelector);
        await el.waitForDisplayed({ timeout: 10000 });
        const location = await el.getLocation();
        const size = await el.getSize();
        return { x: location.x, y: location.y, width: size.width, height: size.height };
    }

    async hasOffersSegmentInviteBadge(options: OrangeBadgeCheckOptions = {}): Promise<OrangeBadgeSample> {
        return allure.step('DSB Tasks: Check orange pulsing invite dot on "Пропозиції вам" segment', async () => {
            const rect = await this.getOffersSegmentRect();
            return detectOrangeBadgeInRect(rect, options);
        });
    }

    async selectCalendarDay(dayOfMonth: number): Promise<void> {
        const dayStr = this.escapePredicate(String(dayOfMonth));
        const daySelector = this.byPredicate(
            `(name CONTAINS "\\n${dayStr}\\n" OR label CONTAINS "\\n${dayStr}\\n" OR name ENDSWITH "\\n${dayStr}" OR label ENDSWITH "\\n${dayStr}" OR name ENDSWITH " ${dayStr}" OR label ENDSWITH " ${dayStr}" OR name == "${dayStr}" OR label == "${dayStr}")`
        );

        await allure.step(`DSB Tasks: Select calendar day ${dayOfMonth} in "Заплановані"`, async () => {
            if (!(await this.isDisplayed(daySelector, 10000))) {
                throw new Error(`Calendar day chip "${dayOfMonth}" was not displayed in DSB "Заплановані" strip`);
            }
            await this.tap(daySelector);
        });
    }

    async assertCalendarInviteSlotVisible(categoryTitle: string, timeout = 12000): Promise<void> {
        await allure.step(`DSB Tasks: Assert calendar invite slot visible for "${categoryTitle}"`, async () => {
            const categorySelector = this.byCategoryTitle(categoryTitle);

            const hasCategory = await this.isDisplayed(categorySelector, timeout);
            if (!hasCategory) {
                const sawFreeDay = await this.isDisplayed(this.freeDayTextSelector, 1500);
                throw new Error(
                    sawFreeDay
                        ? `BUG (Redmine #23537): "Заплановані" calendar showed "Вільний день" instead of highlighted CRM invite slot for "${categoryTitle}"`
                        : `Highlighted CRM invite slot for "${categoryTitle}" was not rendered in "Заплановані" calendar`
                );
            }

            if (!(await this.isDisplayed(this.chosenForYouBadgeSelector, 5000))) {
                throw new Error(
                    `Missing purple badge "Обране для тебе" on calendar invite slot for "${categoryTitle}"`
                );
            }
            if (!(await this.isDisplayed(this.acceptButtonsSelector, 5000))) {
                throw new Error(`Missing "Прийняти" button on calendar invite slot for "${categoryTitle}"`);
            }
            if (!(await this.isDisplayed(this.declineButtonsSelector, 5000))) {
                throw new Error(`Missing "Відмовитися" button on calendar invite slot for "${categoryTitle}"`);
            }
            if (!(await this.isDisplayed(this.shiftTimeElementsSelector, 5000))) {
                throw new Error(`Missing shift time range on calendar invite slot for "${categoryTitle}"`);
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
                    `[DsbTasksScreen] Skipping stale "${label}" candidate[${i}]:`,
                    err instanceof Error ? err.message : String(err)
                );
            }
        }

        if (bestIndex < 0) {
            throw new Error(`Could not locate visible "${label}" button on invite card "${categoryTitle}"`);
        }

        await candidates[bestIndex].click();
    }

    async tapAcceptOnCalendarSlot(categoryTitle: string): Promise<void> {
        await allure.step(`DSB Tasks: Tap "Прийняти" on "${categoryTitle}"`, async () => {
            await this.tapButtonNearestToCategory(categoryTitle, this.acceptButtonsSelector, 'Прийняти');
        });
    }

    async tapDeclineOnCard(categoryTitle: string): Promise<void> {
        await allure.step(`DSB Tasks: Tap "Відмовитися" on "${categoryTitle}"`, async () => {
            await this.tapButtonNearestToCategory(categoryTitle, this.declineButtonsSelector, 'Відмовитися');
        });
    }

    async isMultiShiftPickerVisible(timeout = 8000): Promise<boolean> {
        try {
            await driver.waitUntil(
                async () => {
                    const hasHeader = await this.isDisplayed(this.multiShiftPickerHeaderSelector, 800);
                    const hasRespond = await this.isDisplayed(this.respondButtonSelector, 800);
                    return hasHeader && hasRespond;
                },
                { timeout, interval: 400 }
            );
            return true;
        } catch {
            return false;
        }
    }

    async selectDayAndShiftAndConfirmInDetails(dayOfMonth: number, shiftIndex = 0): Promise<void> {
        await allure.step(
            `DSB Tasks: Select day ${dayOfMonth}, shift #${shiftIndex + 1} in details and tap "Відгукнутись"`,
            async () => {
                const dayStr = this.escapePredicate(String(dayOfMonth));
                const dayButtonSelector = this.byPredicate(
                    `name == "${dayStr}" OR label == "${dayStr}" OR name ENDSWITH "\\n${dayStr}" OR label ENDSWITH "\\n${dayStr}"`
                );
                await this.waitForDisplayed(dayButtonSelector, 8000);
                const dayEl = await $(dayButtonSelector);
                const dayLoc = await dayEl.getLocation();
                const daySize = await dayEl.getSize();
                await driver.execute('mobile: tap', {
                    x: Math.round(dayLoc.x + daySize.width / 2),
                    y: Math.round(dayLoc.y + daySize.height * 0.72),
                });

                await this.waitForDisplayed(this.shiftTimeButtonSelector, 8000);
                const timeButtons = await $$(this.shiftTimeButtonSelector).getElements();
                const visibleTimes: number[] = [];
                for (let i = 0; i < timeButtons.length; i++) {
                    try {
                        if (await timeButtons[i].isDisplayed()) {
                            visibleTimes.push(i);
                        }
                    } catch (err) {
                        console.warn(
                            `[DsbTasksScreen] Skipping stale shift time button[${i}]:`,
                            err instanceof Error ? err.message : String(err)
                        );
                    }
                }
                if (visibleTimes.length <= shiftIndex) {
                    throw new Error(
                        `Multi-shift details did not render shift time button #${shiftIndex + 1} (found ${visibleTimes.length})`
                    );
                }
                await timeButtons[visibleTimes[shiftIndex]].click();

                await this.tap(this.respondButtonSelector, 'Tap "Відгукнутись"');
                await this.dismissPostConfirmIfPresent();
            }
        );
    }

    async dismissPostConfirmIfPresent(): Promise<void> {
        if (await this.isDisplayed(this.plannedSegmentSelector, 1500)) {
            return;
        }
        if (await this.isDisplayed(this.viewMyTasksButtonSelector, 4000)) {
            await this.tap(this.viewMyTasksButtonSelector, 'Dismiss confirmation screen');
            return;
        }
        if (
            (await this.isDisplayed(this.successConfirmHeaderSelector, 2000)) &&
            (await this.isDisplayed(this.backButtonSelector, 2000))
        ) {
            await this.tap(this.backButtonSelector, 'Navigate back from confirmation');
        }
    }

    async completeDeclineFlow(reasonText?: string): Promise<void> {
        await allure.step('DSB Tasks: Complete "Шкода, що ви відмовились" decline screen', async () => {
            await this.waitForDisplayed(this.declineScreenHeaderSelector, 10000);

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
        });
    }
}
