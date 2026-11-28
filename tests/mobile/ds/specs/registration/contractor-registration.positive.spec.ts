import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';
import { RegistrationScreen } from '@ds/screens/RegistrationScreen.js';
import { ContractorsApi } from '@shared/api/admin/contractorsApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';

describe('До Справи (DS) — Contractor Registration (Positive) @smoke @regression', () => {
    const homeScreen = new HomeScreen();
    const loginModal = new LoginModalScreen();
    const profileScreen = new ProfileScreen();
    const registrationScreen = new RegistrationScreen();
    const cleanup = new CleanupRegistry();

    beforeEach(async () => {
        const env = requireMobileEnv();
        const bundleId = env.DS_BUNDLE_ID;
        if (!bundleId) {
            throw new Error('Missing DS_BUNDLE_ID in .env');
        }

        // Pre-cleanup: guarantee Contractor 2 is unregistered before starting the UI flow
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

    afterEach(async () => {
        await cleanup.runAll();
    });

    it('[DS-REG-001] should register Contractor 2 via mobile UI with generated data, verify in CRM, and clean up', async () => {
        await allure.addFeature('Registration');
        await allure.addSeverity('blocker');

        const env = requireMobileEnv();
        const phone = env.DS_CONTRACTOR_2_PHONE;
        const otp = env.DS_CONTRACTOR_2_OTP;
        const bundleId = env.DS_BUNDLE_ID;

        if (!phone || !otp || !bundleId) {
            throw new Error('Missing DS_CONTRACTOR_2_PHONE, DS_CONTRACTOR_2_OTP, or DS_BUNDLE_ID in .env / .env.dev');
        }

        const contractorData = generateContractorData({ cityDesired: 'Київ' });
        let specializations = ['Автомойщик'];
        const contractorsApi = env.ADMIN_API_URL ? new ContractorsApi(env.ADMIN_API_URL) : null;
        if (contractorsApi) {
            const picked = await contractorsApi.getRandomLeafCategories(2);
            specializations = picked.map((c) => c.name);
            cleanup.register(`Delete Contractor 2 (${phone})`, async () => {
                await contractorsApi.deleteByPhoneIfExists(phone);
            });
        }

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

        // 4. UI <-> Backend Data Integrity Cross-Check + Verified Teardown
        if (contractorsApi) {
            await allure.step('Verify Contractor 2 exists in CRM backend and delete it cleanly', async () => {
                const check = await contractorsApi.checkPhone(phone);
                expect(check.exists).toBe(true);
                expect(check.contractor_id).toBeTruthy();

                const found = await contractorsApi.findByPhone(phone);
                const created = found.results.find((c) => c.id === check.contractor_id);
                expect(created).toBeDefined();
                expect(created?.city_desired).toContain(contractorData.cityDesired);

                if (check.contractor_id) {
                    const delStatus = await contractorsApi.deleteContractor(check.contractor_id);
                    expect([200, 204]).toContain(delStatus);
                    const afterDelete = await contractorsApi.checkPhone(phone);
                    expect(afterDelete.exists).toBe(false);
                }
            });
        }
    });
});
