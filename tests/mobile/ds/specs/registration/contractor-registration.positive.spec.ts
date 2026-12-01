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
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import { pollUntil } from '@shared/helpers/polling.js';

describe('До Справи (DS) — Contractor Registration (Positive) @ds @smoke @regression @positive @mutating @registration', () => {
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

        // Pre-cleanup: guarantee Contractor 2 is unregistered before starting the UI flow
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

    it('[DS-REG-001] should register Contractor 2 via mobile UI with generated data, verify in CRM, and clean up', async () => {
        await allure.addFeature('Registration');
        await allure.addSeverity('blocker');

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
        const contractorData = generateContractorData({ cityDesired: 'Київ' });
        const pickedCategories = await contractorsApi.getRandomLeafCategories(2);
        const specializations = pickedCategories.map((c) => c.name);

        cleanup.register(`Delete Contractor 2 (${phone})`, async () => {
            await contractorsApi.deleteByPhoneIfExists(phone);
        });

        // 1. Open login modal and enter unregistered Contractor 2 phone + OTP
        await homeScreen.openLoginModal();
        await loginModal.enterPhoneAndContinue(phone);
        await loginModal.enterOtpDigitsOnly(otp);
        await registrationScreen.waitForLoaded();

        // 2. Fill generated registration profile and submit
        await registrationScreen.enterFullName(contractorData.fullName);
        await registrationScreen.selectCity(contractorData.cityDesired);
        await registrationScreen.selectSpecializations(specializations);
        await registrationScreen.tapSubmit();

        // 3. Skip biometric offer and verify authenticated Home + Profile
        await loginModal.dismissBiometricAndRelaunch(bundleId);
        await homeScreen.waitForLoaded();
        await allure.step('Verify newly registered contractor is authenticated on Home screen', async () => {
            expect(await homeScreen.isAuthenticated()).toBe(true);
        });

        await homeScreen.openProfileTab();
        await allure.step('Verify Contractor 2 phone is displayed in Profile', async () => {
            expect(await profileScreen.hasPhoneDisplayed(phone)).toBe(true);
        });

        // 4. UI <-> Backend Data Integrity Cross-Check (with pollUntil sync) + Verified Teardown
        await allure.step('Poll CRM backend for Contractor 2 persistence and delete cleanly', async () => {
            const check = await pollUntil(
                async () => {
                    const res = await contractorsApi.checkPhone(phone);
                    return res.exists && res.contractor_id ? res : null;
                },
                {
                    timeoutMs: 15000,
                    intervalMs: 1000,
                    description: `Contractor 2 (${phone}) to appear in CRM after mobile registration`,
                }
            );
            expect(check.exists).toBe(true);
            expect(check.contractor_id).toBeTruthy();

            const found = await contractorsApi.findByPhone(phone);
            const created = found.results.find((c) => c.id === check.contractor_id);
            expect(created).toBeDefined();
            expect(created?.city_desired).toContain(contractorData.cityDesired);
            expect(created?.first_name).toBeTruthy();
            expect(contractorData.fullName).toContain(created!.first_name!);

            // Log out from iOS app BEFORE deleting contractor from backend to avoid stale-token state
            await profileScreen.logout();

            const delStatus = await contractorsApi.deleteContractor(check.contractor_id!);
            expect([200, 204]).toContain(delStatus);
            const afterDelete = await contractorsApi.checkPhone(phone);
            expect(afterDelete.exists).toBe(false);
            cleanup.clear();
        });
    });
});
