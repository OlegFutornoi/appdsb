import { FeedChipsBar } from '@ds/screens/FeedChipsBar.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';

export async function ensureLoggedIn(phone: string, otp: string, bundleId: string): Promise<void> {
    const home = new HomeScreen();
    const loginModal = new LoginModalScreen();
    const feedChipsBar = new FeedChipsBar();
    await relaunchApp(bundleId);
    await home.dismissOnboardingIfPresent();
    await feedChipsBar.dismissTransientOverlays();
    await home.waitForLoaded();
    if (await home.isGuest()) {
        await home.openLoginModal();
        await loginModal.enterPhoneAndContinue(phone);
        await loginModal.enterOtpAndComplete(otp, bundleId);
        await home.dismissOnboardingIfPresent();
        await feedChipsBar.dismissTransientOverlays();
    }
    await home.openSearchTab();
    await home.switchToListIfMap();
}

export async function ensureLoggedOut(): Promise<void> {
    const home = new HomeScreen();
    const profile = new ProfileScreen();
    await home.dismissOnboardingIfPresent();
    await home.waitForLoaded();
    if (!(await home.isGuest())) {
        await home.openProfileTab();
        await profile.logout();
    }
    await home.openSearchTab();
    await home.switchToListIfMap();
}
