import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '../../../config/env.js';
import { relaunchApp } from '../../../shared/helpers/appLifecycle.js';
import { HomeScreen } from '../../screens/HomeScreen.js';
import { LoginModalScreen } from '../../screens/LoginModalScreen.js';
import { ProfileScreen } from '../../screens/ProfileScreen.js';

describe('До Справи (DS) — Authentication @smoke @regression', () => {
    const homeScreen = new HomeScreen();
    const loginModal = new LoginModalScreen();
    const profileScreen = new ProfileScreen();

    beforeEach(async () => {
        const bundleId = requireMobileEnv().DS_BUNDLE_ID;
        if (!bundleId) {
            throw new Error('Missing DS_BUNDLE_ID in .env');
        }

        // Start every test cleanly on the root Home tab with fresh Flutter semantics
        await relaunchApp(bundleId);
        await homeScreen.dismissOnboardingIfPresent();
        await homeScreen.waitForLoaded();

        if (!(await homeScreen.isGuest())) {
            await homeScreen.openProfileTab();
            await profileScreen.logout();
        }
    });

    it('[DS-AUTH-001] should log in with contractor phone number and OTP code', async () => {
        await allure.addFeature('Authentication');
        await allure.addSeverity('blocker');

        const env = requireMobileEnv();
        const phone = env.DS_CONTRACTOR_PHONE;
        const otp = env.DS_CONTRACTOR_OTP;
        const bundleId = env.DS_BUNDLE_ID;

        if (!phone || !otp || !bundleId) {
            throw new Error('Missing DS_CONTRACTOR_PHONE, DS_CONTRACTOR_OTP, or DS_BUNDLE_ID in .env / .env.dev');
        }

        await homeScreen.openLoginModal();
        await loginModal.enterPhoneAndContinue(phone);
        await loginModal.enterOtpAndComplete(otp, bundleId);

        await homeScreen.waitForLoaded();
        await allure.step('Verify user is authenticated on Home screen', async () => {
            expect(await homeScreen.isAuthenticated()).toBe(true);
        });

        await homeScreen.openProfileTab();
        await allure.step('Verify contractor phone number is displayed in Profile', async () => {
            expect(await profileScreen.hasPhoneDisplayed(phone)).toBe(true);
        });
    });
});
