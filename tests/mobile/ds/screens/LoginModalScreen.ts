import allure from '@wdio/allure-reporter';
import { driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';

/**
 * Phone + OTP authentication bottom sheet & post-login Biometric offer screen.
 *
 * Note on Flutter iOS modal sheets:
 * The auth modal sheet does not expose Flutter semantics nodes to XCUITest,
 * while the native iOS numeric keypad (`~0`..`~9`) IS fully native.
 * We therefore use viewport-relative coordinates for tapping the sheet input/CTA,
 * native XCUITest keys for entering digits, and a clean relaunch after biometric
 * dismissal so Flutter re-attaches its iOS semantics tree for Home/Profile assertions.
 */
export class LoginModalScreen extends BaseScreen {
    private get biometricCancelSelector(): string {
        return this.byAccessibilityId('Скасувати');
    }

    private async tapRelative(xRatio: number, yRatio: number): Promise<void> {
        const rect = await driver.getWindowRect();
        const x = Math.round(rect.width * xRatio);
        const y = Math.round(rect.height * yRatio);
        await driver.execute('mobile: tap', { x, y });
    }

    private async typeDigitsOnNumericKeypad(digits: string): Promise<void> {
        await driver.waitUntil(() => driver.isKeyboardShown(), {
            timeout: 10000,
            interval: 250,
            timeoutMsg: 'iOS numeric keyboard did not appear',
        });

        for (const digit of digits) {
            await this.tap(this.byAccessibilityId(digit));
        }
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
        throw new Error(`Unsupported Ukrainian phone format: "${phone}"`);
    }

    async isPhonePromptVisible(timeout = 2500): Promise<boolean> {
        return this.isDisplayed(
            this.byPredicate(
                'label CONTAINS "Введіть ваш номер телефону" OR label CONTAINS "Майже готово" OR label CONTAINS "Увійти або зареєструватися"'
            ),
            timeout
        );
    }

    async enterPhoneAndContinue(phone: string): Promise<void> {
        const localDigits = this.normalizeLocalUaDigits(phone);
        const textFieldSelector = this.byPredicate('type == "XCUIElementTypeTextField"');
        const nextButtonSelector = this.byPredicate('type == "XCUIElementTypeButton" AND label == "Далі"');

        await allure.step('Focus phone input and enter phone number', async () => {
            let attempt = 0;
            const yCandidates = [0.41, 0.56];
            await driver.waitUntil(
                async () => {
                    if (await driver.isKeyboardShown()) {
                        return true;
                    }
                    if (await this.isDisplayed(textFieldSelector, 600)) {
                        await this.tap(textFieldSelector);
                        if (await driver.isKeyboardShown()) {
                            return true;
                        }
                    }
                    await this.tapRelative(0.5, yCandidates[attempt % yCandidates.length]);
                    attempt += 1;
                    return driver.isKeyboardShown();
                },
                { timeout: 12000, interval: 600, timeoutMsg: 'Could not focus phone input in login modal' }
            );

            await this.typeDigitsOnNumericKeypad(localDigits);
        });

        await allure.step('Dismiss keyboard and tap "Далі"', async () => {
            // Tap modal title area (~22% height works on both full-height and half-sheet modals) to dismiss keyboard
            let dismissAttempt = 0;
            const dismissYs = [0.22, 0.426];
            await driver.waitUntil(
                async () => {
                    if (!(await driver.isKeyboardShown())) {
                        return true;
                    }
                    await this.tapRelative(0.5, dismissYs[dismissAttempt % dismissYs.length]);
                    dismissAttempt += 1;
                    return !(await driver.isKeyboardShown());
                },
                { timeout: 8000, interval: 500, timeoutMsg: 'Could not dismiss numeric keyboard on phone screen' }
            );

            if (await this.isDisplayed(nextButtonSelector, 2000)) {
                await this.tap(nextButtonSelector, 'Tap "Далі" on phone modal');
            } else {
                await this.tapRelative(0.5, 0.505);
                if (!(await driver.isKeyboardShown())) {
                    await this.tapRelative(0.5, 0.655);
                }
            }
            await driver.waitUntil(() => driver.isKeyboardShown(), {
                timeout: 15000,
                interval: 400,
                timeoutMsg: 'OTP screen did not open (numeric keyboard did not appear after tapping Далі)',
            });
        });
    }

    async attemptIncompletePhoneAndVerifyBlocked(incompleteDigits: string): Promise<boolean> {
        return allure.step(
            `Enter incomplete phone digits (${incompleteDigits.length} digits) and verify OTP does not open`,
            async () => {
                await driver.waitUntil(
                    async () => {
                        if (await driver.isKeyboardShown()) {
                            return true;
                        }
                        await this.tapRelative(0.5, 0.56);
                        return driver.isKeyboardShown();
                    },
                    { timeout: 10000, interval: 600, timeoutMsg: 'Could not focus phone input in login modal' }
                );

                await this.typeDigitsOnNumericKeypad(incompleteDigits);

                await driver.waitUntil(
                    async () => {
                        if (!(await driver.isKeyboardShown())) {
                            return true;
                        }
                        await this.tapRelative(0.5, 0.426);
                        return !(await driver.isKeyboardShown());
                    },
                    { timeout: 8000, interval: 500, timeoutMsg: 'Could not dismiss numeric keyboard' }
                );

                // Tap disabled "Далі" button — OTP keypad MUST NOT auto-open
                await this.tapRelative(0.5, 0.655);
                try {
                    await driver.waitUntil(() => driver.isKeyboardShown(), { timeout: 2500, interval: 300 });
                    return false;
                } catch {
                    return true;
                }
            }
        );
    }

    async enterOtpDigitsOnly(otp: string): Promise<void> {
        const otpDigits = otp.replace(/\D/g, '');
        await allure.step('Enter 4-digit OTP code', async () => {
            await this.typeDigitsOnNumericKeypad(otpDigits);
            await driver.waitUntil(async () => !(await driver.isKeyboardShown()), {
                timeout: 15000,
                interval: 400,
                timeoutMsg: 'OTP verification did not complete (keyboard stayed open)',
            });
        });
    }

    async dismissBiometricAndRelaunch(bundleId: string): Promise<void> {
        await allure.step('Skip biometric login offer if displayed', async () => {
            if (await this.isDisplayed(this.biometricCancelSelector, 3000)) {
                await this.tap(this.biometricCancelSelector);
            } else {
                await this.tapRelative(0.5, 0.915);
            }
        });

        await allure.step('Relaunch app to re-attach Flutter iOS accessibility tree', async () => {
            await relaunchApp(bundleId);
        });
    }

    async enterOtpAndComplete(otp: string, bundleId: string): Promise<void> {
        await this.enterOtpDigitsOnly(otp);
        await this.dismissBiometricAndRelaunch(bundleId);
    }
}
