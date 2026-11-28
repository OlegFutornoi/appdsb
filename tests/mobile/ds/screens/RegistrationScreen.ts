import allure from '@wdio/allure-reporter';
import { $, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

function escapePredicateValue(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export class RegistrationScreen extends BaseScreen {
    private get titleSelector(): string {
        return this.byAccessibilityId('Додайте кілька даних');
    }

    private get fullNameInputSelector(): string {
        return this.byAccessibilityId("Напишіть ваше повне ім'я");
    }

    private get cityFieldSelector(): string {
        return this.byAccessibilityId('Наприклад Київ, Львів, Одеса');
    }

    private get citySearchInputSelector(): string {
        return this.byAccessibilityId('Бажана адреса...');
    }

    private get specializationFieldSelector(): string {
        return this.byAccessibilityId('Водій, касир, комірник...');
    }

    private get specializationSearchInputSelector(): string {
        return this.byAccessibilityId('Бажана спеціалізація');
    }

    private get submitButtonSelector(): string {
        return this.byAccessibilityId('Далі');
    }

    private get keyboardDoneSelector(): string {
        return this.byAccessibilityId('Done');
    }

    private get nativeBackButtonSelector(): string {
        return this.byPredicate('type == "XCUIElementTypeButton" AND (label == "Back" OR label == "Назад")');
    }

    private get nameErrorSelector(): string {
        return this.byAccessibilityId("Введіть ім'я та прізвище");
    }

    private get cityErrorSelector(): string {
        return this.byAccessibilityId('Оберіть місто');
    }

    private get specializationErrorSelector(): string {
        return this.byAccessibilityId('Оберіть спеціалізацію');
    }

    private async tapPickerBack(): Promise<void> {
        if (await this.isDisplayed(this.nativeBackButtonSelector, 1000)) {
            await this.tap(this.nativeBackButtonSelector);
            return;
        }
        const rect = await driver.getWindowRect();
        await driver.execute('mobile: tap', {
            x: Math.round(rect.width * 0.077),
            y: Math.round(rect.height * 0.095),
        });
    }

    async waitForLoaded(timeout = 15000): Promise<void> {
        await allure.step('Wait for Registration form ("Додайте кілька даних")', async () => {
            if (await this.isDisplayed(this.titleSelector, 3000)) {
                return;
            }

            // Flutter iOS modal transition (OTP -> Registration) can leave the modal's AX tree detached
            // until a Flutter route push/pop occurs. Opening and closing the City picker without selecting
            // forces Flutter to attach its full Semantics tree while keeping all fields untouched.
            const rect = await driver.getWindowRect();
            await driver.execute('mobile: tap', {
                x: Math.round(rect.width * 0.5),
                y: Math.round(rect.height * 0.718),
            });
            await this.waitForDisplayed(this.citySearchInputSelector, 10000);
            await this.tapPickerBack();

            await this.waitForDisplayed(this.titleSelector, timeout);
            await this.dismissFormKeyboard();
        });
    }

    async isLoaded(): Promise<boolean> {
        return this.isDisplayed(this.titleSelector, 3000);
    }

    async dismissFormKeyboard(): Promise<void> {
        if (!(await driver.isKeyboardShown())) {
            return;
        }
        if (await this.isDisplayed(this.keyboardDoneSelector, 1000)) {
            await this.tap(this.keyboardDoneSelector);
        } else if (await this.isDisplayed(this.titleSelector, 1000)) {
            await this.tap(this.titleSelector);
        }
        await driver
            .waitUntil(async () => !(await driver.isKeyboardShown()), {
                timeout: 5000,
                interval: 250,
            })
            .catch(() => undefined);
    }

    async enterFullName(fullName: string): Promise<void> {
        await allure.step(`Enter full name "${fullName}"`, async () => {
            const input = await $(this.fullNameInputSelector);
            await input.waitForDisplayed({ timeout: 10000 });
            await input.click();
            await input.setValue(fullName);
            await this.dismissFormKeyboard();
        });
    }

    async selectCity(cityName: string): Promise<void> {
        await allure.step(`Select desired city "${cityName}"`, async () => {
            await this.dismissFormKeyboard();
            await this.tap(this.cityFieldSelector);

            const searchInput = await $(this.citySearchInputSelector);
            await searchInput.waitForDisplayed({ timeout: 10000 });
            await searchInput.setValue(cityName);

            const suggestion = this.byAccessibilityId(cityName);
            await this.waitForDisplayed(suggestion, 10000);
            await this.tap(suggestion);

            // Selecting a city either returns to the Registration form or auto-advances to Specialization picker.
            // Check sequentially to avoid concurrent WDA requests on single-threaded iOS sessions.
            await driver.waitUntil(
                async () => {
                    if (await this.isDisplayed(this.specializationSearchInputSelector, 600)) {
                        return true;
                    }
                    return this.isDisplayed(this.titleSelector, 600);
                },
                {
                    timeout: 10000,
                    interval: 300,
                    timeoutMsg: 'Neither Registration form nor Specialization picker appeared after selecting city',
                }
            );
        });
    }

    async selectSpecialization(query: string): Promise<void> {
        await this.selectSpecializations([query]);
    }

    async selectSpecializations(names: string[]): Promise<void> {
        await allure.step(`Select specializations: ${names.join(', ')}`, async () => {
            for (const name of names) {
                const alreadyInPicker = await this.isDisplayed(this.specializationSearchInputSelector, 1500);
                if (!alreadyInPicker) {
                    await this.dismissFormKeyboard();
                    if (await this.isDisplayed(this.specializationFieldSelector, 2000)) {
                        await this.tap(this.specializationFieldSelector);
                    } else {
                        const specSection = this.byPredicate('label CONTAINS "Ким хочете працювати"');
                        if (!(await this.isDisplayed(specSection, 2000))) {
                            throw new Error(
                                `Specialization picker trigger not found on Registration form before selecting "${name}"`
                            );
                        }
                        const rect = await driver.getElementRect(await $(specSection).elementId);
                        await driver.execute('mobile: tap', {
                            x: rect.x + Math.round(rect.width / 2),
                            y: rect.y + rect.height + 35,
                        });
                    }
                }

                const searchInput = await $(this.specializationSearchInputSelector);
                await searchInput.waitForDisplayed({ timeout: 10000 });
                await searchInput.clearValue();
                await searchInput.setValue(name);

                const escaped = escapePredicateValue(name);
                const exactSuggestion = this.byPredicate(
                    `(type == "XCUIElementTypeStaticText" OR type == "XCUIElementTypeButton" OR type == "XCUIElementTypeCell") AND label == "${escaped}"`
                );
                const containsFallback = this.byPredicate(
                    `(type == "XCUIElementTypeStaticText" OR type == "XCUIElementTypeButton" OR type == "XCUIElementTypeCell") AND label CONTAINS "${escaped}"`
                );

                if (await this.isDisplayed(exactSuggestion, 5000)) {
                    await this.tap(exactSuggestion);
                } else {
                    await this.waitForDisplayed(containsFallback, 5000);
                    await this.tap(containsFallback);
                }

                // Wait for picker to settle (either return to Registration form or clear suggestion list)
                await driver
                    .waitUntil(
                        async () => {
                            if (await this.isDisplayed(this.titleSelector, 500)) {
                                return true;
                            }
                            return this.isDisplayed(this.specializationSearchInputSelector, 500);
                        },
                        { timeout: 5000, interval: 300 }
                    )
                    .catch(() => undefined);
            }

            // Return to Registration form if the specialization picker stayed open (multi-select mode)
            if (!(await this.isDisplayed(this.titleSelector, 2000))) {
                const confirmPicker = this.byPredicate(
                    'type == "XCUIElementTypeButton" AND (label == "Готово" OR label == "Зберегти" OR label == "Обрати")'
                );
                if (await this.isDisplayed(confirmPicker, 1500)) {
                    await this.tap(confirmPicker);
                } else {
                    await this.tapPickerBack();
                }
            }

            await this.waitForDisplayed(this.titleSelector, 10000);
            await this.dismissFormKeyboard();
        });
    }

    async tapSubmit(): Promise<void> {
        await allure.step('Tap "Далі" to submit registration form', async () => {
            await this.dismissFormKeyboard();
            if (!(await this.isDisplayed(this.submitButtonSelector, 1500))) {
                await this.swipe('up');
            }
            await this.tap(this.submitButtonSelector);
        });
    }

    async getValidationErrorsState(): Promise<{
        nameError: boolean;
        cityError: boolean;
        specializationError: boolean;
    }> {
        // Check sequentially to prevent concurrent WDA HTTP contention on single-threaded iOS sessions
        const nameError = await this.isDisplayed(this.nameErrorSelector, 2500);
        const cityError = await this.isDisplayed(this.cityErrorSelector, 2500);
        const specializationError = await this.isDisplayed(this.specializationErrorSelector, 2500);
        return { nameError, cityError, specializationError };
    }
}
