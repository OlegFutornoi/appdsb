import { expect } from '@wdio/globals';
import { getEnv, requireMobileEnv } from '@config/env.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';
import { ShiftQueueSheet } from '@ds/screens/ShiftQueueSheet.js';
import { VacancyDetailsScreen } from '@ds/screens/VacancyDetailsScreen.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { ShiftQueueApi } from '@shared/api/ds/shiftQueueApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    SHIFT_CALENDAR_MARKER_RATE,
    getKyivDayNumberFromIso,
    seedOrderShiftCalendarMultiDay,
    seedOrderShiftCalendarQueueRecovery,
    seedOrderShiftCalendarStatusScenario,
} from '@shared/helpers/orderShiftCalendarCases.js';

async function ensureLoggedIn(phone: string, otp: string, bundleId: string): Promise<void> {
    const home = new HomeScreen();
    const loginModal = new LoginModalScreen();
    await home.dismissOnboardingIfPresent();
    await home.waitForLoaded();
    if (await home.isGuest()) {
        await home.openLoginModal();
        await loginModal.enterPhoneAndContinue(phone);
        await loginModal.enterOtpAndComplete(otp, bundleId);
        await home.dismissOnboardingIfPresent();
    }
    await home.openSearchTab();
    await home.switchToListIfMap();
}

