import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { sendToBackgroundAndResume } from '@shared/helpers/deviceState.js';

describe(
    [
        'До Справи (DS) — Authentication (Positive)',
        '@ds', // product
        '@prod', // env
        '@prod_safe', // safety
        '@smoke', // level
        '@regression', // level
        '@positive', // type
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

            // Start cleanly on the root Home tab with fresh Flutter semantics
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
            if (!bundleId) return;
            try {
                await relaunchApp(bundleId);
                await homeScreen.waitForLoaded(10000);
                if (!(await homeScreen.isGuest())) {
                    await homeScreen.openProfileTab();
                    await profileScreen.logout();
                }
            } catch (err) {
                console.warn(
                    '[ds-auth] Best-effort UI logout failed:',
                    err instanceof Error ? err.message : String(err)
                );
            }
        });

        it('[DS-AUTH-001] should log in with phone + OTP, match backend profile, and preserve session across background/relaunch', async () => {
            await allure.addFeature('Authentication');
            await allure.addSeverity('blocker');

            const env = requireMobileEnv();
            const phone = env.DS_CONTRACTOR_PHONE;
            const otp = env.DS_CONTRACTOR_OTP;
            const bundleId = env.DS_BUNDLE_ID;

            if (!phone || !otp || !bundleId) {
                throw new Error('Missing DS_CONTRACTOR_PHONE, DS_CONTRACTOR_OTP, or DS_BUNDLE_ID in .env / .env.dev');
            }

            // 1. Mobile UI Login
            await homeScreen.openLoginModal();
            await loginModal.enterPhoneAndContinue(phone);
            await loginModal.enterOtpAndComplete(otp, bundleId);

            await homeScreen.waitForLoaded();
            await allure.step('Verify user is authenticated on Home screen', async () => {
                expect(await homeScreen.isAuthenticated()).toBe(true);
            });

            // 2. UI <-> Backend Data Integrity Cross-Check
            await homeScreen.openProfileTab();
            await allure.step('Verify contractor phone matches backend profile API', async () => {
                expect(await profileScreen.hasPhoneDisplayed(phone)).toBe(true);
                if (!env.ADMIN_API_URL) {
                    throw new Error(`Missing ADMIN_API_URL in .env.${env.TEST_ENV}`);
                }
                const authApi = new ToworkAuthApi(env.ADMIN_API_URL);
                const { token } = await authApi.loginContractorWithOtp(phone, otp);
                const backendProfile = await authApi.getContractorProfile(token);
                expect(backendProfile.phone).toBeTruthy();
                expect(backendProfile.phone!.replace(/\D/g, '')).toContain(phone.replace(/\D/g, '').slice(-9));
            });

            // 3. Mobile Lifecycle: Background -> Foreground & Cold Relaunch Session Persistence
            await sendToBackgroundAndResume(3);
            await allure.step('Verify session persists after background/foreground resume', async () => {
                expect(await profileScreen.hasPhoneDisplayed(phone)).toBe(true);
            });

            await relaunchApp(bundleId);
            await homeScreen.waitForLoaded();
            await allure.step('Verify session persists after cold app relaunch', async () => {
                expect(await homeScreen.isAuthenticated()).toBe(true);
            });
        });
    }
);
