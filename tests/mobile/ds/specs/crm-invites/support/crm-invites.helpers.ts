import { expect } from '@wdio/globals';
import type { HomeScreen } from '@ds/screens/HomeScreen.js';
import type { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import type { MyShiftsScreen } from '@ds/screens/MyShiftsScreen.js';
import { pollUntil } from '@shared/helpers/polling.js';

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

    const bottomBadge = await pollUntil(
        async () => {
            const sample = await myShiftsScreen.hasTasksTabBadge({ expectPresent: true });
            return sample.detected ? sample : null;
        },
        {
            timeoutMs: 8_000,
            intervalMs: 800,
            description: 'orange pulsing badge on bottom "Завдання" tab',
        }
    );
    expect(bottomBadge.detected).toBe(true);

    await homeScreen.openTasksTab();
    await myShiftsScreen.waitForLoaded();

    const tabBadge = await pollUntil(
        async () => {
            const sample = await myShiftsScreen.hasInvitedTabBadge({ expectPresent: true });
            return sample.detected ? sample : null;
        },
        {
            timeoutMs: 8_000,
            intervalMs: 800,
            description: 'orange pulsing badge on "Пропозиції вам" tab',
        }
    );
    expect(tabBadge.detected).toBe(true);
}

export async function assertAllBadgesCleared(myShiftsScreen: MyShiftsScreen): Promise<void> {
    await myShiftsScreen.waitForLoaded();
    const tabBadgeAfter = await myShiftsScreen.hasInvitedTabBadge({ expectPresent: false });
    expect(tabBadgeAfter.detected).toBe(false);
    const bottomBadgeAfter = await myShiftsScreen.hasTasksTabBadge({ expectPresent: false });
    expect(bottomBadgeAfter.detected).toBe(false);
}
