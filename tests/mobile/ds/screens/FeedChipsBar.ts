import allure from '@wdio/allure-reporter';
import { $, $$, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

export interface ObservedFeedChip {
    title: string;
    enabled: boolean;
}

export class FeedChipsBar extends BaseScreen {
    private chipSelector(title: string): string {
        const escaped = this.escapePredicate(title);
        return this.byPredicate(`type == "XCUIElementTypeButton" AND label == "${escaped}"`);
    }

    private visibleChipSelector(title: string): string {
        const escaped = this.escapePredicate(title);
        return this.byPredicate(`type == "XCUIElementTypeButton" AND label == "${escaped}" AND visible == true`);
    }

    private get devToolsTitleSelector(): string {
        return this.byAccessibilityId('Dev Tools');
    }

    private get devToolsBackdropSelector(): string {
        return this.byAccessibilityId('Маскувальний фон');
    }

    private get addressTooltipSelector(): string {
        return this.byPredicate('label CONTAINS "Введіть свою адресу"');
    }

    private get unlabeledButtonSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label == nil');
    }

    private get emptyStateSelector(): string {
        return this.byPredicate('label CONTAINS "Результатів не знайдено"');
    }

    private get chooseShiftButtonSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label == "Обрати зміну" AND visible == true');
    }

    private get specializationFieldSelector(): string {
        return this.byAccessibilityId('Спеціалізація...');
    }

    private get sortPopoverCloseSelector(): string {
        return this.byAccessibilityId('Закрити');
    }

    private get sortByStartSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeStaticText" AND label == "Початок"');
    }

    private get sortByRewardSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeStaticText" AND label == "Винагорода"');
    }

    private get subscriptionTextSelector(): string {
        return this.byPredicate('label CONTAINS "Підписатись" OR label CONTAINS "Підписка"');
    }

    private get loadingIndicatorSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeActivityIndicator" AND visible == true');
    }

    /** Dismisses transient Dev Tools sheet or address tooltip if present on the Search screen. */
    async dismissTransientOverlays(): Promise<void> {
        await allure.step('Dismiss transient Dev Tools / address tooltip overlays if shown', async () => {
            if (await this.isDisplayed(this.devToolsTitleSelector, 600)) {
                if (await this.isDisplayed(this.devToolsBackdropSelector, 800)) {
                    await this.tap(this.devToolsBackdropSelector, 'Close Dev Tools sheet');
                }
            }
            if (await this.isDisplayed(this.sortByStartSelector, 400)) {
                if (await this.isDisplayed(this.sortPopoverCloseSelector, 600)) {
                    await this.tap(this.sortPopoverCloseSelector, 'Close sort popover');
                }
            }
            if (await this.isDisplayed(this.addressTooltipSelector, 600)) {
                if (await this.isDisplayed(this.unlabeledButtonSelector, 800)) {
                    await this.tap(this.unlabeledButtonSelector, 'Close address tooltip');
                }
            }
        });
    }

    async waitForVisible(firstChipTitle: string, timeout = 12000): Promise<void> {
        await allure.step(`Wait for feed chip "${firstChipTitle}" to be visible`, async () => {
            await this.waitForDisplayed(this.visibleChipSelector(firstChipTitle), timeout);
        });
    }

    private anyChipVisibleSelector(titles: readonly string[]): string {
        const labelChecks = titles.map((t) => `label == "${this.escapePredicate(t)}"`).join(' OR ');
        return this.byPredicate(`type == "XCUIElementTypeButton" AND visible == true AND (${labelChecks})`);
    }

    /** Waits until ANY chip from `knownTitles` is visible (single WDA predicate, fast & scroll-offset agnostic). */
    async waitForAnyChipVisible(knownTitles: readonly string[], timeout = 12000): Promise<void> {
        await allure.step('Wait for feed quick-filter chips bar to be visible', async () => {
            const selector = this.anyChipVisibleSelector(knownTitles);
            if (await this.isDisplayed(selector, 3500)) {
                return;
            }
            // If the list was left scrolled down from an interrupted run, scroll back up to reveal the chip bar
            await this.scrollFeedUp();
            await this.waitForDisplayed(selector, timeout);
        });
    }

    /** Returns true only when the chip's tap center is safely within the horizontal viewport. */
    private async isChipTapTargetInViewport(title: string): Promise<boolean> {
        const el = await $(this.visibleChipSelector(title));
        if (!(await el.isDisplayed().catch(() => false))) {
            return false;
        }
        const win = await driver.getWindowRect();
        const loc = await el.getLocation();
        const size = await el.getSize();
        const centerX = loc.x + size.width / 2;
        return size.width > 0 && centerX >= 20 && centerX <= win.width - 20;
    }

    async isChipVisible(title: string, timeout = 1200): Promise<boolean> {
        return this.isDisplayed(this.visibleChipSelector(title), timeout);
    }

    async isAnyChipVisible(titles: readonly string[], timeout = 800): Promise<boolean> {
        return this.isDisplayed(this.anyChipVisibleSelector(titles), timeout);
    }

    async isChipSelected(title: string): Promise<boolean> {
        const selector = this.chipSelector(title);
        const el = await $(selector);
        const size = await el.getSize().catch(() => ({ width: 0, height: 0 }));
        if (size.width <= 0) {
            return false;
        }
        const value = await el.getAttribute('value').catch(() => null);
        return value === '1';
    }

    async isChipEnabled(title: string): Promise<boolean> {
        const el = await $(this.chipSelector(title));
        await el.waitForExist({ timeout: 5000 });
        return el.isEnabled();
    }

    async waitForChipSelectedState(title: string, expectedSelected: boolean, timeout = 6000): Promise<void> {
        await allure.step(`Wait for chip "${title}" selected state to be ${String(expectedSelected)}`, async () => {
            await driver.waitUntil(async () => (await this.isChipSelected(title)) === expectedSelected, {
                timeout,
                interval: 250,
                timeoutMsg: `Chip "${title}" did not reach selected=${String(expectedSelected)} within ${timeout}ms`,
            });
        });
    }

    /** Resolves the Y coordinate of the horizontal chip bar from any currently visible chip. */
    private async resolveChipBarY(knownTitles: readonly string[]): Promise<number> {
        for (const title of knownTitles) {
            const el = await $(this.visibleChipSelector(title));
            if (await el.isDisplayed().catch(() => false)) {
                const loc = await el.getLocation();
                const size = await el.getSize();
                return Math.round(loc.y + size.height / 2);
            }
        }
        throw new Error('Could not determine feed chip bar Y coordinate: no visible chip found');
    }

    private async swipeChipBar(direction: 'left' | 'right', barY: number): Promise<void> {
        const win = await driver.getWindowRect();
        const fromX = direction === 'left' ? Math.round(win.width * 0.72) : Math.round(win.width * 0.25);
        const toX = direction === 'left' ? Math.round(win.width * 0.22) : Math.round(win.width * 0.8);
        // Slower duration (0.7s) prevents Flutter horizontal ListView flick inertia that swallows the next tap
        await driver.execute('mobile: dragFromToForDuration', {
            duration: 0.7,
            fromX,
            fromY: barY,
            toX,
            toY: barY,
        });
    }

    /** Waits until a visible chip's X coordinate stops moving (scroll inertia settled). */
    private async waitForChipPositionStable(title: string, timeout = 3000): Promise<void> {
        let lastX: number | null = null;
        await driver.waitUntil(
            async () => {
                const el = await $(this.visibleChipSelector(title));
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

    /** Scrolls the horizontal chip bar back to the leftmost chip. */
    async scrollToStart(firstChipTitle: string, knownTitles: readonly string[], maxSwipes = 6): Promise<void> {
        await allure.step(`Scroll feed chip bar back to "${firstChipTitle}"`, async () => {
            for (let i = 0; i < maxSwipes; i++) {
                if (await this.isChipTapTargetInViewport(firstChipTitle)) {
                    const el = await $(this.visibleChipSelector(firstChipTitle));
                    const loc = await el.getLocation();
                    if (loc.x >= 8) {
                        return;
                    }
                }
                const barY = await this.resolveChipBarY(knownTitles);
                await this.swipeChipBar('right', barY);
            }
        });
    }

    /** Scrolls horizontally until the target chip's tap center is safely inside the viewport. */
    async scrollToChip(title: string, knownTitles: readonly string[], maxSwipes = 6): Promise<void> {
        await allure.step(`Scroll feed chip bar to "${title}"`, async () => {
            if (await this.isChipTapTargetInViewport(title)) {
                return;
            }
            const barY = await this.resolveChipBarY(knownTitles);
            for (let i = 0; i < maxSwipes; i++) {
                await this.swipeChipBar('left', barY);
                if (await this.isChipTapTargetInViewport(title)) {
                    return;
                }
            }
            for (let i = 0; i < maxSwipes; i++) {
                await this.swipeChipBar('right', barY);
                if (await this.isChipTapTargetInViewport(title)) {
                    return;
                }
            }
            throw new Error(`Feed chip "${title}" was not brought into tappable viewport after horizontal scrolling`);
        });
    }

    /**
     * Sweeps the chip bar from start to end, recording visible chips in visual left-to-right order
     * along with their native `enabled` state.
     */
    async collectAllChipsInOrder(expectedTitles: readonly string[]): Promise<ObservedFeedChip[]> {
        return allure.step('Sweep horizontal chip bar and collect all chips in order', async () => {
            const firstTitle = expectedTitles[0];
            await this.scrollToStart(firstTitle, expectedTitles);

            const observed: ObservedFeedChip[] = [];
            const seen = new Set<string>();
            const barY = await this.resolveChipBarY(expectedTitles);

            const recordVisibleChips = async (): Promise<void> => {
                const visibleBatch: Array<{ title: string; x: number; enabled: boolean }> = [];
                for (const title of expectedTitles) {
                    if (seen.has(title)) continue;
                    const el = await $(this.visibleChipSelector(title));
                    if (await el.isDisplayed().catch(() => false)) {
                        const loc = await el.getLocation();
                        const enabled = await el.isEnabled();
                        visibleBatch.push({ title, x: loc.x, enabled });
                    }
                }
                visibleBatch.sort((a, b) => a.x - b.x);
                for (const item of visibleBatch) {
                    seen.add(item.title);
                    observed.push({ title: item.title, enabled: item.enabled });
                }
            };

            await recordVisibleChips();
            for (let swipeIdx = 0; swipeIdx < 8 && seen.size < expectedTitles.length; swipeIdx++) {
                await this.swipeChipBar('left', barY);
                await recordVisibleChips();
            }

            await this.scrollToStart(firstTitle, expectedTitles);
            return observed;
        });
    }

    async tapChip(title: string, knownTitles: readonly string[]): Promise<void> {
        await allure.step(`Tap feed chip "${title}"`, async () => {
            await this.scrollToChip(title, knownTitles);
            await this.tap(this.visibleChipSelector(title), `Tap chip "${title}"`);
        });
    }

    /** Selects or deselects a chip and waits for its native selected (`value="1"`) state to match. */
    async setChipSelected(title: string, shouldBeSelected: boolean, knownTitles: readonly string[]): Promise<void> {
        await allure.step(`Set feed chip "${title}" selected=${String(shouldBeSelected)}`, async () => {
            await this.scrollToChip(title, knownTitles);
            await this.waitForChipPositionStable(title);
            const currentlySelected = await this.isChipSelected(title);
            if (currentlySelected === shouldBeSelected) {
                return;
            }
            const el = await $(this.visibleChipSelector(title));
            const loc = await el.getLocation();
            const size = await el.getSize();
            await driver.execute('mobile: tap', {
                x: Math.round(loc.x + size.width / 2),
                y: Math.round(loc.y + size.height / 2),
            });
            await this.waitForChipSelectedState(title, shouldBeSelected);
        });
    }

    /** Deselects any currently selected chips from the provided list (scrolls each into view before checking). */
    async clearSelectedChips(titlesToClear: readonly string[], knownTitles: readonly string[]): Promise<void> {
        await allure.step('Clear selected feed chips', async () => {
            for (const title of titlesToClear) {
                await this.scrollToChip(title, knownTitles);
                if (await this.isChipSelected(title)) {
                    await this.setChipSelected(title, false, knownTitles);
                }
            }
        });
    }

    /** Waits until at least one active vacancy card ("Обрати зміну") is visible in the feed. */
    async waitForFeedResults(timeout = 15000): Promise<void> {
        await allure.step('Wait for active vacancy cards to appear in feed', async () => {
            await this.waitForDisplayed(this.chooseShiftButtonSelector, timeout);
        });
    }

    /** Waits until feed loading finishes and either vacancy cards or the empty state is displayed. */
    async waitForFeedSettled(timeout = 15000): Promise<'results' | 'empty'> {
        return allure.step('Wait for feed results or empty state to settle', async (): Promise<'results' | 'empty'> => {
            let outcome: 'results' | 'empty' = 'results';
            await driver.waitUntil(
                async () => {
                    if (await this.isDisplayed(this.loadingIndicatorSelector, 250)) {
                        return false;
                    }
                    if (await this.isDisplayed(this.emptyStateSelector, 300)) {
                        outcome = 'empty';
                        return true;
                    }
                    if (await this.isDisplayed(this.chooseShiftButtonSelector, 300)) {
                        outcome = 'results';
                        return true;
                    }
                    return false;
                },
                {
                    timeout,
                    interval: 350,
                    timeoutMsg: 'Feed did not settle to vacancy cards or empty state in time',
                }
            );
            return outcome;
        });
    }

    async isEmptyStateDisplayed(timeout = 2000): Promise<boolean> {
        return this.isDisplayed(this.emptyStateSelector, timeout);
    }

    async hasVacancyCardMatching(fragment: string, timeout = 3500, secondaryFragment?: string): Promise<boolean> {
        const escaped = this.escapePredicate(fragment);
        const selector = secondaryFragment
            ? this.byPredicate(
                  `(label CONTAINS "${escaped}" OR name CONTAINS "${escaped}") AND (label CONTAINS "${this.escapePredicate(secondaryFragment)}" OR name CONTAINS "${this.escapePredicate(secondaryFragment)}") AND visible == true`
              )
            : this.byPredicate(`(label CONTAINS "${escaped}" OR name CONTAINS "${escaped}") AND visible == true`);
        return this.isDisplayed(selector, timeout);
    }

    async isSubscriptionUiVisible(timeout = 800): Promise<boolean> {
        return this.isDisplayed(this.subscriptionTextSelector, timeout);
    }

    async scrollFeedDown(): Promise<void> {
        await allure.step('Scroll feed list down to collapse quick filter chips', async () => {
            const win = await driver.getWindowRect();
            await driver.execute('mobile: dragFromToForDuration', {
                duration: 0.4,
                fromX: Math.round(win.width * 0.5),
                fromY: Math.round(win.height * 0.72),
                toX: Math.round(win.width * 0.5),
                toY: Math.round(win.height * 0.22),
            });
        });
    }

    async scrollFeedUp(): Promise<void> {
        await allure.step('Scroll feed list back up to restore quick filter chips', async () => {
            const win = await driver.getWindowRect();
            await driver.execute('mobile: dragFromToForDuration', {
                duration: 0.4,
                fromX: Math.round(win.width * 0.5),
                fromY: Math.round(win.height * 0.3),
                toX: Math.round(win.width * 0.5),
                toY: Math.round(win.height * 0.8),
            });
        });
    }

    /** Switches feed sorting ("Початок" or "Винагорода") via the sort button next to the search bar. */
    async selectSortOrder(option: 'Початок' | 'Винагорода'): Promise<void> {
        await allure.step(`Select feed sort order "${option}"`, async () => {
            const specEl = await $(this.specializationFieldSelector);
            await specEl.waitForDisplayed({ timeout: 8000 });
            const win = await driver.getWindowRect();
            const specLoc = await specEl.getLocation();

            const buttons = await $$(this.byPredicate('type == "XCUIElementTypeButton" AND visible == true'));
            let tapped = false;
            for (const btn of buttons) {
                try {
                    const loc = await btn.getLocation();
                    const size = await btn.getSize();
                    if (Math.abs(loc.y - specLoc.y) < 25 && loc.x > win.width - 90 && size.width <= 60) {
                        await btn.click();
                        tapped = true;
                        break;
                    }
                } catch {
                    continue;
                }
            }
            if (!tapped) {
                throw new Error('Could not locate sort/filter icon button next to "Спеціалізація..."');
            }

            const targetSelector = option === 'Початок' ? this.sortByStartSelector : this.sortByRewardSelector;
            await this.tap(targetSelector, `Tap sort option "${option}"`);
            if (await this.isDisplayed(this.sortByStartSelector, 600)) {
                if (await this.isDisplayed(this.sortPopoverCloseSelector, 600)) {
                    await this.tap(this.sortPopoverCloseSelector, 'Dismiss sort popover after selection');
                }
            }
        });
    }
}
