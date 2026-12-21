import { expect } from '@wdio/globals';
import type { HomeScreen } from '@ds/screens/HomeScreen.js';
import type { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import type { MyShiftsScreen } from '@ds/screens/MyShiftsScreen.js';

export async function loginAndOpenTasks(
    homeScreen: HomeScreen,
    loginModal: LoginModalScreen,
    myShiftsScreen: MyShiftsScreen,
    contractorPhone: string,
    contractorOtp: string,
    bundleId: string
): Promise<void> {
    await homeScreen.openLoginModal();
    await loginModal.enterPhoneAndContinue(contractorPhone);
    await loginModal.enterOtpAndComplete(contractorOtp, bundleId);
    await homeScreen.waitForLoaded();
    expect(await homeScreen.isAuthenticated()).toBe(true);
    await homeScreen.openTasksTab();
    await myShiftsScreen.waitForLoaded();
}

export async function loginSeededContractorAndOpenPlanned(
    homeScreen: HomeScreen,
    loginModal: LoginModalScreen,
    myShiftsScreen: MyShiftsScreen,
    contractorPhone: string,
    contractorOtp: string,
    bundleId: string
): Promise<void> {
    await homeScreen.openLoginModal();
    await loginModal.enterPhoneAndContinue(contractorPhone);
    await loginModal.enterOtpAndComplete(contractorOtp, bundleId);
    await homeScreen.waitForLoaded();
    expect(await homeScreen.isAuthenticated()).toBe(true);

    const bottomBadge = await myShiftsScreen.hasTasksTabBadge({ expectPresent: true });
    expect(bottomBadge.detected).toBe(true);

    await homeScreen.openTasksTab();
    await myShiftsScreen.waitForLoaded();

    const tabBadge = await myShiftsScreen.hasInvitedTabBadge({ expectPresent: true });
    expect(tabBadge.detected).toBe(true);
}

export async function assertAllBadgesCleared(myShiftsScreen: MyShiftsScreen): Promise<void> {
    await myShiftsScreen.waitForLoaded();
    const tabBadgeAfter = await myShiftsScreen.hasInvitedTabBadge({ expectPresent: false });
    expect(tabBadgeAfter.detected).toBe(false);
    const bottomBadgeAfter = await myShiftsScreen.hasTasksTabBadge({ expectPresent: false });
    expect(bottomBadgeAfter.detected).toBe(false);
}
