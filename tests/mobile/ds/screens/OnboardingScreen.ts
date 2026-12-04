import allure from '@wdio/allure-reporter';
import { $, $$, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

export interface HandledSystemAlert {
    text: string;
    buttons: string[];
    clickedButton: string;
}

/**
 * Page Object for До Справи (DS) first-launch onboarding carousel,
 * iOS system permission alerts, and SERP interactive coach-mark tour (1/5..5/5).
 */
export class OnboardingScreen extends BaseScreen {
    private get testFlightContinueSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (label == "Продовжити" OR label == "Continue" OR label == "Почати тестування" OR label == "Start Testing")'
        );
    }

    private get chooseYourselfSlideSelector(): string {
        return this.byPredicate('label CONTAINS "Тут обираєте ви, а не вас!"');
    }

    private get workNearYouSlideSelector(): string {
        return this.byPredicate('label CONTAINS "Робота поруч із вами"');
    }

    private get timeUnderControlSlideSelector(): string {
        return this.byPredicate('label CONTAINS "Час під вашим контролем"');
    }

    private get adsConsentTitleSelector(): string {
        return this.byPredicate('label CONTAINS "реклам"');
    }

    private get confirmAdsButtonSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND (label == "Підтвердити" OR name == "Підтвердити")'
        );
    }

    private get nextButtonSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND (label == "Далі" OR name == "Далі")');
    }

    private get backButtonSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND (label == "Назад" OR name == "Назад")');
    }

    private get understoodButtonSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND (label == "Зрозуміло" OR name == "Зрозуміло")');
    }

    private get addressTooltipCardSelector(): string {
        return this.byPredicate('label CONTAINS "Введіть свою адресу"');
    }

    private get enableGeolocationButtonSelector(): string {
        return this.byAccessibilityId('Увімкнути геолокацію');
    }

    private tourCounterSelector(step: number, total = 5): string {
        return this.byAccessibilityId(`${step}/${total}`);
    }

    private tourTitleSelector(title: string): string {
        const escaped = this.escapePredicate(title);
        return this.byPredicate(
            `type == "XCUIElementTypeStaticText" AND (label == "${escaped}" OR name == "${escaped}")`
        );
    }

    async isChooseYourselfDisplayed(timeout = 8000): Promise<boolean> {
        return this.isDisplayed(this.chooseYourselfSlideSelector, timeout);
    }

    async isWorkNearYouDisplayed(timeout = 6000): Promise<boolean> {
        return this.isDisplayed(this.workNearYouSlideSelector, timeout);
    }

    async isTimeUnderControlDisplayed(timeout = 6000): Promise<boolean> {
        return this.isDisplayed(this.timeUnderControlSlideSelector, timeout);
    }

    async isNextButtonDisplayed(timeout = 3000): Promise<boolean> {
        return this.isDisplayed(this.nextButtonSelector, timeout);
    }

    async isBackButtonDisplayed(timeout = 2000): Promise<boolean> {
        return this.isDisplayed(this.backButtonSelector, timeout);
    }

    async isTourStepDisplayed(
        step: number,
        expectedTitle: string,
        timeout = 8000,
        total = 5,
        requireTitleVisible = true
    ): Promise<boolean> {
        const hasCounter = await this.isDisplayed(this.tourCounterSelector(step, total), timeout);
        if (!hasCounter) {
            return false;
        }
        if (!requireTitleVisible) {
            return (
                (await this.isDisplayed(this.nextButtonSelector, 2000)) ||
                (await this.isDisplayed(this.understoodButtonSelector, 1500))
            );
        }
        return this.isDisplayed(this.tourTitleSelector(expectedTitle), 2500);
    }

    async isAddressTooltipDisplayed(timeout = 5000): Promise<boolean> {
        const hasCard = await this.isDisplayed(this.addressTooltipCardSelector, timeout);
        if (!hasCard) {
            return false;
        }
        return this.isDisplayed(this.enableGeolocationButtonSelector, 2500);
    }

    async dismissTestFlightPromptsIfPresent(): Promise<number> {
        return allure.step('Dismiss TestFlight "What to Test" / beta feedback prompts if present', async () => {
            let dismissed = 0;
            for (let attempt = 0; attempt < 3; attempt++) {
                if (await this.isDisplayed(this.testFlightContinueSelector, 2500)) {
                    await this.tap(this.testFlightContinueSelector, 'Tap TestFlight "Продовжити"');
                    dismissed += 1;
                    continue;
                }
                if (await this.isDisplayed(this.chooseYourselfSlideSelector, 1500)) {
                    return dismissed;
                }
                break;
            }
            return dismissed;
        });
    }

    async waitForOnboardingStart(timeout = 15000): Promise<void> {
        await allure.step('Wait for first onboarding slide "Тут обираєте ви, а не вас!"', async () => {
            await this.waitForDisplayed(this.chooseYourselfSlideSelector, timeout);
            await this.waitForDisplayed(this.nextButtonSelector, 5000);
        });
    }

    /**
     * Idempotent: passes the full first-launch flow (3 carousel slides + system alerts + ads consent/ATT +
     * 5-step coach-mark tour) ONLY if onboarding is currently shown. Returns `false` when already completed.
     */
    async completeIfPresent(): Promise<boolean> {
        await this.dismissTestFlightPromptsIfPresent();
        if (!(await this.isChooseYourselfDisplayed(3000))) {
            return false;
        }
        return allure.step('Onboarding detected: pass carousel, system alerts and coach-mark tour', async () => {
            const allowButtons = ['Дозволити', 'Allow', 'Під час використання додатка', 'Allow While Using App'];
            for (let slide = 0; slide < 3; slide++) {
                await this.tapNext(`Onboarding slide ${slide + 1}`);
                await this.handleSystemAlertIfPresent(allowButtons, 3000);
            }
            await this.handleAdsConsentAndAttIfPresent();
            if (await this.isAddressTooltipDisplayed(1500)) {
                await this.closeAddressTooltip();
            }
            for (let step = 0; step < 5; step++) {
                if (await this.isDisplayed(this.understoodButtonSelector, 2500)) {
                    await this.tapUnderstood(`Tour step ${step + 1}`);
                    break;
                }
                if (!(await this.isDisplayed(this.nextButtonSelector, 2500))) {
                    break;
                }
                await this.tapNext(`Tour step ${step + 1}`);
            }
            if (await this.isAddressTooltipDisplayed(1500)) {
                await this.closeAddressTooltip();
            }
            return true;
        });
    }

    async tapNext(stepLabel: string): Promise<void> {
        await this.tap(this.nextButtonSelector, `Tap "Далі" on "${stepLabel}"`);
    }

    async tapBack(stepLabel: string): Promise<void> {
        await this.tap(this.backButtonSelector, `Tap "Назад" on "${stepLabel}"`);
    }

    async tapUnderstood(stepLabel: string): Promise<void> {
        await this.tap(this.understoodButtonSelector, `Tap "Зрозуміло" on "${stepLabel}"`);
    }

    /**
     * Accepts or reads a native iOS SpringBoard system alert if one appears within `waitMs`.
     */
    async handleSystemAlertIfPresent(preferredButtons: string[], waitMs = 3500): Promise<HandledSystemAlert | null> {
        let detectedText: string | null = null;
        try {
            await driver.waitUntil(
                async () => {
                    try {
                        const txt = await driver.getAlertText();
                        if (txt) {
                            detectedText = txt;
                            return true;
                        }
                    } catch {
                        // No modal alert currently open
                        return false;
                    }
                    return false;
                },
                { timeout: waitMs, interval: 600 }
            );
        } catch {
            return null;
        }

        if (!detectedText) {
            return null;
        }

        let buttons: string[] = [];
        try {
            const rawButtons: unknown = await driver.execute('mobile: alert', { action: 'getButtons' });
            buttons = Array.isArray(rawButtons) ? rawButtons.filter((b): b is string => typeof b === 'string') : [];
        } catch {
            buttons = [];
        }

        const matched = preferredButtons.find((btn) => buttons.includes(btn));
        const clickedButton = matched ?? buttons[0] ?? 'accept';
        await allure.step(`Accept iOS system alert with "${clickedButton}"`, async () => {
            if (matched) {
                await driver.execute('mobile: alert', { action: 'accept', buttonLabel: matched });
            } else {
                await driver.acceptAlert();
            }
        });

        return { text: detectedText, buttons, clickedButton };
    }

    async handleAdsConsentAndAttIfPresent(): Promise<{
        adsConsentShown: boolean;
        attAlert: HandledSystemAlert | null;
    }> {
        const adsShown = await this.isDisplayed(this.adsConsentTitleSelector, 1500);
        if (!adsShown) {
            return { adsConsentShown: false, attAlert: null };
        }
        if (await this.isDisplayed(this.confirmAdsButtonSelector, 2000)) {
            await this.tap(this.confirmAdsButtonSelector, 'Tap "Підтвердити" on ads consent screen');
        }
        const attAlert = await this.handleSystemAlertIfPresent(['Дозволити', 'Allow'], 4000);
        return { adsConsentShown: true, attAlert };
    }

    async closeAddressTooltip(): Promise<void> {
        await allure.step('Close "Введіть свою адресу" coach mark via its close (×) button', async () => {
            const card = await $(this.addressTooltipCardSelector);
            const cardLoc = await card.getLocation();
            const cardSize = await card.getSize();

            const visibleButtons = await $$(this.byPredicate('type == "XCUIElementTypeButton" AND visible == true'));
            for (const btn of visibleButtons) {
                try {
                    const loc = await btn.getLocation();
                    const size = await btn.getSize();
                    const label = await btn.getAttribute('label');
                    const isInsideCard =
                        loc.x >= cardLoc.x + cardSize.width * 0.7 &&
                        loc.x <= cardLoc.x + cardSize.width &&
                        loc.y >= cardLoc.y &&
                        loc.y <= cardLoc.y + cardSize.height * 0.5 &&
                        size.width <= 60 &&
                        label !== 'Увімкнути геолокацію';
                    if (isInsideCard) {
                        await btn.click();
                        await this.waitForNotDisplayed(this.addressTooltipCardSelector, 5000);
                        return;
                    }
                } catch {
                    // Ignore transient element read errors
                    continue;
                }
            }
            throw new Error('Could not locate close (×) button inside "Введіть свою адресу" coach mark');
        });
    }
}