async function ensureLoggedOut(): Promise<void> {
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

describe('DS Order Shift Calendar (Negative) — https://redmine.eco-n-tech.co.uk/issues/23609', function () {
    this.timeout(180_000);

    let cleanup: CleanupRegistry;
    let homeScreen: HomeScreen;
    let vacancyDetails: VacancyDetailsScreen;
    let queueSheet: ShiftQueueSheet;
    let contractorsApi: ContractorsApi;
    let queueApi: ShiftQueueApi;
    let shiftsApi: ShiftsApi;

    beforeEach(async () => {
        cleanup = new CleanupRegistry();
        homeScreen = new HomeScreen();
        vacancyDetails = new VacancyDetailsScreen();
        queueSheet = new ShiftQueueSheet();
        contractorsApi = new ContractorsApi();
        queueApi = new ShiftQueueApi();
        shiftsApi = new ShiftsApi();
        const env = requireMobileEnv();
        await ensureLoggedIn(env.DS_CONTRACTOR_2_PHONE!, env.DS_CONTRACTOR_2_OTP!, env.DS_BUNDLE_ID!);
    });

    afterEach(async () => {
        await cleanup.runAll();
    });

    it('[DS-SHIFTCAL-007] Zero-selection and dismissed time-sheet tap apply sends zero backend applications @ds @mutating @regression @negative @orders', async () => {
        const env = requireMobileEnv();
        const actorB = await contractorsApi.ensureContractorSession(
            env.DS_CONTRACTOR_2_PHONE!,
            env.DS_CONTRACTOR_2_OTP!,
            cleanup
        );
        const seeded = await seedOrderShiftCalendarMultiDay(cleanup);

        await homeScreen.openVacancyByTitleFragment(seeded.orderName, 6, SHIFT_CALENDAR_MARKER_RATE);
        await vacancyDetails.waitForDetailsLoaded();

        const day3Num = String(
            getKyivDayNumberFromIso(seeded.shifts.find((s) => s.id === seeded.daytimeShiftIds[0])!.date_start)
        );
        await vacancyDetails.selectCalendarDay(day3Num);
        await vacancyDetails.selectShiftTimeSlot('09:00');
        await vacancyDetails.dismissTimeSheetWithoutConfirm();

        await vacancyDetails.tapApplyWithoutSelectingShift();
        const myShifts = await shiftsApi.listMyShiftsForOrder(actorB.token, seeded.orderId);
        expect(myShifts).toHaveLength(0);
    });

    it('[DS-SHIFTCAL-008] Guest browses horizontal calendar & time sheet without crash and apply opens login modal @ds @mutating @regression @negative @orders', async () => {
        const env = requireMobileEnv();
        const loginModal = new LoginModalScreen();
        try {
            await ensureLoggedOut();
            const seeded = await seedOrderShiftCalendarMultiDay(cleanup);

            await homeScreen.openVacancyByTitleFragment(seeded.orderName, 6, SHIFT_CALENDAR_MARKER_RATE);
            await vacancyDetails.waitForDetailsLoaded();

            const day3Num = String(
                getKyivDayNumberFromIso(seeded.shifts.find((s) => s.id === seeded.daytimeShiftIds[0])!.date_start)
            );
            await vacancyDetails.selectCalendarDay(day3Num);
            await vacancyDetails.selectShiftTimeSlot('09:00');
            await vacancyDetails.confirmSelectedShiftTimesStrict();
            await vacancyDetails.tapApply();

            const modalShown =
                (await loginModal.isPhonePromptVisible(4000)) || (await vacancyDetails.hasTextDisplayed('Увійти'));
            expect(modalShown).toBe(true);
        } finally {
            await relaunchApp(env.DS_BUNDLE_ID!).catch(() => {});
        }
    });

    it('[DS-SHIFTCAL-009] Already-confirmed/pending/queued shifts cannot be duplicate-submitted @ds @mutating @regression @negative @orders', async () => {
        const env = getEnv();
        const actorA = await contractorsApi.ensureContractorSession(
            env.DS_CONTRACTOR_1_PHONE!,
            env.DS_CONTRACTOR_1_OTP!,
            cleanup
        );
        const actorB = await contractorsApi.ensureContractorSession(
            env.DS_CONTRACTOR_2_PHONE!,
            env.DS_CONTRACTOR_2_OTP!,
            cleanup
        );
        const seeded = await seedOrderShiftCalendarStatusScenario(cleanup, actorA, actorB);

        await homeScreen.openVacancyByTitleFragment(seeded.orderName, 6, SHIFT_CALENDAR_MARKER_RATE);
        await vacancyDetails.waitForDetailsLoaded(15_000, { requireApplyButton: false });
        expect(await vacancyDetails.isApplyButtonVisible(2000)).toBe(false);
    });

    it('[DS-SHIFTCAL-010] Stale-full race when Actor A fills a free shift between opening Order Details and tapping apply @ds @mutating @regression @negative @orders', async () => {
        const env = getEnv();
        const actorA = await contractorsApi.ensureContractorSession(
            env.DS_CONTRACTOR_1_PHONE!,
            env.DS_CONTRACTOR_1_OTP!,
            cleanup
        );
        const seeded = await seedOrderShiftCalendarQueueRecovery(cleanup, actorA, { includeRaceShift: true });

        await homeScreen.openVacancyByTitleFragment(seeded.orderName, 6, SHIFT_CALENDAR_MARKER_RATE);
        await vacancyDetails.waitForDetailsLoaded();

        const raceDayNum = String(getKyivDayNumberFromIso(seeded.raceShift!.date_start));
        await vacancyDetails.selectCalendarDay(raceDayNum);
        await vacancyDetails.selectShiftTimeSlot('10:00');
        await vacancyDetails.confirmSelectedShiftTimesStrict();

        // Actor A fills S_RACE while Actor B is on Order Details
        const raceApplyId = await shiftsApi.applyToShiftAsContractor(
            actorA.token,
            seeded.raceShift!.id,
            seeded.orderId
        );
        await shiftsApi.resolveSecurityCheckIfNeeded(actorA.token, raceApplyId);
        await shiftsApi.assignContractorShiftAsHr(actorA.contractorId, raceApplyId);

        await vacancyDetails.tapApply();
        expect(await queueSheet.isVisible()).toBe(true);

        const v2After = await queueApi.getV2OrderShifts(seeded.orderId, { actor: 'anon' });
        const raceAfter = v2After.find((s) => s.id === seeded.raceShift!.id);
        expect(raceAfter?.assigned_count).toBe(1);
    });
});
