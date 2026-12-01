import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';
import { RegistrationScreen } from '@ds/screens/RegistrationScreen.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

describe('До Справи (DS) — Contractor Registration (Negative & Security) @ds @regression @negative @security @mutating @registration', () => {
    const homeScreen = new HomeScreen();
    const loginModal = new LoginModalScreen();
    const profileScreen = new ProfileScreen();
    const registrationScreen = new RegistrationScreen();
    const cleanup = new CleanupRegistry();

    beforeEach(async () => {
        const env = requireMobileEnv();
        if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL || !env.DS_CONTRACTOR_2_PHONE) {
            throw new Error('Missing DS_BUNDLE_ID, ADMIN_API_URL, or DS_CONTRACTOR_2_PHONE in .env / .env.<env>');
        }

        // Under appium:noReset: true, ALWAYS log out in iOS UI BEFORE deleting the contractor on backend
        await relaunchApp(env.DS_BUNDLE_ID);
        await homeScreen.dismissOnboardingIfPresent();
        await homeScreen.waitForLoaded();

        if (!(await homeScreen.isGuest())) {
            await homeScreen.openProfileTab();
            await profileScreen.logout();
        }

        // Pre-cleanup: ensure Contractor 2 is not registered so the Registration form always opens
        await new ContractorsApi(env.ADMIN_API_URL).deleteByPhoneIfExists(env.DS_CONTRACTOR_2_PHONE);
    });

    afterEach(async () => {
        const bundleId = requireMobileEnv().DS_BUNDLE_ID;
        if (bundleId) {
            try {
                await relaunchApp(bundleId);
                await homeScreen.waitForLoaded(10000);
                if (!(await homeScreen.isGuest())) {
                    await homeScreen.openProfileTab();
                    await profileScreen.logout();
                }
            } catch (err) {
                console.warn(
                    '[ds-reg] Best-effort UI logout failed:',
                    err instanceof Error ? err.message : String(err)
                );
            }
        }
        await cleanup.runAll();
    });

    it('[DS-REG-002] should show all required field errors on empty submit and prevent registration bypass on relaunch', async () => {
        await allure.addFeature('Registration');
        await allure.addSeverity('critical');

        const env = requireMobileEnv();
        const phone = env.DS_CONTRACTOR_2_PHONE;
        const otp = env.DS_CONTRACTOR_2_OTP;
        const bundleId = env.DS_BUNDLE_ID;
        const adminApiUrl = env.ADMIN_API_URL;

        if (!phone || !otp || !bundleId || !adminApiUrl) {
            throw new Error(
                'Missing DS_CONTRACTOR_2_PHONE, DS_CONTRACTOR_2_OTP, DS_BUNDLE_ID, or ADMIN_API_URL in .env / .env.<env>'
            );
        }

        const contractorsApi = new ContractorsApi(adminApiUrl);
        cleanup.register(`Safety cleanup Contractor 2 (${phone}) if regression created it`, async () => {
            await contractorsApi.deleteByPhoneIfExists(phone);
        });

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

        await allure.step('Verify Contractor 2 was NOT created in backend DB', async () => {
            const check = await contractorsApi.checkPhone(phone);
            expect(check.exists).toBe(false);
        });
    });
});
