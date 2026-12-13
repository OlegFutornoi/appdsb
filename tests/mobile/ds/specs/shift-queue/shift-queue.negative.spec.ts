import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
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
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { formatKyivCalendarButtonLabel } from '@shared/helpers/feedCalendarCases.js';
import { seedShiftQueueScenario } from '@shared/helpers/shiftQueueCases.js';

const QUEUE_MOBILE_RATE = '237';

describe(
    [
        'DS Mobile Shift Queue (Negative / Cancel Flows) — https://redmine.eco-n-tech.co.uk/issues/23610',
        '@ds', // product
        '@mutating', // safety
        '@regression', // level
        '@negative', // type
        '@orders', // feature
    ].join(' '),
    () => {
        const homeScreen = new HomeScreen();
        const loginModal = new LoginModalScreen();
        const profileScreen = new ProfileScreen();
        const feedChipsBar = new FeedChipsBar();
        const calendarBar = new FeedCalendarBar();
        const vacancyDetails = new VacancyDetailsScreen();
        const queueSheet = new ShiftQueueSheet();
        const shiftsApi = new ShiftsApi();
        const contractorsApi = new ContractorsApi();
        const queueApi = new ShiftQueueApi();
        const suiteCleanup = new CleanupRegistry();
        let cleanup = new CleanupRegistry();
        let actorBVerifiedInUi = false;

        async function ensureLoggedIn(): Promise<void> {
            const env = requireMobileEnv();
            if (!env.DS_BUNDLE_ID || !env.DS_CONTRACTOR_2_PHONE || !env.DS_CONTRACTOR_2_OTP) {
                throw new Error('Missing DS_BUNDLE_ID or DS_CONTRACTOR_2_PHONE/OTP for DS shift-queue mobile tests');
            }
            await homeScreen.dismissOnboardingIfPresent();
            await feedChipsBar.dismissTransientOverlays();
            await homeScreen.waitForFeedLoaded(15_000);

            if (actorBVerifiedInUi && !(await homeScreen.isGuest(1200))) {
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
            actorBVerifiedInUi = true;
            await homeScreen.openSearchTab();
            await homeScreen.switchToListIfMap();
        }

        async function openSeededOrder(orderName: string, dayOffset: number): Promise<void> {
            const dayLabel = formatKyivCalendarButtonLabel(dayOffset);
            await calendarBar.waitForVisible(formatKyivCalendarButtonLabel(0), 10_000);
            await calendarBar.setDaySelected(dayLabel, true);
            await feedChipsBar.waitForFeedSettled(12_000);
            await homeScreen.openVacancyByTitleFragment(orderName, 6, QUEUE_MOBILE_RATE);
            await vacancyDetails.waitForLoaded(15_000);
        }

        before(async () => {
            const env = requireMobileEnv();
            if (!env.DS_BUNDLE_ID || !env.DS_CONTRACTOR_2_PHONE || !env.DS_CONTRACTOR_2_OTP) {
                throw new Error('Missing DS_BUNDLE_ID or DS_CONTRACTOR_2_PHONE/OTP for DS shift-queue negative suite');
            }
            await contractorsApi.ensureContractorSession(
                env.DS_CONTRACTOR_2_PHONE,
                env.DS_CONTRACTOR_2_OTP,
                suiteCleanup
            );
            await relaunchApp(env.DS_BUNDLE_ID);
        });

        after(async () => {
            await suiteCleanup.runAll();
        });

        beforeEach(async () => {
            cleanup = new CleanupRegistry();
            const env = requireMobileEnv();
            if (env.DS_BUNDLE_ID) {
                await relaunchApp(env.DS_BUNDLE_ID);
            }
            await ensureLoggedIn();
        });

        afterEach(async () => {
            await cleanup.runAll();
        });

        it('[DS-QUEUE-004] tapping "Обрати інший час" on single full shift closes queue sheet and submits zero applications', async () => {
            await allure.addFeature('Mobile Shift Queue');
            await allure.addSeverity('critical');

            const dayOffset = 3;
            const scenario = await seedShiftQueueScenario({
                testId: `DS-QUEUE-004-${Date.now()}`,
                cleanup,
                dayOffset,
                includePartialShift: false,
                hourlyRate: QUEUE_MOBILE_RATE,
            });

            await openSeededOrder(scenario.orderName, dayOffset);
            await vacancyDetails.selectDayByNumber(scenario.primaryDayNumber);
            await vacancyDetails.selectShiftTimeSlot(scenario.fullShiftTimeLabel);
            await vacancyDetails.confirmSelectedShiftTimes();
            await vacancyDetails.tapApply();

            await queueSheet.waitForSingleQueueSheet(1);
            await queueSheet.tapChooseAnotherTime();
            await queueSheet.waitForDismissed();
            expect(await vacancyDetails.isApplyButtonVisible()).toBe(true);

            // Backend must confirm ZERO applications were sent
            const myShifts = await shiftsApi.listMyShiftsForOrder(scenario.actorB.token, scenario.orderId);
            expect(myShifts).toEqual([]);

            const v2Shifts = await queueApi.getV2OrderShifts(scenario.orderId, { actor: 'anon' });
            const fullShift = v2Shifts.find((s) => s.id === scenario.fullShiftId);
            expect(fullShift?.applications_count).toBe(0);
        });

        it('[DS-QUEUE-005] tapping "Обрати інший час" on mixed full + free selection submits ZERO shifts (neither full nor free)', async () => {
            await allure.addFeature('Mobile Shift Queue');
            await allure.addSeverity('critical');

            const dayOffset = 4;
            const scenario = await seedShiftQueueScenario({
                testId: `DS-QUEUE-005-${Date.now()}`,
                cleanup,
                dayOffset,
                includePartialShift: false,
                hourlyRate: QUEUE_MOBILE_RATE,
            });

            await openSeededOrder(scenario.orderName, dayOffset);
            await vacancyDetails.selectDayByNumber(scenario.primaryDayNumber);
            await vacancyDetails.selectShiftTimeSlot(scenario.fullShiftTimeLabel);
            await vacancyDetails.selectShiftTimeSlot(scenario.freeShiftTimeLabel);
            await vacancyDetails.confirmSelectedShiftTimes();
            await vacancyDetails.tapApply();

            await queueSheet.waitForMixedQueueSheet();
            await queueSheet.tapChooseAnotherTime();
            await queueSheet.waitForDismissed();
            expect(await vacancyDetails.isApplyButtonVisible()).toBe(true);

            // Critical requirement (#23610#note-3/#note-4): neither full nor free shifts may be sent
            const myShifts = await shiftsApi.listMyShiftsForOrder(scenario.actorB.token, scenario.orderId);
            expect(myShifts).toEqual([]);

            const v2Shifts = await queueApi.getV2OrderShifts(scenario.orderId, { actor: 'anon' });
            const fullShift = v2Shifts.find((s) => s.id === scenario.fullShiftId);
            const freeShift = v2Shifts.find((s) => s.id === scenario.freeShiftId);
            expect(fullShift?.applications_count).toBe(0);
            expect(freeShift?.applications_count).toBe(0);
        });
    }
);
