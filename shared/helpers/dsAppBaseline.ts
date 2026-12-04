import fs from 'node:fs';
import allure from '@wdio/allure-reporter';
import { driver } from '@wdio/globals';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { OnboardingScreen } from '@ds/screens/OnboardingScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';

/**
 * Idempotent DS precondition: guarantees a logged-out guest on Home.
 *   relaunch -> onboarding ONLY if shown -> Home -> UI logout if a session is open.
 * Call BEFORE deleting any backend user (never delete a user while the app is logged in).
 */
export async function ensureGuestBaseline(bundleId: string): Promise<void> {
    const home = new HomeScreen();
    await allure.step('DS baseline: onboarding if needed -> guest Home', async () => {
        await relaunchApp(bundleId);
        await new OnboardingScreen().completeIfPresent();
        await home.dismissOnboardingIfPresent();
        await home.waitForLoaded();
        await home.switchToListIfMap();
        if ((await home.detectAuthState(10_000)) !== 'guest') {
            // Evidence: capture the exact Home state on which the "authenticated" decision was made
            fs.mkdirSync('dumps', { recursive: true });
            fs.writeFileSync('dumps/baseline-not-guest.xml', await driver.getPageSource());
            await driver.saveScreenshot('dumps/baseline-not-guest.png');
            await home.openProfileTab();
            await new ProfileScreen().logout();
        }
    });
}
