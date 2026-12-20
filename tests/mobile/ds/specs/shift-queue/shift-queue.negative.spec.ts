import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { seedShiftQueueScenario } from '@shared/helpers/shiftQueueCases.js';
import {
    QUEUE_MOBILE_RATE,
    contractorsApi,
    suiteCleanup,
    ensureLoggedIn,
    openSeededOrder,
    vacancyDetails,
    queueSheet,
    shiftsApi,
    queueApi,
    suiteState,
} from '@tests/mobile/ds/specs/shift-queue/support/shift-queue.negative.support.js';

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
            suiteState.cleanup = new CleanupRegistry();
            const env = requireMobileEnv();
            if (env.DS_BUNDLE_ID) {
                await relaunchApp(env.DS_BUNDLE_ID);
            }
            await ensureLoggedIn();
        });

        afterEach(async () => {
            await suiteState.cleanup.runAll();
        });

        it('[DS-QUEUE-004] tapping "Обрати інший час" on single full shift closes queue sheet and submits zero applications', async () => {
            await allure.addFeature('Mobile Shift Queue');
            await allure.addSeverity('critical');

            const dayOffset = 3;
            const scenario = await seedShiftQueueScenario({
                testId: `DS-QUEUE-004-${Date.now()}`,
                cleanup: suiteState.cleanup,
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
                cleanup: suiteState.cleanup,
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
