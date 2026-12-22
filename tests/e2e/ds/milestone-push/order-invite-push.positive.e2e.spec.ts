import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import {
    createFreshContractorViaApi,
    drainIosSyslog,
    loginContractorInUi,
    persistAndAttachRatingTelemetry,
} from '@shared/helpers/appRatingFlow.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    activateSpringBoard,
    closeIosNotificationCenter,
    openIosNotificationCenter,
    readVisibleIosPushNotifications,
} from '@shared/helpers/iosPushHelper.js';
import {
    captureIosSoundPushSyslog,
    snapshotExistingIosPushes,
    verifyDevicePushTokenRegistered,
} from '@shared/helpers/milestonePushDiagnostics.js';
import { pollUntil } from '@shared/helpers/polling.js';

describe('E2E Push Notifications — Personal Invite Sound & Delivery (order_invite) — https://redmine.eco-n-tech.co.uk/issues/23678 @e2e @ds @regression @positive @mutating @orders', () => {
    let cleanup: CleanupRegistry;

    beforeEach(() => {
        cleanup = new CleanupRegistry();
    });

    afterEach(async () => {
        await cleanup.runAll();
    });

    it('[E2E-PUSH-004] should deliver order_invite push to DS iOS on real iPhone and capture un-drained APNs/sound forensic syslog', async () => {
        await allure.addFeature('Push Notifications E2E');
        await allure.addSeverity('critical');

        // 1. Register fresh Contractor 2 via API and log in on real iPhone
        const ctx = await createFreshContractorViaApi('E2E-PUSH-004', 2, cleanup);
        const notificationsApi = new NotificationsApi();
        const invitesApi = new InvitesApi();
        await loginContractorInUi(ctx);

        // 2. Verify real iOS APNs/FCM device push token is registered on backend
        const deviceToken = await verifyDevicePushTokenRegistered(notificationsApi, ctx.contractorToken, ctx.telemetry);
        expect(deviceToken.registered).toBe(true);

        const category = ctx.categories[0];

        // 3. Create closed order (is_open=false) -> activate
        const { order: inviteOrder } = await ctx.ordersApi.createVacancyAsHr({
            categoryId: category.id,
            categoryName: category.name,
            testId: 'E2E-PUSH-004-INVITE',
            city: ctx.city,
            hourlyRate: String(ctx.baseHourlyRate),
            timingOverrides: ctx.shiftCfg,
            extraPayloadFields: { is_open: false },
            trackOrder: true,
        });
        cleanup.registerIf(ctx.shiftCfg.cleanupAfterTest, `Cleanup Invite Order (${inviteOrder.id})`, async () => {
            await ctx.ordersApi.cleanupOrderAsCrm(inviteOrder.id);
        });

        const activatedInviteOrder = await ctx.ordersApi.changeOrderStatusAsCrm(inviteOrder.id, 'active', true);
        expect(activatedInviteOrder.status).toBe('active');

        // 4. Move app to background (SpringBoard) so iOS plays notification sound & shows banner, snapshot NC, drain syslog
        const preInviteSnapshot = await snapshotExistingIosPushes(ctx.bundleId);
        await activateSpringBoard();
        await drainIosSyslog();

        // 5. Trigger order_invite push via CRM API
        const createdInvite = await invitesApi.createInviteAsCrm(inviteOrder.id, ctx.contractorId);
        expect(createdInvite.invite_id).toBeTruthy();

        // 6. Open Notification Center once, poll until order_invite push arrives, and ALWAYS capture sanitized syslog + restore app
        let matchedPush: Awaited<ReturnType<typeof readVisibleIosPushNotifications>>[number] | null = null;
        let inviteSyslog: Awaited<ReturnType<typeof captureIosSoundPushSyslog>>;

        try {
            await openIosNotificationCenter(false);
            matchedPush = await pollUntil(
                async () => {
                    const visible = await readVisibleIosPushNotifications();
                    return (
                        visible.find(
                            (p) => !preInviteSnapshot.has(p.rawText) && /запрош|запрошення/i.test(p.rawText)
                        ) ?? null
                    );
                },
                {
                    timeoutMs: 25_000,
                    intervalMs: 2_500,
                    description: 'order_invite iOS push in Notification Center',
                }
            );
        } finally {
            inviteSyslog = await captureIosSoundPushSyslog('E2E-PUSH-004', 'order-invite');
            await closeIosNotificationCenter(ctx.bundleId);

            ctx.telemetry.setEntity('orderInviteSoundForensics', {
                delivered: Boolean(matchedPush),
                pushText: matchedPush?.rawText ?? null,
                totalSyslogLines: inviteSyslog.totalLines,
                orderInviteCafLines: inviteSyslog.orderInviteCafLines,
                apsdSoundLinesCount: inviteSyslog.apsdToworkLines.length,
                soundRelatedLinesCount: inviteSyslog.soundRelatedLines.length,
            });
            await persistAndAttachRatingTelemetry(ctx);
        }

        expect(matchedPush).not.toBeNull();
        expect(inviteSyslog.orderInviteCafLines.length).toBeGreaterThan(0);
    });
});
