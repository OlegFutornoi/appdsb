import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import {
    createFreshContractorViaApi,
    drainIosSyslog,
    loginContractorInUi,
    persistAndAttachRatingTelemetry,
} from '@shared/helpers/appRatingFlow.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    snapshotExistingIosPushes,
    verifyControlPushAfterModeration,
    verifyDevicePushTokenRegistered,
} from '@shared/helpers/milestonePushDiagnostics.js';

describe('E2E Push Notifications — New Offer After CRM Moderation @e2e @ds @smoke @regression @positive @mutating @orders', () => {
    let cleanup: CleanupRegistry;

    beforeEach(() => {
        cleanup = new CleanupRegistry();
    });

    afterEach(async () => {
        await cleanup.runAll();
    });

    it('[E2E-PUSH-002] should deliver "new job / offer" push to DS iOS on real iPhone right after CRM approves a matching vacancy', async () => {
        await allure.addFeature('Push Notifications E2E');
        await allure.addSeverity('critical');

        // 1. Register fresh Contractor 2 via API and log in on real iPhone
        const ctx = await createFreshContractorViaApi('E2E-PUSH-002', 2, cleanup);
        const notificationsApi = new NotificationsApi();
        await loginContractorInUi(ctx);

        // 2. Verify iOS device push token is registered on backend
        const deviceToken = await verifyDevicePushTokenRegistered(notificationsApi, ctx.contractorToken, ctx.telemetry);
        expect(deviceToken.registered).toBe(true);

        // 3. Snapshot Notification Center & drain iOS syslog before creating/approving vacancy
        const preModerationSnapshot = await snapshotExistingIosPushes(ctx.bundleId);
        await drainIosSyslog();

        // 4. HR creates matching vacancy -> CRM approves moderation (active) -> triggers push
        const category = ctx.categories[0];
        const { order } = await ctx.ordersApi.createVacancyAsHr({
            categoryId: category.id,
            categoryName: category.name,
            testId: 'E2E-PUSH-002',
            city: ctx.city,
            hourlyRate: String(ctx.baseHourlyRate),
            timingOverrides: ctx.shiftCfg,
            trackOrder: true,
        });
        cleanup.registerIf(ctx.shiftCfg.cleanupAfterTest, `Cleanup Order (${order.id})`, async () => {
            await ctx.ordersApi.cleanupOrderAsCrm(order.id);
        });

        const moderated = await ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active');
        expect(moderated.status).toBe('active');

        // 5. Verify push arrives in iOS Notification Center (SpringBoard) & iOS APNs syslog
        const result = await verifyControlPushAfterModeration({
            orderId: order.id,
            orderName: order.name,
            bundleId: ctx.bundleId,
            preModerationSnapshot,
            telemetry: ctx.telemetry,
            pollTimeoutMs: 20_000,
        });

        await persistAndAttachRatingTelemetry(ctx);

        if (!result.receivedOnDevice) {
            throw new Error(
                `New offer push was NOT delivered to iOS after CRM moderation (order=${order.id}, newIosPushes=${result.newIosPushes.length}, toworkSyslogNotifs=${result.toworkRemoteNotifSyslogLines.length})`
            );
        }
        expect(result.receivedOnDevice).toBe(true);
    });
});
