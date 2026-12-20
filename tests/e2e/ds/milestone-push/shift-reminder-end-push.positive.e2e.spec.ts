import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import {
    createFreshContractorViaApi,
    drainIosSyslog,
    loginContractorInUi,
    persistAndAttachRatingTelemetry,
} from '@shared/helpers/appRatingFlow.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    computeNextBeatAlignedSchedule,
    snapshotExistingIosPushes,
    verifyDevicePushTokenRegistered,
    waitForAppPush,
} from '@shared/helpers/milestonePushDiagnostics.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { REMINDER_END_KEYWORDS } from '@tests/e2e/ds/milestone-push/support/shift-reminder-end-push.positive.e2e.support.js';

describe('E2E Push Notifications — Shift End Reminder 5m Before End (REMINDER_END) @e2e @ds @regression @positive @mutating @orders', () => {
    let cleanup: CleanupRegistry;

    beforeEach(() => {
        cleanup = new CleanupRegistry();
    });

    afterEach(async () => {
        await cleanup.runAll();
    });

    it('[E2E-PUSH-003] should deliver REMINDER_END push ("Завершення зміни 🙌🏻") 5 min before date_end while shift is in working state', async () => {
        await allure.addFeature('Push Notifications E2E');
        await allure.addSeverity('critical');

        // 1. Register fresh Contractor 2 via API & log in on real iPhone (registers push token)
        const ctx = await createFreshContractorViaApi('E2E-PUSH-003', 2, cleanup);
        const notificationsApi = new NotificationsApi();
        await loginContractorInUi(ctx);

        const deviceToken = await verifyDevicePushTokenRegistered(notificationsApi, ctx.contractorToken, ctx.telemetry);
        expect(deviceToken.registered).toBe(true);

        // 2. Compute Beat-aligned short shift: date_start = now + 1m, date_end = nextBeatTick (*/5) + 5m
        const beatSchedule = computeNextBeatAlignedSchedule({
            minLeadSeconds: 60,
            endOffsetMinutesAfterBeat: 5,
        });
        ctx.telemetry.setEntity('beatSchedule', beatSchedule);
        ctx.telemetry.logStep(
            2,
            `Beat-aligned short shift: ${beatSchedule.dateStr} ${beatSchedule.startTime}-${beatSchedule.endTime} | nextBeatTick=${beatSchedule.nextBeatTickIso}`
        );

        // 3. Fast API setup: HR creates short shift -> CRM approves -> Contractor applies -> HR assigns -> Contractor starts (working)
        const category = ctx.categories[0];
        const { order, shiftId } = await ctx.telemetry.measure('1.hr_create_short_shift', () =>
            ctx.ordersApi.createVacancyAsHr({
                categoryId: category.id,
                categoryName: category.name,
                testId: 'E2E-PUSH-003',
                city: ctx.city,
                hourlyRate: String(ctx.baseHourlyRate),
                explicitSchedule: {
                    dateStr: beatSchedule.dateStr,
                    startTime: beatSchedule.startTime,
                    endTime: beatSchedule.endTime,
                },
                trackOrder: true,
            })
        );
        cleanup.registerIf(ctx.shiftCfg.cleanupAfterTest, `Cleanup Order (${order.id})`, async () => {
            await ctx.ordersApi.cleanupOrderAsCrm(order.id);
        });

        const moderated = await ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active');
        expect(moderated.status).toBe('active');

        await ctx.shiftsApi.applyToShiftAsContractor(ctx.contractorToken, shiftId);
        const appliedShift = await pollUntil(
            () => ctx.shiftsApi.findContractorShiftForOrder(ctx.contractorToken, order.id),
            { timeoutMs: 15_000, intervalMs: 1000, description: `contractor_shift for order ${order.id}` }
        );
        const contractorShiftId = appliedShift.id;

        const secRes = await ctx.shiftsApi.resolveSecurityCheckIfNeeded(ctx.contractorToken, contractorShiftId);
        expect(secRes.detail.status).toBe('applied');

        await ctx.shiftsApi.assignContractorShiftAsHr(ctx.contractorId, contractorShiftId);

        // Start shift via API so it is in WORKING_STATES well before nextBeatTick
        const started = await ctx.telemetry.measure('2.contractor_start_shift_api', () =>
            ctx.shiftsApi.transitShiftAsContractor(ctx.contractorToken, contractorShiftId, 'start')
        );
        expect(started.status).toBe('working');
        ctx.telemetry.logStep(
            3,
            `Shift started (working): csId=${contractorShiftId} | waiting for Beat tick ${beatSchedule.nextBeatTickIso}`
        );

        // 4. Snapshot Notification Center & drain syslog, then wait through nextBeatTick + 90s for REMINDER_END push
        const preEventSnapshot = await snapshotExistingIosPushes(ctx.bundleId);
        await drainIosSyslog();

        const dynamicTimeoutMs = Math.max(90_000, beatSchedule.nextBeatTickMs - Date.now() + 90_000);
        const pushResult = await waitForAppPush({
            testId: 'E2E-PUSH-003',
            pushName: 'REMINDER_END',
            bundleId: ctx.bundleId,
            expectedKeywords: REMINDER_END_KEYWORDS,
            preEventSnapshot,
            telemetry: ctx.telemetry,
            timeoutMs: dynamicTimeoutMs,
            intervalMs: 4000,
            screenshotName: '01-reminder-end-push.png',
        });

        // 5. Complete the shift cleanly in DS iOS UI (fallback to API if timer already expired) + HR confirm
        await allure.step('Finish active shift in DS iOS UI and confirm via HR API', async () => {
            try {
                await relaunchApp(ctx.bundleId);
                await ctx.homeScreen.waitForLoaded();
                await ctx.homeScreen.openShiftTab();
                await ctx.activeShiftScreen.waitForWorkingState(10_000);
                await ctx.activeShiftScreen.tapStopShift();
                await ctx.activeShiftScreen.waitForCompletedSummary(15_000);
                const reportedInUi = await ctx.activeShiftScreen.tapSendForReview();
                if (!reportedInUi) {
                    await ctx.shiftsApi.transitShiftAsContractor(ctx.contractorToken, contractorShiftId, 'report');
                }
            } catch (uiErr) {
                ctx.telemetry.recordAnomaly(
                    'warning',
                    'IOS_STOP_SHIFT_UI_FALLBACK',
                    `UI stop/report failed (${uiErr instanceof Error ? uiErr.message : String(uiErr)}); falling back to API`
                );
                const detail = await ctx.shiftsApi.getContractorShiftDetail(ctx.contractorToken, contractorShiftId);
                if (detail.status === 'working' || detail.status === 'paused') {
                    await ctx.shiftsApi.transitShiftAsContractor(ctx.contractorToken, contractorShiftId, 'stop');
                }
                const afterStop = await ctx.shiftsApi.getContractorShiftDetail(ctx.contractorToken, contractorShiftId);
                if (afterStop.status === 'completed') {
                    await ctx.shiftsApi.transitShiftAsContractor(ctx.contractorToken, contractorShiftId, 'report');
                }
            }

            await ctx.shiftsApi.rateShiftAsHr(contractorShiftId, 5, 'Зміну успішно завершено після нагадування.');
            const agreed = await ctx.shiftsApi.confirmShiftAsHr(contractorShiftId, 'agreed');
            expect(agreed.status).toBe('agreed');
        });

        await persistAndAttachRatingTelemetry(ctx);

        // 6. Binary PASS / FAIL assertion on REMINDER_END push delivery
        if (!pushResult.delivered) {
            throw new Error(
                `REMINDER_END push ("Завершення зміни 🙌🏻") was NOT delivered to iOS after Beat tick ${beatSchedule.nextBeatTickIso} (newIosPushes=${pushResult.allNewIosPushes.length}, toworkSyslogNotifs=${pushResult.toworkRemoteNotifSyslogLines.length}). See logs/e2e-push-003-reminder_end-push.json`
            );
        }
        expect(pushResult.delivered).toBe(true);
    });
});
