import allure from '@wdio/allure-reporter';
import { $, $$, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

/**
 * DSB (`ua.com.dospravy.business.app`) iOS onboarding, phone + OTP authentication,
 * and post-login overlay dismissal screen object.
 */
export class DsbLoginScreen extends BaseScreen {
    private get phoneInputSelector(): string {
        return this.byAccessibilityId('XX XXX XX XX');
    }

    private get phoneInputFallbackSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeTextField" AND (name CONTAINS "XX" OR value CONTAINS "XX")');
    }

    private get consentSwitchSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeSwitch"');
    }

    private get continueButtonSelector(): string {
        return this.byAccessibilityId('Далі');
    }

    private get startButtonSelector(): string {
        return this.byAccessibilityId('Почати');
    }

    private get otpInputSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeTextField"');
    }

    private get pinLaterButtonSelector(): string {
        return this.byAccessibilityId('Пізніше');
    }

    private get cancelButtonSelector(): string {
        return this.byAccessibilityId('Скасувати');
    }

    private get chooseSpecializationSelector(): string {
        return this.byPredicate(
            'type == "XCUIElementTypeButton" AND label BEGINSWITH "Обрати" AND NOT (label BEGINSWITH "Обрати змін")'
        );
    }

    private get understoodButtonSelector(): string {
        return this.byAccessibilityId('Зрозуміло');
    }

    private get skipButtonSelector(): string {
        return this.byAccessibilityId('Пропустити');
    }

    private normalizeLocalUaDigits(phone: string): string {
        const digitsOnly = phone.replace(/\D/g, '');
        if (digitsOnly.startsWith('380') && digitsOnly.length === 12) {
            return digitsOnly.slice(3);
        }
        if (digitsOnly.startsWith('0') && digitsOnly.length === 10) {
            return digitsOnly.slice(1);
        }
        if (digitsOnly.length === 9) {
            return digitsOnly;
        }
        throw new Error(`Unsupported Ukrainian phone format for DSB login: "${phone}"`);
    }

    private async typeDigitsOnKeypadOrField(digits: string, fieldSelector: string): Promise<void> {
        const field = await $(fieldSelector);
        await field.waitForDisplayed({ timeout: 10000 });
        await field.click();

        const keyboardShown = await driver.isKeyboardShown().catch(() => false);
        if (keyboardShown && (await this.isDisplayed(this.byAccessibilityId(digits[0]), 1500))) {
            for (const digit of digits) {
                await this.tap(this.byAccessibilityId(digit), undefined, 5000);
            }
            return;
        }

        await field.setValue(digits);
    }

    async dismissOnboardingIfPresent(): Promise<void> {
        await allure.step('DSB: Dismiss onboarding slides if present', async () => {
            for (let attempt = 0; attempt < 6; attempt++) {
                if (
                    (await this.isDisplayed(this.phoneInputSelector, 1200)) ||
                    (await this.isDisplayed(this.phoneInputFallbackSelector, 800))
                ) {
                    return;
                }
                if (await this.isDisplayed(this.startButtonSelector, 1200)) {
                    await this.tap(this.startButtonSelector);
                    continue;
                }
                if (await this.isDisplayed(this.continueButtonSelector, 1200)) {
                    await this.tap(this.continueButtonSelector);
                    continue;
                }
                return;
            }
        });
    }

    private async selectForaHead(): Promise<void> {
        await allure.step('DSB: Select Fora Head on the company picker', async () => {
            const heading = this.byAccessibilityId('Оберіть компанію');
            await this.waitForDisplayed(heading);
            await this.tap(this.byAccessibilityId('F\nFora Head'), 'Select Fora Head');
            await this.tap(this.byAccessibilityId('Увійти'), 'Enter the selected company');
            await this.waitForNotDisplayed(heading);
        });
    }

    async dismissPostLoginOverlays(): Promise<void> {
        await allure.step('DSB: Dismiss post-login PIN, specialization, and coach-mark overlays', async () => {
            for (let attempt = 0; attempt < 10; attempt++) {
                if (await this.isDisplayed(this.byAccessibilityId('Оберіть компанію'), 1000)) {
                    await this.selectForaHead();
                    continue;
                }
                const locationPrompt = this.byAccessibilityId('Увімкнути геолокацію');
                if (await this.isDisplayed(locationPrompt, 800)) {
                    const closeButtons = await $$(
                        this.byPredicate(
                            'type == "XCUIElementTypeButton" AND visible == 1 AND (name == nil OR name == "")'
                        )
                    );
                    if ((await closeButtons.length) !== 1)
                        throw new Error('Expected one visible close button on the address hint');
                    await closeButtons[0].click();
                    await this.waitForNotDisplayed(locationPrompt);
                    continue;
                }
                if (
                    await this.isDisplayed(
                        this.byPredicate('type == "XCUIElementTypeButton" AND label BEGINSWITH "Завдання"'),
                        500
                    )
                )
                    return;
                if (await this.isDisplayed(this.phoneInputSelector, 400)) return;
                if (
                    (await this.isDisplayed(this.byPredicate('type == "XCUIElementTypeAlert"'), 500)) &&
                    (await this.acceptAlertIfPresent())
                ) {
                    continue;
                }
                if (await this.isDisplayed(this.pinLaterButtonSelector, 1500)) {
                    await this.tap(this.pinLaterButtonSelector);
                    continue;
                }
                if (await this.isDisplayed(this.cancelButtonSelector, 800)) {
                    await this.tap(this.cancelButtonSelector);
                    continue;
                }
                if (await this.isDisplayed(this.chooseSpecializationSelector, 1000)) {
                    await this.tap(this.chooseSpecializationSelector);
                    continue;
                }
                if (await this.isDisplayed(this.understoodButtonSelector, 1000)) {
                    await this.tap(this.understoodButtonSelector);
                    continue;
                }
                if (await this.isDisplayed(this.skipButtonSelector, 800)) {
                    await this.tap(this.skipButtonSelector);
                    continue;
                }
                const onLoginForm =
                    (await this.isDisplayed(this.phoneInputSelector, 400)) ||
                    (await this.isDisplayed(this.otpInputSelector, 400));
                if (!onLoginForm && (await this.isDisplayed(this.continueButtonSelector, 800))) {
                    await this.tap(this.continueButtonSelector);
                    continue;
                }
                return;
            }
        });
    }

    async loginWithPhoneAndOtp(phone: string, otp: string): Promise<void> {
        const localDigits = this.normalizeLocalUaDigits(phone);

        await this.dismissOnboardingIfPresent();

        await allure.step('DSB: Enter contractor phone number and consent', async () => {
            const resolvedPhoneSelector = (await this.isDisplayed(this.phoneInputSelector, 5000))
                ? this.phoneInputSelector
                : this.phoneInputFallbackSelector;

            if (!(await this.isDisplayed(resolvedPhoneSelector, 5000))) {
                throw new Error('DSB phone input field (~XX XXX XX XX) was not displayed on login screen');
            }

            await this.typeDigitsOnKeypadOrField(localDigits, resolvedPhoneSelector);

            if (await this.isDisplayed(this.consentSwitchSelector, 3000)) {
                const consentSwitch = await $(this.consentSwitchSelector);
                const currentVal = await consentSwitch.getAttribute('value').catch(() => '0');
                if (currentVal !== '1' && currentVal !== 'true') {
                    const loc = await consentSwitch.getLocation();
                    const size = await consentSwitch.getSize();
                    if (size.width > 60) {
                        // Wide switch/label row: tap the checkbox square on the left, not the "Політика конфіденційності" link
                        const tapX = Math.round(loc.x + 18);
                        const tapY = Math.round(loc.y + size.height / 2);
                        await driver.execute('mobile: tap', { x: tapX, y: tapY });
                    } else {
                        await consentSwitch.click();
                    }
                }
            }

            if (!(await this.isDisplayed(this.continueButtonSelector, 2000))) {
                const win = await driver.getWindowSize();
                await driver.execute('mobile: tap', {
                    x: Math.round(win.width / 2),
                    y: Math.round(win.height * 0.15),
                });
            }
            if (!(await this.isDisplayed(this.continueButtonSelector, 5000))) {
                throw new Error('DSB "Далі" button was not displayed after entering phone number');
            }
            await this.tap(this.continueButtonSelector, 'Tap "Далі" to request OTP');
        });

        await allure.step('DSB: Enter OTP code', async () => {
            if (!(await this.isDisplayed(this.otpInputSelector, 15000))) {
                throw new Error('DSB OTP input field (XCUIElementTypeTextField) did not appear after tapping "Далі"');
            }
            await this.typeDigitsOnKeypadOrField(otp, this.otpInputSelector);

            // DSB submits the last digit automatically. The old button can still be visible during navigation.
            await this.waitForNotDisplayed(this.otpInputSelector, 15000);
        });

        await this.dismissPostLoginOverlays();
    }

    async ensureLoggedIn(phone: string, otp: string, isHomeVisible: () => Promise<boolean>): Promise<void> {
        if (await isHomeVisible()) {
            return;
        }
        await this.dismissPostLoginOverlays();
        if (await isHomeVisible()) {
            return;
        }

        await this.loginWithPhoneAndOtp(phone, otp);

        await driver.waitUntil(
            async () => {
                if (await isHomeVisible()) {
                    return true;
                }
                await this.dismissPostLoginOverlays();
                return isHomeVisible();
            },
            {
                timeout: 30000,
                interval: 1000,
                timeoutMsg: 'DSB authenticated home screen did not appear after phone + OTP login',
            }
        );
    }
}
