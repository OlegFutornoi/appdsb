import { requireMobileEnv } from '@config/env.js';
import { FeedCalendarBar } from '@ds/screens/FeedCalendarBar.js';
import { FeedChipsBar } from '@ds/screens/FeedChipsBar.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';
import { ShiftQueueSheet } from '@ds/screens/ShiftQueueSheet.js';
import { VacancyDetailsScreen } from '@ds/screens/VacancyDetailsScreen.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { ShiftQueueApi } from '@shared/api/ds/shiftQueueApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { formatKyivCalendarButtonLabel } from '@shared/helpers/feedCalendarCases.js';

export const QUEUE_MOBILE_RATE = '237';

export const suiteState: { cleanup: CleanupRegistry; actorBVerifiedInUi: boolean } = {
    cleanup: new CleanupRegistry(),
    actorBVerifiedInUi: false,
};

const homeScreen = new HomeScreen();

const loginModal = new LoginModalScreen();

const profileScreen = new ProfileScreen();

const feedChipsBar = new FeedChipsBar();

const calendarBar = new FeedCalendarBar();

export const vacancyDetails = new VacancyDetailsScreen();

export const queueSheet = new ShiftQueueSheet();

export const shiftsApi = new ShiftsApi();

export const contractorsApi = new ContractorsApi();

export const queueApi = new ShiftQueueApi();

export const suiteCleanup = new CleanupRegistry();

export async function ensureLoggedIn(): Promise<void> {
    const env = requireMobileEnv();
    if (!env.DS_BUNDLE_ID || !env.DS_CONTRACTOR_2_PHONE || !env.DS_CONTRACTOR_2_OTP) {
        throw new Error('Missing DS_BUNDLE_ID or DS_CONTRACTOR_2_PHONE/OTP for DS shift-queue mobile tests');
    }
    await homeScreen.dismissOnboardingIfPresent();
    await feedChipsBar.dismissTransientOverlays();
    await homeScreen.waitForFeedLoaded(15_000);

    if (suiteState.actorBVerifiedInUi && !(await homeScreen.isGuest(1200))) {
        await homeScreen.openSearchTab();
        await homeScreen.switchToListIfMap();
        return;
    }

    if (await homeScreen.isGuest(1500)) {
        await homeScreen.openLoginModal();
        await loginModal.enterPhoneAndContinue(env.DS_CONTRACTOR_2_PHONE);
        await loginModal.enterOtpAndComplete(env.DS_CONTRACTOR_2_OTP, env.DS_BUNDLE_ID);
        await homeScreen.dismissOnboardingIfPresent();
        await homeScreen.waitForFeedLoaded(15_000);
    } else {
        await homeScreen.openProfileTab();
        if (await loginModal.isPhonePromptVisible(2500)) {
            await loginModal.enterPhoneAndContinue(env.DS_CONTRACTOR_2_PHONE);
            await loginModal.enterOtpAndComplete(env.DS_CONTRACTOR_2_OTP, env.DS_BUNDLE_ID);
            await homeScreen.dismissOnboardingIfPresent();
            await homeScreen.waitForFeedLoaded(15_000);
        } else if (await homeScreen.isGuest(1500)) {
            await homeScreen.openLoginModal();
            await loginModal.enterPhoneAndContinue(env.DS_CONTRACTOR_2_PHONE);
            await loginModal.enterOtpAndComplete(env.DS_CONTRACTOR_2_OTP, env.DS_BUNDLE_ID);
            await homeScreen.dismissOnboardingIfPresent();
            await homeScreen.waitForFeedLoaded(15_000);
        } else if (!(await profileScreen.hasPhoneDisplayed(env.DS_CONTRACTOR_2_PHONE))) {
            await profileScreen.logout();
            if (!(await loginModal.isPhonePromptVisible(2000))) {
                await homeScreen.openLoginModal();
            }
            await loginModal.enterPhoneAndContinue(env.DS_CONTRACTOR_2_PHONE);
            await loginModal.enterOtpAndComplete(env.DS_CONTRACTOR_2_OTP, env.DS_BUNDLE_ID);
            await homeScreen.dismissOnboardingIfPresent();
            await homeScreen.waitForFeedLoaded(15_000);
        }
    }
    suiteState.actorBVerifiedInUi = true;
    await homeScreen.openSearchTab();
    await homeScreen.switchToListIfMap();
}

export async function openSeededOrder(orderName: string, dayOffset: number): Promise<void> {
    const dayLabel = formatKyivCalendarButtonLabel(dayOffset);
    await calendarBar.waitForVisible(formatKyivCalendarButtonLabel(0), 10_000);
    await calendarBar.setDaySelected(dayLabel, true);
    await feedChipsBar.waitForFeedSettled(12_000);
    await homeScreen.openVacancyByTitleFragment(orderName, 6, QUEUE_MOBILE_RATE);
    await vacancyDetails.waitForLoaded(15_000);
}
