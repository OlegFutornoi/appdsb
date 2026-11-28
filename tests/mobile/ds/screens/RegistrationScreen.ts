import allure from '@wdio/allure-reporter';
import { $, driver } from '@wdio/globals';
import { BaseScreen } from '@shared/helpers/BaseScreen.js';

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

    private get nameErrorSelector(): string {
        return this.byAccessibilityId("Введіть ім'я та прізвище");
    }

    private get cityErrorSelector(): string {
        return this.byAccessibilityId('Оберіть місто');
    }

    private get specializationErrorSelector(): string {
        return this.byAccessibilityId('Оберіть спеціалізацію');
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
            await driver.execute('mobile: tap', {
                x: Math.round(rect.width * 0.077),
                y: Math.round(rect.height * 0.095),
            });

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

            // Selecting a city may either return to the Registration form or auto-advance to Specialization picker
            await driver.waitUntil(
                async () => {
                    const [onForm, onSpecPicker] = await Promise.all([
                        this.isDisplayed(this.titleSelector, 500),
                        this.isDisplayed(this.specializationSearchInputSelector, 500),
                    ]);
                    return onForm || onSpecPicker;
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
                        // When >=1 specialization is already selected, placeholder changes; tap below "Ким хочете працювати?"
                        const specSection = this.byPredicate('label CONTAINS "Ким хочете працювати"');
                        if (await this.isDisplayed(specSection, 2000)) {
                            const rect = await driver.getElementRect(await $(specSection).elementId);
                            await driver.execute('mobile: tap', {
                                x: rect.x + Math.round(rect.width / 2),
                                y: rect.y + rect.height + 35,
                            });
                        }
                    }
                }

                const searchInput = await $(this.specializationSearchInputSelector);
                await searchInput.waitForDisplayed({ timeout: 10000 });
                await searchInput.clearValue();
                await searchInput.setValue(name);

                const suggestion = this.byPredicate(`type != "XCUIElementTypeTextField" AND label CONTAINS "${name}"`);
                await this.waitForDisplayed(suggestion, 10000);
                await this.tap(suggestion);
            }

            // Return to Registration form if the specialization picker stayed open (multi-select mode)
            if (!(await this.isDisplayed(this.titleSelector, 2000))) {
                const confirmPicker = this.byPredicate(
                    'type == "XCUIElementTypeButton" AND (label == "Готово" OR label == "Зберегти" OR label == "Обрати")'
                );
                if (await this.isDisplayed(confirmPicker, 1500)) {
                    await this.tap(confirmPicker);
                } else {
                    const rect = await driver.getWindowRect();
                    await driver.execute('mobile: tap', {
                        x: Math.round(rect.width * 0.077),
                        y: Math.round(rect.height * 0.095),
                    });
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
        const [nameError, cityError, specializationError] = await Promise.all([
            this.isDisplayed(this.nameErrorSelector, 2500),
            this.isDisplayed(this.cityErrorSelector, 2500),
            this.isDisplayed(this.specializationErrorSelector, 2500),
        ]);
        return { nameError, cityError, specializationError };
    }
}
