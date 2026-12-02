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
 * highlighted CRM invite slot cards (`Обране для тебе`), and multi-shift selection screen.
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

    private get confirmModalButtonSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (name == "Підтвердити" OR label == "Підтвердити" OR name == "Так" OR label == "Так")'
        );
    }

    private get freeDayTextSelector(): string {
        return this.byPredicate('name CONTAINS "Вільний день" OR label CONTAINS "Вільний день"');
    }

    private get shiftTimeElementsSelector(): string {
        return this.byPredicate(
            '(name CONTAINS ":" OR label CONTAINS ":") AND (name CONTAINS "-" OR label CONTAINS "-" OR name CONTAINS "–" OR label CONTAINS "–")'
        );
    }

    private get shiftCheckboxSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeSwitch"');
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
            `DSB Tasks: Assert invited offer card "${categoryTitle}" is visible in "Пропозиції вам"`,
            async () => {
                const hasCard = await this.isDisplayed(this.byCategoryTitle(categoryTitle), timeout);
                if (!hasCard) {
                    throw new Error(`Invited offer card "${categoryTitle}" was not displayed in "Пропозиції вам" tab`);
                }
            }
        );
    }

    async getOffersSegmentRect(): Promise<ScreenRect> {
        const el = await $(this.offersSegmentSelector);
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
            throw new Error(`Could not locate visible "${label}" button on calendar invite card "${categoryTitle}"`);
        }

        await candidates[bestIndex].click();
    }

    async tapAcceptOnCalendarSlot(categoryTitle: string): Promise<void> {
        await allure.step(`DSB Tasks: Tap "Прийняти" on calendar invite slot "${categoryTitle}"`, async () => {
            await this.tapButtonNearestToCategory(categoryTitle, this.acceptButtonsSelector, 'Прийняти');
        });
    }

    async tapDeclineOnCalendarSlot(categoryTitle: string): Promise<void> {
        await allure.step(`DSB Tasks: Tap "Відмовитися" on calendar invite slot "${categoryTitle}"`, async () => {
            await this.tapButtonNearestToCategory(categoryTitle, this.declineButtonsSelector, 'Відмовитися');

            if (await this.isDisplayed(this.confirmModalButtonSelector, 3000)) {
                await this.tap(this.confirmModalButtonSelector, 'Confirm decline modal');
            }
        });
    }

    async isMultiShiftPickerVisible(timeout = 8000): Promise<boolean> {
        try {
            await driver.waitUntil(
                async () => {
                    if (await this.isDisplayed(this.shiftCheckboxSelector, 1000)) {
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
                                '[DsbTasksScreen] Skipping stale shift time item during picker check:',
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
        await allure.step(`DSB Tasks: Select shift #${shiftIndex + 1} in multi-shift details and confirm`, async () => {
            const switches = await $$(this.shiftCheckboxSelector).getElements();
            const visibleSwitches: number[] = [];
            for (let i = 0; i < switches.length; i++) {
                try {
                    if (await switches[i].isDisplayed()) {
                        visibleSwitches.push(i);
                    }
                } catch (err) {
                    console.warn(
                        `[DsbTasksScreen] Skipping stale shift switch[${i}]:`,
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
                            `[DsbTasksScreen] Skipping stale shift timeItem[${i}]:`,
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

            if (await this.isDisplayed(this.confirmModalButtonSelector, 3000)) {
                await this.tap(this.confirmModalButtonSelector, 'Tap confirm CTA in multi-shift details');
                return;
            }
            if (await this.isDisplayed(this.acceptButtonsSelector, 5000)) {
                await this.tap(this.acceptButtonsSelector, 'Tap "Прийняти" CTA in multi-shift details');
                return;
            }
            throw new Error('Multi-shift details screen did not display a confirm ("Підтвердити" / "Прийняти") button');
        });
    }
}
