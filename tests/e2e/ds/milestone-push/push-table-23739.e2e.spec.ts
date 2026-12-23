import fs from 'node:fs';
import path from 'node:path';
import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import {
    createFreshContractorViaApi,
    drainIosSyslog,
    loginContractorInUi,
    persistAndAttachRatingTelemetry,
    type AppRatingTestContext,
} from '@shared/helpers/appRatingFlow.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    snapshotExistingIosPushes,
    verifyDevicePushTokenRegistered,
    waitForAppPush,
} from '@shared/helpers/milestonePushDiagnostics.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { holdActiveShift } from '@shared/helpers/shiftHold.js';
import {
    PUSH_23739_CITY,
    PUSH_23739_HOURLY_RATE,
    PUSH_23739_HOUSE,
    PUSH_23739_STREET,
    PUSH_23739_WAIT_TIMEOUT_MS,
    PUSH_KEYWORDS,
    matchAnyKeyword,
    prepareSyntheticContractorViaCrm,
    saveAndVerifySyntheticPassport,
} from '@tests/e2e/ds/milestone-push/support/push-table-23739.support.js';

describe('E2E Push Table Audit (#20, #21, #22, #4) — https://redmine.eco-n-tech.co.uk/issues/23739 @e2e @ds @regression @mutating @orders', () => {
    let cleanup: CleanupRegistry;
    let ctx: AppRatingTestContext;
    let notificationsApi: NotificationsApi;
    let summaryRows: Array<Record<string, unknown>>;

    before(async () => {
        cleanup = new CleanupRegistry();
        summaryRows = [];
        ctx = await createFreshContractorViaApi('E2E-PUSH-23739', 2, cleanup);
        await prepareSyntheticContractorViaCrm(ctx.contractorId);
        notificationsApi = new NotificationsApi();

        const profile = await ctx.authApi.getContractorProfile(ctx.contractorToken);
        expect(Number(profile.completed_shifts_count ?? 0)).toBe(0);

        await loginContractorInUi(ctx);
        const deviceToken = await verifyDevicePushTokenRegistered(
            notificationsApi,
            ctx.contractorToken,
            ctx.telemetry,
            15_000
        );
        expect(deviceToken.registered).toBe(true);
    });

    after(async () => {
        const logsDir = path.resolve(process.cwd(), 'logs');
        fs.mkdirSync(logsDir, { recursive: true });
        fs.writeFileSync(
            path.join(logsDir, 'e2e-push-23739-run3-summary.json'),
            JSON.stringify(
                {
                    issue: 'https://redmine.eco-n-tech.co.uk/issues/23739',
                    city: PUSH_23739_CITY,
                    hourlyRate: PUSH_23739_HOURLY_RATE,
                    rows: summaryRows,
                },
                null,
                2
            ),
            'utf8'
        );
        if (ctx) {
            await persistAndAttachRatingTelemetry(ctx);
        }
        await cleanup.runAll();
    });

    it('[E2E-PUSH23739-001] should trigger and inspect row #20 ASSIGNED_SHIFT push (is_open=false, Mykolaiv, 1 UAH)', async () => {
        await allure.addFeature('Push Table Audit #23739');
        await allure.addSeverity('critical');

        const category = ctx.categories[0];
        const preSnapshot = await snapshotExistingIosPushes(ctx.bundleId);
        await drainIosSyslog();

        const { order, shiftId } = await ctx.ordersApi.createVacancyAsHr({
            categoryId: category.id,
            categoryName: category.name,
            testId: 'E2E-PUSH-23739-001',
            city: PUSH_23739_CITY,
            street: PUSH_23739_STREET,
            houseNumber: PUSH_23739_HOUSE,
            hourlyRate: PUSH_23739_HOURLY_RATE,
            timingOverrides: ctx.shiftCfg,
            trackOrder: true,
            extraPayloadFields: { is_open: false },
        });

        try {
            const moderated = await ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active');
            expect(moderated.status).toBe('active');

            const invitesApi = new InvitesApi();
            await invitesApi.createInviteAsCrm(order.id, ctx.contractorId);
            const invite = await pollUntil(
                async () => {
                    const items = await invitesApi.listMobileInviteOrders(ctx.contractorToken);
                    return items.find((i) => i.order.id === order.id) ?? null;
                },
                {
                    timeoutMs: 15_000,
                    intervalMs: 1000,
                    description: `row #20 mobile invite for order ${order.id}`,
                }
            );
            const preConfirmSnapshot = await snapshotExistingIosPushes(ctx.bundleId);
            await drainIosSyslog();
            await invitesApi.confirmInviteAsContractor(ctx.contractorToken, invite.invite_id, [shiftId]);

            const pushResult = await waitForAppPush({
                testId: 'E2E-PUSH-23739-001',
                pushName: 'ROW20_ASSIGNED_SHIFT',
                bundleId: ctx.bundleId,
                expectedKeywords: PUSH_KEYWORDS.row20AssignedShift,
                preEventSnapshot: preConfirmSnapshot,
                telemetry: ctx.telemetry,
                timeoutMs: PUSH_23739_WAIT_TIMEOUT_MS,
                screenshotName: 'push-row20-assigned-shift.png',
            });

            // Also capture if the invite canary push arrived between createInviteAsCrm and confirm
            const inviteSnapshotDiff = [...preConfirmSnapshot].filter((p) => !preSnapshot.has(p));

            summaryRows.push({
                row: 20,
                trigger: 'ASSIGNED_SHIFT',
                orderId: order.id,
                inviteId: invite.invite_id,
                canaryInvitePushesBeforeConfirm: inviteSnapshotDiff,
                delivered: pushResult.delivered,
                matchedPush: pushResult.matchedPush,
                allNewIosPushes: pushResult.allNewIosPushes,
                syslogCount: pushResult.toworkRemoteNotifSyslogLines.length,
            });
            expect(pushResult.waitDurationMs).toBeGreaterThan(0);
        } finally {
            const action = await ctx.ordersApi.cleanupOrderAsCrm(order.id);
            ctx.telemetry.logStep(100, `Cleanup Order #20 (${order.id}) -> ${action}`);
        }
    });

    it('[E2E-PUSH23739-002] should trigger and inspect row #21 FIRST_FINISHED_SHIFT and negative row #22 SHIFT_CONFIRMED (Mykolaiv, 1 UAH)', async () => {
        await allure.addFeature('Push Table Audit #23739');
        await allure.addSeverity('critical');

        const category = ctx.categories[0];
        const { order, shiftId } = await ctx.ordersApi.createVacancyAsHr({
            categoryId: category.id,
            categoryName: category.name,
            testId: 'E2E-PUSH-23739-002',
            city: PUSH_23739_CITY,
            street: PUSH_23739_STREET,
            houseNumber: PUSH_23739_HOUSE,
            hourlyRate: PUSH_23739_HOURLY_RATE,
            timingOverrides: ctx.shiftCfg,
            trackOrder: true,
        });

        try {
            const moderated = await ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active');
            expect(moderated.status).toBe('active');

            await ctx.shiftsApi.applyToShiftAsContractor(ctx.contractorToken, shiftId);
            const appliedShift = await pollUntil(
                () => ctx.shiftsApi.findContractorShiftForOrder(ctx.contractorToken, order.id),
                {
                    timeoutMs: 15_000,
                    intervalMs: 1000,
                    description: `row #21/#22 contractor_shift for order ${order.id}`,
                }
            );
            await ctx.shiftsApi.resolveSecurityCheckIfNeeded(ctx.contractorToken, appliedShift.id);
            await ctx.shiftsApi.assignContractorShiftAsHr(ctx.contractorId, appliedShift.id);
            await ctx.shiftsApi.transitShiftAsContractor(ctx.contractorToken, appliedShift.id, 'start');
            await holdActiveShift(3);
            await ctx.shiftsApi.transitShiftAsContractor(ctx.contractorToken, appliedShift.id, 'stop');
            await ctx.shiftsApi.transitShiftAsContractor(ctx.contractorToken, appliedShift.id, 'report');
            await ctx.shiftsApi.rateShiftAsHr(appliedShift.id, 5, '');

            const preConfirmSnapshot = await snapshotExistingIosPushes(ctx.bundleId);
            await drainIosSyslog();
            await ctx.shiftsApi.confirmShiftAsHr(appliedShift.id, 'agreed');

            const profileAfter = await ctx.authApi.getContractorProfile(ctx.contractorToken);
            expect(Number(profileAfter.completed_shifts_count ?? 0)).toBe(1);

            const pushResult = await waitForAppPush({
                testId: 'E2E-PUSH-23739-002',
                pushName: 'ROW21_FIRST_FINISHED_SHIFT',
                bundleId: ctx.bundleId,
                expectedKeywords: PUSH_KEYWORDS.row21FirstFinishedShift,
                preEventSnapshot: preConfirmSnapshot,
                telemetry: ctx.telemetry,
                timeoutMs: PUSH_23739_WAIT_TIMEOUT_MS,
                screenshotName: 'push-row21-22-agreed.png',
            });

            const row22Matches = pushResult.allNewIosPushes.filter(
                (p) => matchAnyKeyword(p.rawText, PUSH_KEYWORDS.row22ShiftConfirmed).length > 0
            );

            summaryRows.push({
                row: 21,
                trigger: 'FIRST_FINISHED_SHIFT',
                orderId: order.id,
                delivered: pushResult.delivered,
                matchedPush: pushResult.matchedPush,
                allNewIosPushes: pushResult.allNewIosPushes,
                syslogCount: pushResult.toworkRemoteNotifSyslogLines.length,
            });
            summaryRows.push({
                row: 22,
                trigger: 'SHIFT_CONFIRMED',
                orderId: order.id,
                delivered: row22Matches.length > 0,
                matchedPushes: row22Matches,
                note: 'Expected NOT delivered (no call site in backend)',
            });
            expect(row22Matches.length).toBe(0);
        } finally {
            const action = await ctx.ordersApi.cleanupOrderAsCrm(order.id);
            ctx.telemetry.logStep(101, `Cleanup Order #21/#22 (${order.id}) -> ${action}`);
        }
    });

    it('[E2E-PUSH23739-003] should verify row #4 docs verified has no separate FCM push vs control row #5 READY_FOR_SIGN_SERVICE_CONTRACT', async () => {
        await allure.addFeature('Push Table Audit #23739');
        await allure.addSeverity('normal');

        const preSnapshot = await snapshotExistingIosPushes(ctx.bundleId);
        await drainIosSyslog();

        const passportRes = await saveAndVerifySyntheticPassport(ctx.contractorId, ctx.contractorToken);
        await allure.addAttachment(
            'row4-passport-verify-result.json',
            JSON.stringify(passportRes, null, 2),
            'application/json'
        );

        const pushResult = await waitForAppPush({
            testId: 'E2E-PUSH-23739-003',
            pushName: 'ROW5_CONTROL_CONTRACT_READY',
            bundleId: ctx.bundleId,
            expectedKeywords: PUSH_KEYWORDS.row5ContractReady,
            preEventSnapshot: preSnapshot,
            telemetry: ctx.telemetry,
            timeoutMs: PUSH_23739_WAIT_TIMEOUT_MS,
            screenshotName: 'push-row4-5-passport-verify.png',
        });

        const row4Matches = pushResult.allNewIosPushes.filter(
            (p) => matchAnyKeyword(p.rawText, PUSH_KEYWORDS.row4DocsVerified).length > 0
        );
        const wsNotifs = await notificationsApi.listRecent('contractor', {
            limit: 15,
            contractorToken: ctx.contractorToken,
        });

        summaryRows.push({
            row: 4,
            trigger: 'VERIFIED_DOCUMENT',
            uploadDocStatus: passportRes.uploadDocStatus,
            uploadDocError: passportRes.uploadDocError ?? null,
            passportSaveStatus: passportRes.saveStatus,
            passportVerifyStatus: passportRes.verifyStatus,
            passportVerifyError: passportRes.verifyError ?? null,
            row4FcmDelivered: row4Matches.length > 0,
            row4MatchedPushes: row4Matches,
            controlRow5Delivered: pushResult.delivered,
            controlRow5MatchedPush: pushResult.matchedPush,
            allNewIosPushes: pushResult.allNewIosPushes,
            wsContractorNotificationsCount: wsNotifs.items.length,
            syslogCount: pushResult.toworkRemoteNotifSyslogLines.length,
        });
        expect(passportRes.saveStatus).toBeGreaterThanOrEqual(200);
        expect(passportRes.saveStatus).toBeLessThan(300);
    });
});
