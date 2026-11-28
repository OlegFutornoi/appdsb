import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';
import { RegistrationScreen } from '@ds/screens/RegistrationScreen.js';
import { ContractorsApi } from '@shared/api/admin/contractorsApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';

describe('До Справи (DS) — Contractor Registration (Negative & Security) @regression @negative @security', () => {
    const homeScreen = new HomeScreen();
    const loginModal = new LoginModalScreen();
    const profileScreen = new ProfileScreen();
    const registrationScreen = new RegistrationScreen();

    beforeEach(async () => {
        const env = requireMobileEnv();
        const bundleId = env.DS_BUNDLE_ID;
        if (!bundleId) {
            throw new Error('Missing DS_BUNDLE_ID in .env');
        }

        // Pre-cleanup: ensure Contractor 2 is not registered so the Registration form always opens
        if (env.ADMIN_API_URL && env.DS_CONTRACTOR_2_PHONE) {
            await new ContractorsApi(env.ADMIN_API_URL).deleteByPhoneIfExists(env.DS_CONTRACTOR_2_PHONE);
        }

        await relaunchApp(bundleId);
        await homeScreen.dismissOnboardingIfPresent();
        await homeScreen.waitForLoaded();

        if (!(await homeScreen.isGuest())) {
            await homeScreen.openProfileTab();
            await profileScreen.logout();
        }
    });

    it('[DS-REG-002] should show all required field errors on empty submit and prevent registration bypass on relaunch', async () => {
        await allure.addFeature('Registration');
        await allure.addSeverity('critical');

        const env = requireMobileEnv();
        const phone = env.DS_CONTRACTOR_2_PHONE;
        const otp = env.DS_CONTRACTOR_2_OTP;
        const bundleId = env.DS_BUNDLE_ID;

        if (!phone || !otp || !bundleId) {
            throw new Error('Missing DS_CONTRACTOR_2_PHONE, DS_CONTRACTOR_2_OTP, or DS_BUNDLE_ID in .env / .env.dev');
        }

        // 1. Enter unregistered Contractor 2 phone + OTP to reach Registration form
        await homeScreen.openLoginModal();
        await loginModal.enterPhoneAndContinue(phone);
        await loginModal.enterOtpDigitsOnly(otp);
        await registrationScreen.waitForLoaded();

        // 2. Negative: submit completely empty form -> all 3 required errors MUST appear
        await registrationScreen.tapSubmit();
        await allure.step('Verify all 3 required field validation errors are displayed', async () => {
            const errors = await registrationScreen.getValidationErrorsState();
            expect(errors.nameError).toBe(true);
            expect(errors.cityError).toBe(true);
            expect(errors.specializationError).toBe(true);
            expect(await registrationScreen.isLoaded()).toBe(true);
        });

        // 3. Security / Bypass: force-relaunch app mid-registration -> user MUST remain guest & NOT created in DB
        await relaunchApp(bundleId);
        await homeScreen.waitForLoaded();
        await allure.step('Verify closing/relaunching mid-registration does not authenticate user', async () => {
            expect(await homeScreen.isGuest()).toBe(true);
        });

        if (env.ADMIN_API_URL) {
            await allure.step('Verify Contractor 2 was NOT created in backend DB', async () => {
                const check = await new ContractorsApi(env.ADMIN_API_URL).checkPhone(phone);
                expect(check.exists).toBe(false);
            });
        }
    });
});
