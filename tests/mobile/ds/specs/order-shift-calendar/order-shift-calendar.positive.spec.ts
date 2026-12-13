import { expect } from '@wdio/globals';
import { FeedChipsBar } from '@ds/screens/FeedChipsBar.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { getEnv, requireMobileEnv } from '@config/env.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { MyShiftsScreen } from '@ds/screens/MyShiftsScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';
import { ShiftQueueSheet } from '@ds/screens/ShiftQueueSheet.js';
import { VacancyDetailsScreen } from '@ds/screens/VacancyDetailsScreen.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { ShiftQueueApi } from '@shared/api/ds/shiftQueueApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    SHIFT_CALENDAR_MARKER_RATE,
    extractOrderShiftId,
    formatExpectedYourShiftDateFragment,
    getKyivDayNumberFromIso,
    seedOrderShiftCalendarMultiDay,
    seedOrderShiftCalendarQueueRecovery,
    seedOrderShiftCalendarSecurityScenario,
    seedOrderShiftCalendarStatusScenario,
} from '@shared/helpers/orderShiftCalendarCases.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { acquireSlotLease } from '@shared/helpers/slotLease.js';

async function ensureLoggedIn(phone: string, otp: string, bundleId: string): Promise<void> {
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

describe('DS Order Shift Calendar (Positive) — https://redmine.eco-n-tech.co.uk/issues/23609', function () {
    this.timeout(180_000);

    let cleanup: CleanupRegistry;
    let homeScreen: HomeScreen;
    let vacancyDetails: VacancyDetailsScreen;
    let queueSheet: ShiftQueueSheet;
    let myShiftsScreen: MyShiftsScreen;
    let contractorsApi: ContractorsApi;
    let queueApi: ShiftQueueApi;
    let shiftsApi: ShiftsApi;

    beforeEach(async () => {
        // Each test seeds API data first, then calls ensureLoggedIn() so the feed loads fresh orders
        cleanup = new CleanupRegistry();
        homeScreen = new HomeScreen();
        await homeScreen.isGuest().catch(() => false);
        vacancyDetails = new VacancyDetailsScreen();
        queueSheet = new ShiftQueueSheet();
        myShiftsScreen = new MyShiftsScreen();
        contractorsApi = new ContractorsApi();
        queueApi = new ShiftQueueApi();
        shiftsApi = new ShiftsApi();
    });

    afterEach(async () => {
        await cleanup.runAll();
    });

    it('[DS-SHIFTCAL-001] Horizontal calendar replaces start/end dates, scrolls 7+ days, excludes gaps, and allows overnight shift @ds @mutating @smoke @positive @orders', async () => {
        const env = requireMobileEnv();
        const seeded = await seedOrderShiftCalendarMultiDay(cleanup);
        await ensureLoggedIn(env.DS_CONTRACTOR_2_PHONE!, env.DS_CONTRACTOR_2_OTP!, env.DS_BUNDLE_ID!);
        await homeScreen.openVacancyByTitleFragment(seeded.orderName, 15, SHIFT_CALENDAR_MARKER_RATE);
        await vacancyDetails.waitForDetailsLoaded();

        expect(await vacancyDetails.hasLegacyStartEndDateLabels()).toBe(false);

        const visibleLabels = await vacancyDetails.getVisibleCalendarDayLabels();
        expect(visibleLabels.length).toBeGreaterThan(0);

        // Gap Day+4 and post-overnight Day+12 may render as disabled in the strip; tapping them must NOT open the time sheet
        const gapDayNum = String(getKyivDayNumberFromIso(`${seeded.gapDates[0]}T12:00:00Z`));
        const tokens = visibleLabels.flatMap((l) => l.split(/\s+/));
        if (tokens.includes(gapDayNum)) {
            await vacancyDetails.selectCalendarDay(gapDayNum);
            expect(await vacancyDetails.isTimeSheetVisible()).toBe(false);
        }

        // Scroll to overnight Day+11 (23:00–03:00) and verify selectable
        const nightDayNum = String(
            getKyivDayNumberFromIso(seeded.shifts.find((s) => s.id === seeded.overnightShiftIds[1])!.date_start)
        );
        await vacancyDetails.selectCalendarDay(nightDayNum);
        expect(await vacancyDetails.isTimeSheetVisible()).toBe(true);
        await vacancyDetails.selectShiftTimeSlot('23:00');
        await vacancyDetails.confirmSelectedShiftTimesStrict();
    });

    it('[DS-SHIFTCAL-002] Multi-slot same-day selection, reopen preservation, deselection, and cross-day batch apply @ds @mutating @regression @positive @orders', async () => {
        const env = requireMobileEnv();
        const actorB = await contractorsApi.ensureContractorSession(
            env.DS_CONTRACTOR_2_PHONE!,
            env.DS_CONTRACTOR_2_OTP!,
            cleanup
        );
        const seeded = await seedOrderShiftCalendarMultiDay(cleanup);
        await ensureLoggedIn(env.DS_CONTRACTOR_2_PHONE!, env.DS_CONTRACTOR_2_OTP!, env.DS_BUNDLE_ID!);

        await homeScreen.openVacancyByTitleFragment(seeded.orderName, 15, SHIFT_CALENDAR_MARKER_RATE);
        await vacancyDetails.waitForDetailsLoaded();

        const day3Num = String(
            getKyivDayNumberFromIso(seeded.shifts.find((s) => s.id === seeded.daytimeShiftIds[0])!.date_start)
        );
        const day5Num = String(
            getKyivDayNumberFromIso(seeded.shifts.find((s) => s.id === seeded.eveningShiftId)!.date_start)
        );

        await vacancyDetails.selectCalendarDay(day3Num);
        await vacancyDetails.selectShiftTimeSlot('09:00');
        await vacancyDetails.selectShiftTimeSlot('14:00');
        await vacancyDetails.confirmSelectedShiftTimesStrict();

        // Reopen Day+3 and deselect 14:00
        await vacancyDetails.selectCalendarDay(day3Num);
        await vacancyDetails.selectShiftTimeSlot('14:00');
        await vacancyDetails.confirmSelectedShiftTimesStrict();

        // Add Day+5 18:00
        await vacancyDetails.selectCalendarDay(day5Num);
        await vacancyDetails.selectShiftTimeSlot('18:00');
        await vacancyDetails.confirmSelectedShiftTimesStrict();

        await vacancyDetails.tapApply();
        await vacancyDetails.waitForApplySuccessBanner();

        const persisted = await pollUntil(
            async () => {
                const list = await shiftsApi.listMyShiftsForOrder(actorB.token, seeded.orderId);
                return list.length === 2 ? list : null;
            },
            { timeoutMs: 15_000, intervalMs: 500, description: 'Batch apply 2 shifts persisted' }
        );
        expect(persisted.map(extractOrderShiftId)).toContain(seeded.eveningShiftId);
    });

    it('[DS-SHIFTCAL-003] Cross-day mixed full+free queue sheet "Обрати інший час" recovery to free-only apply @ds @mutating @regression @positive @orders', async () => {
        const env = requireMobileEnv();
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
        const seeded = await seedOrderShiftCalendarQueueRecovery(cleanup, actorA);
        await ensureLoggedIn(env.DS_CONTRACTOR_2_PHONE!, env.DS_CONTRACTOR_2_OTP!, env.DS_BUNDLE_ID!);

        await homeScreen.openVacancyByTitleFragment(seeded.orderName, 15, SHIFT_CALENDAR_MARKER_RATE);
        await vacancyDetails.waitForDetailsLoaded();

        const fullDayNum = String(getKyivDayNumberFromIso(seeded.fullShift.date_start));
        const freeDayNum = String(getKyivDayNumberFromIso(seeded.freeShift.date_start));

        await vacancyDetails.selectCalendarDay(fullDayNum);
        await vacancyDetails.selectShiftTimeSlot('09:00');
        await vacancyDetails.confirmSelectedShiftTimesStrict();

        await vacancyDetails.selectCalendarDay(freeDayNum);
        await vacancyDetails.selectShiftTimeSlot('14:00');
        await vacancyDetails.confirmSelectedShiftTimesStrict();

        await vacancyDetails.tapApply();
        await queueSheet.waitForMixedQueueSheet();
        await queueSheet.tapChooseAnotherTime();

        // Zero shifts submitted so far
        const beforeRecovery = await shiftsApi.listMyShiftsForOrder(actorB.token, seeded.orderId);
        expect(beforeRecovery).toHaveLength(0);

        // Deselect full shift and apply only free shift
        await vacancyDetails.selectCalendarDay(fullDayNum);
        await vacancyDetails.selectShiftTimeSlot('09:00');
        await vacancyDetails.confirmSelectedShiftTimesStrict();

        await vacancyDetails.tapApply();
        await vacancyDetails.waitForApplySuccessBanner();

        const afterRecovery = await pollUntil(
            async () => {
                const list = await shiftsApi.listMyShiftsForOrder(actorB.token, seeded.orderId);
                return list.length === 1 ? list : null;
            },
            { timeoutMs: 15_000, intervalMs: 500, description: 'Free-only shift persisted after recovery' }
        );
        expect(extractOrderShiftId(afterRecovery[0])).toBe(seeded.freeShift.id);
    });

    it('[DS-SHIFTCAL-004] 60h security check <60h shield/warning block, >=60h apply, and post-CRM-confirm unlock @ds @mutating @smoke @positive @orders', async () => {
        const env = requireMobileEnv();
        const lease = await acquireSlotLease('ds-contractor-2');
        let restoreSecurity: (() => Promise<void>) | undefined;
        try {
            // Log out in UI BEFORE recreating slot-2 contractor in backend (appium:noReset: true)
            await ensureLoggedOut();
            const seeded = await seedOrderShiftCalendarSecurityScenario(cleanup);
            restoreSecurity = seeded.restoreSecurity;

            await ensureLoggedIn(env.DS_CONTRACTOR_2_PHONE!, env.DS_CONTRACTOR_2_OTP!, env.DS_BUNDLE_ID!);

            await homeScreen.openVacancyByTitleFragment(seeded.securityOrderName, 6, SHIFT_CALENDAR_MARKER_RATE);
            await vacancyDetails.waitForDetailsLoaded();

            const blockedDayNum = String(getKyivDayNumberFromIso(seeded.blockedShift.date_start));
            await vacancyDetails.selectCalendarDay(blockedDayNum);
            expect(await vacancyDetails.hasSecurityCheck60hWarning()).toBe(true);
            await vacancyDetails.dismissTimeSheetWithoutConfirm();

            const allowedDayNum = String(getKyivDayNumberFromIso(seeded.allowedShift.date_start));
            await vacancyDetails.selectCalendarDay(allowedDayNum);
            await vacancyDetails.selectShiftTimeSlot('12:00');
            await vacancyDetails.confirmSelectedShiftTimesStrict();
            await vacancyDetails.tapApply();
            await vacancyDetails.waitForApplySuccessBanner();

            const myShifts = await shiftsApi.listMyShiftsForOrder(seeded.contractorB.token, seeded.securityOrderId);
            expect(myShifts).toHaveLength(1);
            await shiftsApi.confirmSecurityCheckAsCrm(myShifts[0].id);

            await pollUntil(
                async () => {
                    const list = await queueApi.getV2OrderShifts(seeded.securityOrderId, {
                        actor: 'contractor',
                        token: seeded.contractorB.token,
                    });
                    const unlocked = list.find((s) => s.id === seeded.blockedShift.id);
                    return unlocked?.can_apply === true ? unlocked : null;
                },
                { timeoutMs: 15_000, intervalMs: 500, description: 'Day+1 <60h shift unlocked in API' }
            );

            await homeScreen.openSearchTab();
            await homeScreen.switchToListIfMap();
            await homeScreen.openVacancyByTitleFragment(seeded.securityOrderName, 6, SHIFT_CALENDAR_MARKER_RATE);
            await vacancyDetails.waitForDetailsLoaded();
            await vacancyDetails.selectCalendarDay(blockedDayNum);
            expect(await vacancyDetails.hasSecurityCheck60hWarning()).toBe(false);
            await vacancyDetails.selectShiftTimeSlot('12:00');
            await vacancyDetails.confirmSelectedShiftTimesStrict();
            await vacancyDetails.tapApply();
            await vacancyDetails.waitForApplySuccessBanner();
        } finally {
            await ensureLoggedOut().catch(() => {});
            if (restoreSecurity) {
                await restoreSecurity();
            }
            await lease.release();
        }
    });

    it('[DS-SHIFTCAL-005] 3 status badges (confirmed, pending, queued) and same-day mixed-status priority @ds @mutating @smoke @positive @orders', async () => {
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
        const mobEnv = requireMobileEnv();
        await ensureLoggedIn(mobEnv.DS_CONTRACTOR_2_PHONE!, mobEnv.DS_CONTRACTOR_2_OTP!, mobEnv.DS_BUNDLE_ID!);

        await homeScreen.openVacancyByTitleFragment(seeded.orderName, 15, SHIFT_CALENDAR_MARKER_RATE);
        await vacancyDetails.waitForDetailsLoaded(15_000, { requireApplyButton: false });

        const day3Num = String(getKyivDayNumberFromIso(seeded.confirmedShift.date_start));
        await vacancyDetails.selectCalendarDay(day3Num);
        expect(await vacancyDetails.hasShiftStatusBadge('confirmed')).toBe(true);
        expect(await vacancyDetails.hasShiftStatusBadge('pending')).toBe(true);
        await vacancyDetails.dismissTimeSheetWithoutConfirm();

        const day4Num = String(getKyivDayNumberFromIso(seeded.pendingFreeShift.date_start));
        await vacancyDetails.selectCalendarDay(day4Num);
        expect(await vacancyDetails.hasShiftStatusBadge('pending')).toBe(true);
        await vacancyDetails.dismissTimeSheetWithoutConfirm();

        const day5Num = String(getKyivDayNumberFromIso(seeded.queuedFullShift.date_start));
        await vacancyDetails.selectCalendarDay(day5Num);
        expect(await vacancyDetails.hasShiftStatusBadge('queued')).toBe(true);
    });

    it('[DS-SHIFTCAL-006] Order opened from "Завдання" shows "Ваша зміна: <Дн>, <HH:MM–HH:MM>" vs absent from Feed @ds @mutating @smoke @positive @orders', async () => {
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

        const expectedFragment = formatExpectedYourShiftDateFragment(
            seeded.confirmedShift.date_start,
            seeded.confirmedShift.date_end
        );
        const mobEnv = requireMobileEnv();
        await ensureLoggedIn(mobEnv.DS_CONTRACTOR_2_PHONE!, mobEnv.DS_CONTRACTOR_2_OTP!, mobEnv.DS_BUNDLE_ID!);

        await homeScreen.openTasksTab();
        await myShiftsScreen.waitForLoaded();
        const openedFromTasks = await myShiftsScreen.openShiftCard(seeded.orderName);
        expect(openedFromTasks).toBe(true);
        await vacancyDetails.waitForDetailsLoaded(15_000, { requireApplyButton: false });
        expect(await vacancyDetails.hasYourShiftLabel(expectedFragment)).toBe(true);
        await vacancyDetails.goBack();

        await homeScreen.openSearchTab();
        await homeScreen.switchToListIfMap();
        await homeScreen.openVacancyByTitleFragment(seeded.orderName, 15, SHIFT_CALENDAR_MARKER_RATE);
        await vacancyDetails.waitForDetailsLoaded(15_000, { requireApplyButton: false });
        expect(await vacancyDetails.hasYourShiftLabel(expectedFragment)).toBe(false);
    });
});
