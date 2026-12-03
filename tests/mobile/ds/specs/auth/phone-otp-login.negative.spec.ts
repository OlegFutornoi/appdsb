import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';

describe(
    [
        'До Справи (DS) — Authentication (Negative & Boundary)',
        '@ds', // product
        '@prod', // env
        '@prod_safe', // safety
        '@regression', // level
        '@negative', // type
        '@boundary', // type
        '@auth', // feature
    ].join(' '),
    () => {
        const homeScreen = new HomeScreen();
        const loginModal = new LoginModalScreen();
        const profileScreen = new ProfileScreen();

        beforeEach(async () => {
            const bundleId = requireMobileEnv().DS_BUNDLE_ID;
            if (!bundleId) {
                throw new Error('Missing DS_BUNDLE_ID in .env');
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
            const bundleId = requireMobileEnv().DS_BUNDLE_ID;
            if (bundleId) {
                await relaunchApp(bundleId);
            }
        });

        it('[DS-AUTH-002] should block progression to OTP when phone number is incomplete (8 digits)', async () => {
            await allure.addFeature('Authentication');
            await allure.addSeverity('normal');

            await homeScreen.openLoginModal();
            await allure.step('Verify progression to OTP is blocked for incomplete 8-digit phone', async () => {
                const stayedOnPhoneScreen = await loginModal.attemptIncompletePhoneAndVerifyBlocked('50123456');
                expect(stayedOnPhoneScreen).toBe(true);
            });
        });
    }
);
