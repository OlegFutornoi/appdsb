import allure from '@wdio/allure-reporter';
import { $, $$, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

export class HomeScreen extends BaseScreen {
    private get loginCtaSelector(): string {
        return this.byAccessibilityId('Увійдіть, щоб подавати заявки');
    }

    private get authenticatedBannerSelector(): string {
        return this.byPredicate('label CONTAINS "Завдання поруч. До Справи!"');
    }

    private get profileTabSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label CONTAINS "Профіль"');
    }

    private get searchTabSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label CONTAINS "Пошук"');
    }

    private get tasksTabSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label CONTAINS "Завдання"');
    }

    private get shiftTabSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label CONTAINS "Зміна"');
    }

    private get firstChooseShiftButtonSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label == "Обрати зміну" AND visible == true');
    }

    private get mapCanvasSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND label == "Карти Google"');
    }

    /**
     * Home is "ready" in ANY feed mode (List/SERP or Map) and ANY auth state:
     * guest CTA, authenticated banner, Google Map canvas, or the main tab bar (Search + Profile).
     */
    private async isHomeReady(): Promise<boolean> {
        // Sequential checks prevent concurrent WDA HTTP contention on single-threaded iOS sessions
        if (await this.isDisplayed(this.loginCtaSelector, 500)) return true;
        if (await this.isDisplayed(this.authenticatedBannerSelector, 500)) return true;
        if (await this.isDisplayed(this.mapCanvasSelector, 500)) return true;
        return (
            (await this.isDisplayed(this.searchTabSelector, 500)) &&
            (await this.isDisplayed(this.profileTabSelector, 500))
        );
    }

    async waitForLoaded(timeout = 20000): Promise<void> {
        await allure.step('Wait for DS Home screen to load (List or Map)', async () => {
            await driver.waitUntil(() => this.isHomeReady(), {
                timeout,
                interval: 500,
                timeoutMsg: 'DS Home screen (List or Map) did not become ready in time',
            });
        });
    }

    /** Blue "list" FAB on the Map view: unlabeled Button (no name/label); the geolocation FAB below it is the 2nd such button. */
    private get mapToListButtonSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND visible == 1 AND label == nil');
    }

    /** If the feed opened in Map view, tap the blue list button and wait for the List (SERP) view. */
    async switchToListIfMap(): Promise<void> {
        if (!(await this.isMapViewDisplayed(1500))) {
            return;
        }
        await allure.step('Feed is in Map view -> tap list button', async () => {
            await this.tap(this.mapToListButtonSelector, 'Tap blue "list" button on Map');
            await driver.waitUntil(async () => !(await this.isMapViewDisplayed(500)), {
                timeout: 10000,
                timeoutMsg: 'Map view did not switch to List after tapping the list button',
            });
        });
    }

    async isMapViewDisplayed(timeout = 1500): Promise<boolean> {
        return this.isDisplayed(this.mapCanvasSelector, timeout);
    }

    /**
     * Waits for the Search feed to load in EITHER List (SERP) or Map view
     * (depending on A/B variant or geolocation state) and returns the active mode.
     */
    async waitForFeedLoaded(timeout = 20000): Promise<'serp' | 'map'> {
        return allure.step('Wait for DS Search feed (List or Map) to load', async (): Promise<'serp' | 'map'> => {
            let detected: 'serp' | 'map' = 'serp';
            await driver.waitUntil(
                async () => {
                    if (await this.isDisplayed(this.loginCtaSelector, 500)) {
                        detected = 'serp';
                        return true;
                    }
                    if (await this.isDisplayed(this.authenticatedBannerSelector, 500)) {
                        detected = 'serp';
                        return true;
                    }
                    if (await this.isDisplayed(this.mapCanvasSelector, 500)) {
                        detected = 'map';
                        return true;
                    }
                    return false;
                },
                {
                    timeout,
                    interval: 500,
                    timeoutMsg: 'DS Search feed did not reach List (SERP) or Map view in time',
                }
            );
            return detected;
        });
    }

    async dismissOnboardingIfPresent(): Promise<void> {
        await allure.step('Dismiss TestFlight / onboarding screens if shown', async () => {
            const buttons = [
                this.byPredicate('label == "Продовжити" OR label == "Continue"'),
                this.byPredicate('label == "Почати тестування" OR label == "Start Testing"'),
                this.byAccessibilityId('Далі'),
                this.byAccessibilityId('Почати'),
            ];

            for (let attempt = 0; attempt < 6; attempt++) {
                if (
                    (await this.isDisplayed(this.loginCtaSelector, 500)) ||
                    (await this.isDisplayed(this.authenticatedBannerSelector, 500))
                ) {
                    return;
                }

                let tapped = false;
                for (const selector of buttons) {
                    if (await this.isDisplayed(selector, 800)) {
                        await this.tap(selector);
                        tapped = true;
                        break;
                    }
                }
                if (!tapped) {
                    return;
                }
            }
        });
    }

    /**
     * Race guest CTA vs authenticated banner in a single polling loop so both states resolve in ~0.5-1.5s
     * instead of waiting out a long negative timeout.
     */
    async detectAuthState(timeout = 10000): Promise<'guest' | 'authenticated'> {
        let state: 'guest' | 'authenticated' = 'authenticated';
        await driver
            .waitUntil(
                async () => {
                    if (await this.isDisplayed(this.loginCtaSelector, 400)) {
                        state = 'guest';
                        return true;
                    }
                    if (await this.isDisplayed(this.authenticatedBannerSelector, 400)) {
                        state = 'authenticated';
                        return true;
                    }
                    return false;
                },
                { timeout, interval: 400 }
            )
            .catch(() => {
                // Neither guest CTA nor banner appeared within timeout -> treat as authenticated (needs Profile check)
                state = 'authenticated';
            });
        return state;
    }

    async isGuest(timeout = 2500): Promise<boolean> {
        return this.isDisplayed(this.loginCtaSelector, timeout);
    }

    async isAuthenticated(): Promise<boolean> {
        if (await this.isDisplayed(this.loginCtaSelector, 1500)) return false;
        return this.isHomeReady();
    }

    async openLoginModal(): Promise<void> {
        await this.tap(this.loginCtaSelector, 'Tap "Увійдіть, щоб подавати заявки"');
    }

    async openProfileTab(): Promise<void> {
        await this.tap(this.profileTabSelector, 'Open "Профіль" tab');
    }

    async openSearchTab(): Promise<void> {
        await this.tap(this.searchTabSelector, 'Open "Пошук" tab');
    }

    async openTasksTab(): Promise<void> {
        await this.tap(this.tasksTabSelector, 'Open "Завдання" tab');
    }

    async openShiftTab(): Promise<void> {
        await this.tap(this.shiftTabSelector, 'Open "Зміна" tab');
    }

    async switchToMap(): Promise<void> {
        await allure.step('Switch Search feed from SERP list to Map view', async () => {
            const win = await driver.getWindowRect();
            const candidates = await $$(this.byPredicate('type == "XCUIElementTypeButton" AND visible == true'));
            for (const btn of candidates) {
                try {
                    const loc = await btn.getLocation();
                    const size = await btn.getSize();
                    if (
                        loc.x > win.width - 90 &&
                        loc.y > win.height - 200 &&
                        loc.y < win.height - 110 &&
                        size.width <= 60
                    ) {
                        await btn.click();
                        await this.waitForDisplayed(this.mapCanvasSelector, 8000);
                        return;
                    }
                } catch {
                    // Ignore transient WDA element reads
                    continue;
                }
            }
            throw new Error('Could not locate Map view toggle button on DS Home SERP screen');
        });
    }

    async switchToSerp(): Promise<void> {
        await allure.step('Switch Search feed from Map view back to SERP list', async () => {
            const win = await driver.getWindowRect();
            const candidates = await $$(this.byPredicate('type == "XCUIElementTypeButton" AND visible == true'));
            for (const btn of candidates) {
                try {
                    const loc = await btn.getLocation();
                    const size = await btn.getSize();
                    if (
                        loc.x > win.width - 90 &&
                        loc.y > win.height - 280 &&
                        loc.y < win.height - 110 &&
                        size.width <= 60
                    ) {
                        await btn.click();
                        await this.waitForLoaded(10000);
                        return;
                    }
                } catch {
                    // Ignore transient WDA element reads
                    continue;
                }
            }
            throw new Error('Could not locate SERP list toggle button on DS Map screen');
        });
    }

    async openFirstVisibleVacancy(): Promise<void> {
        await this.tap(this.firstChooseShiftButtonSelector, 'Open first visible vacancy via "Обрати зміну"');
    }

    async openVacancyByTitleFragment(fragment: string, maxScrolls = 5, secondaryFragment?: string): Promise<void> {
        const escaped = this.escapePredicate(fragment);
        const selector = secondaryFragment
            ? this.byPredicate(
                  `(label CONTAINS "${escaped}" OR name CONTAINS "${escaped}") AND (label CONTAINS "${this.escapePredicate(secondaryFragment)}" OR name CONTAINS "${this.escapePredicate(secondaryFragment)}")`
              )
            : this.byPredicate(`label CONTAINS "${escaped}" OR name CONTAINS "${escaped}"`);
        const desc = secondaryFragment ? `"${fragment}" + "${secondaryFragment}"` : `"${fragment}"`;
        await allure.step(`Find and open vacancy containing ${desc}`, async () => {
            const win = await driver.getWindowRect();
            const safeBottomY = win.height - 105;

            for (let attempt = 0; attempt <= maxScrolls; attempt++) {
                if (await this.isDisplayed(selector, 3500)) {
                    let card = await $(selector);
                    let loc = await card.getLocation();
                    let size = await card.getSize();

                    // If card + its "Обрати зміну" button below it would be clipped by the bottom tab bar, scroll up slightly
                    if (loc.y + size.height + 90 > safeBottomY) {
                        await this.swipe('up');
                        card = await $(selector);
                        loc = await card.getLocation();
                        size = await card.getSize();
                    }

                    // Pick the first visible "Обрати зміну" button belonging to this card (inside or right below its text block)
                    const chooseButtons = await $$(
                        this.byPredicate(
                            'type == "XCUIElementTypeButton" AND label == "Обрати зміну" AND visible == true'
                        )
                    );
                    const matchingButtons: Array<{ el: WebdriverIO.Element; y: number }> = [];
                    for (const btn of chooseButtons) {
                        try {
                            const bLoc = await btn.getLocation();
                            if (bLoc.y >= loc.y - 10 && bLoc.y <= loc.y + size.height + 220) {
                                matchingButtons.push({ el: btn, y: bLoc.y });
                            }
                        } catch {
                            // Skip stale elements if the SERP list re-rendered mid-iteration
                            continue;
                        }
                    }
                    if (matchingButtons.length > 0) {
                        matchingButtons.sort((a, b) => a.y - b.y);
                        await matchingButtons[0].el.click();
                        return;
                    }

                    // Fallback: tap the card itself
                    await card.click();
                    return;
                }
                if (attempt < maxScrolls) {
                    await this.swipe('up');
                }
            }
            throw new Error(`Vacancy containing ${desc} not found in DS Search feed after ${maxScrolls} scrolls`);
        });
    }
}
