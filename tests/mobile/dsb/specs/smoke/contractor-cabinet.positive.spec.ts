import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { DsbHomeScreen } from '@dsb/screens/DsbHomeScreen.js';
import { DsbLoginScreen } from '@dsb/screens/DsbLoginScreen.js';
import { DsbTasksScreen } from '@dsb/screens/DsbTasksScreen.js';
import { getAppState, relaunchApp } from '@shared/helpers/appLifecycle.js';

describe('До Справи Бізнес — Contractor cabinet @dsb @smoke @positive @mutating @auth', () => {
    it('[DSB-SMOKE-002] opens contractor tasks and retains access after a cold launch', async () => {
        await allure.addFeature('Contractor cabinet');
        const { DSB_BUNDLE_ID: bundle, DSB_CONTRACTOR_1_PHONE: phone, DSB_CONTRACTOR_1_OTP: otp } = requireMobileEnv();
        if (!bundle || !phone || !otp) throw new Error('Missing DSB bundle or contractor slot 1 credentials');

        const home = new DsbHomeScreen();
        const login = new DsbLoginScreen();
        const tasks = new DsbTasksScreen();
        await login.ensureLoggedIn(phone, otp, () => home.isAuthenticated());
        await home.waitForLoaded();
        await home.openTasksTab();
        await tasks.waitForLoaded();

        await allure.step('Reopen the cabinet without entering credentials again', async () => {
            await relaunchApp(bundle);
            await home.waitForLoaded();
            expect(await getAppState(bundle)).toBe(4);
            await home.openTasksTab();
            await tasks.waitForLoaded();
            await home.openSearchTab();
        });
    });
});
