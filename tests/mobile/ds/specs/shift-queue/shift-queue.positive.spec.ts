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
import { pollUntil } from '@shared/helpers/polling.js';
import { seedShiftQueueScenario } from '@shared/helpers/shiftQueueCases.js';

const QUEUE_MOBILE_RATE = '237';

describe(
    [
        'DS Mobile Shift Queue (Positive) — https://redmine.eco-n-tech.co.uk/issues/23610',
        '@ds', // product
        '@mutating', // safety
        '@smoke', // level
        '@positive', // type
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
                throw new Error('Missing DS_BUNDLE_ID or DS_CONTRACTOR_2_PHONE/OTP for DS shift-queue mobile suite');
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

        it('[DS-QUEUE-001] single full shift opens queue sheet with №1 and "Чекати в черзі" persists queued application in backend', async () => {
            await allure.addFeature('Mobile Shift Queue');
            await allure.addSeverity('critical');

            const dayOffset = 3;
            const scenario = await seedShiftQueueScenario({
                testId: `DS-QUEUE-001-${Date.now()}`,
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
            expect(await queueSheet.isInfoBodyDisplayed()).toBe(true);
            expect(await queueSheet.hasShiftChipMatching(scenario.fullShiftTimeLabel)).toBe(true);

            await queueSheet.tapWaitInQueue();
            await vacancyDetails.waitForApplySuccessBanner();

            // Dual verification: backend persists queued application without over-assignment
            const updatedFull = await pollUntil(
                async () => {
                    const list = await queueApi.getV2OrderShifts(scenario.orderId, { actor: 'anon' });
                    const s = list.find((item) => item.id === scenario.fullShiftId);
                    return s && s.applications_count === 1 ? s : null;
                },
                { timeoutMs: 15_000, intervalMs: 500, description: 'S_FULL applications_count === 1 after UI queue' }
            );
            expect(updatedFull.assigned_count).toBe(1);
            expect(updatedFull.is_full).toBe(true);

            const myShifts = await shiftsApi.listMyShiftsForOrder(scenario.actorB.token, scenario.orderId);
            expect(myShifts.length).toBe(1);
            expect(['applied', 'security_check']).toContain(myShifts[0]?.status);
        });

        it('[DS-QUEUE-002] mixed full + free shift selection opens mixed queue sheet and "Чекати в черзі" submits both shifts', async () => {
            await allure.addFeature('Mobile Shift Queue');
            await allure.addSeverity('critical');

            const dayOffset = 4;
            const scenario = await seedShiftQueueScenario({
                testId: `DS-QUEUE-002-${Date.now()}`,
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
            expect(await queueSheet.isInfoBodyDisplayed()).toBe(true);
            expect(await queueSheet.hasShiftChipMatching(scenario.fullShiftTimeLabel)).toBe(true);
            expect(await queueSheet.hasShiftChipMatching(scenario.freeShiftTimeLabel)).toBe(true);

            await queueSheet.tapWaitInQueue();
            await vacancyDetails.waitForApplySuccessBanner();

            // Dual verification: BOTH full and free shifts persisted in backend
            const myShifts = await pollUntil(
                async () => {
                    const list = await shiftsApi.listMyShiftsForOrder(scenario.actorB.token, scenario.orderId);
                    return list.length === 2 ? list : null;
                },
                { timeoutMs: 15_000, intervalMs: 500, description: '2 contractor shifts persisted after mixed apply' }
            );
            expect(myShifts.length).toBe(2);

            const v2Shifts = await queueApi.getV2OrderShifts(scenario.orderId, { actor: 'anon' });
            const fullShift = v2Shifts.find((s) => s.id === scenario.fullShiftId);
            expect(fullShift?.assigned_count).toBe(1);
            expect(fullShift?.applications_count).toBe(1);
        });

        it('[DS-QUEUE-003] free shift (is_full=false) bypasses queue sheet and submits directly', async () => {
            await allure.addFeature('Mobile Shift Queue');
            await allure.addSeverity('normal');

            const dayOffset = 5;
            const scenario = await seedShiftQueueScenario({
                testId: `DS-QUEUE-003-${Date.now()}`,
                cleanup,
                dayOffset,
                includePartialShift: false,
                hourlyRate: QUEUE_MOBILE_RATE,
            });

            await openSeededOrder(scenario.orderName, dayOffset);
            await vacancyDetails.selectDayByNumber(scenario.primaryDayNumber);
            await vacancyDetails.selectShiftTimeSlot(scenario.freeShiftTimeLabel);
            await vacancyDetails.confirmSelectedShiftTimes();
            await vacancyDetails.tapApply();

            expect(await queueSheet.isVisible(2000)).toBe(false);
            await vacancyDetails.waitForApplySuccessBanner();

            const myShifts = await pollUntil(
                async () => {
                    const list = await shiftsApi.listMyShiftsForOrder(scenario.actorB.token, scenario.orderId);
                    return list.length === 1 ? list : null;
                },
                { timeoutMs: 15_000, intervalMs: 500, description: '1 free shift persisted without queue sheet' }
            );
            expect(myShifts.length).toBe(1);
        });
    }
);
