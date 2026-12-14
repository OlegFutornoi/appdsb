import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { createFreshContractorViaApi, drainIosSyslog, loginContractorInUi } from '@shared/helpers/appRatingFlow.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    captureIosPushSyslog,
    snapshotExistingIosPushes,
    verifyDevicePushTokenRegistered,
} from '@shared/helpers/milestonePushDiagnostics.js';
import { ORDER_CANCEL_PINNED_HTTP_CODES } from '@shared/helpers/orderCancelGuardCases.js';
import { collectNewIosPushesSince, settleAndCountNewIosPushes } from '@shared/helpers/orderCancelGuardPush.js';
import {
    buildNearNowOrderSchedule,
    createActiveOrderWithCleanup,
    disableSecurityCheckTemporarily,
    getOptionalDjangoAdmin,
    seedContractorShiftStatus,
} from '@shared/helpers/orderCancelGuardSetup.js';

const ISSUE_URL = 'https://redmine.eco-n-tech.co.uk/issues/23615';

describe(`E2E Order Cancel Push & Live Shift UI (Positive) — ${ISSUE_URL}`, () => {
    // Tags: @ds @e2e @mutating @regression @positive @orders
    let cleanup: CleanupRegistry;

    beforeEach(() => {
        cleanup = new CleanupRegistry();
    });

    afterEach(async () => {
        await cleanup.runAll();
    });

    // OPEN DEFECT (#23615): on dev, cancelling an order with agreed + 2 assigned shifts delivered 0 FCM pushes
    // in Notification Center while DELETE assigned shift (E2E-ORDERCANCEL-003) delivered 1.
    it('[E2E-ORDERCANCEL-001] @ds @e2e @mutating @regression @positive @orders delivers exactly 1 deduplicated cancel push when cancelling order with 1 agreed + 2 assigned shifts', async () => {
        await allure.addFeature('Order Cancel Push E2E');
        await allure.addSeverity('critical');
        await allure.addIssue('23615');

        const ctx = await allure.step('Seed fresh contractor & log in on iPhone', async () => {
            const created = await createFreshContractorViaApi('E2E-ORDERCANCEL-001', 2, cleanup);
            await loginContractorInUi(created);
            return created;
        });

        const notificationsApi = new NotificationsApi();
        const securityApi = new CompanySecurityApi();
        const deviceToken = await verifyDevicePushTokenRegistered(notificationsApi, ctx.contractorToken, ctx.telemetry);
        expect(deviceToken.registered).toBe(true);

        await disableSecurityCheckTemporarily(ctx.ordersApi, securityApi, cleanup);
        const category = ctx.categories[0];

        const { orderId, csAgreed, csAssigned1, csAssigned2 } = await allure.step(
            'Seed order with 1 agreed + 2 assigned shifts for same contractor',
            async () => {
                const { explicitSchedule, extraShifts } = buildNearNowOrderSchedule(3);
                const created = await createActiveOrderWithCleanup(ctx.ordersApi, cleanup, {
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `E2E-ORDERCANCEL-001-${Date.now()}`,
                    amount: 2,
                    explicitSchedule,
                    extraShifts,
                });
                const agreedId = await seedContractorShiftStatus({
                    shiftsApi: ctx.shiftsApi,
                    contractorToken: ctx.contractorToken,
                    contractorId: ctx.contractorId,
                    orderId: created.orderId,
                    shiftId: created.shiftIds[0],
                    targetStatus: 'agreed',
                });
                const assigned1Id = await seedContractorShiftStatus({
                    shiftsApi: ctx.shiftsApi,
                    contractorToken: ctx.contractorToken,
                    contractorId: ctx.contractorId,
                    orderId: created.orderId,
                    shiftId: created.shiftIds[1],
                    targetStatus: 'assigned',
                });
                const assigned2Id = await seedContractorShiftStatus({
                    shiftsApi: ctx.shiftsApi,
                    contractorToken: ctx.contractorToken,
                    contractorId: ctx.contractorId,
                    orderId: created.orderId,
                    shiftId: created.shiftIds[2],
                    targetStatus: 'assigned',
                });
                return {
                    orderId: created.orderId,
                    csAgreed: agreedId,
                    csAssigned1: assigned1Id,
                    csAssigned2: assigned2Id,
                };
            }
        );

        const preSnapshot = await snapshotExistingIosPushes(ctx.bundleId);
        await drainIosSyslog();

        await allure.step('Cancel order as CRM and verify shift statuses', async () => {
            await ctx.ordersApi.changeOrderStatusAsCrm(orderId, 'cancelled', true);
            expect((await ctx.shiftsApi.getHrShiftDetail(csAgreed)).status).toBe('agreed');
            expect((await ctx.shiftsApi.getHrShiftDetail(csAssigned1)).status).toBe('refused_auto');
            expect((await ctx.shiftsApi.getHrShiftDetail(csAssigned2)).status).toBe('refused_auto');
        });

        await allure.step('Verify exactly 1 deduplicated push arrives in Notification Center', async () => {
            const firstBatch = await collectNewIosPushesSince(ctx.bundleId, preSnapshot, 25_000);
            const syslog = await captureIosPushSyslog('E2E-ORDERCANCEL-001');
            await allure.addAttachment(
                'cancel-push-diagnostics.json',
                JSON.stringify({ firstBatch, syslogLines: syslog.pushRelatedLines.slice(0, 15) }, null, 2),
                'application/json'
            );
            expect(firstBatch.length).toBeGreaterThanOrEqual(1);

            const totalAfterSettle = await settleAndCountNewIosPushes(ctx.bundleId, preSnapshot, 1, 6_000);
            expect(totalAfterSettle.length).toBe(1);
        });
    });

    it('[E2E-ORDERCANCEL-003] @ds @e2e @mutating @regression @positive @orders delivers push on DELETE assigned shift (V7) and sends 0 pushes on cancelling miss_work order', async () => {
        await allure.addFeature('Order Cancel Push E2E');
        await allure.addSeverity('normal');

        const securityApi = new CompanySecurityApi();
        const djangoAdmin = getOptionalDjangoAdmin();
        const notificationsApi = new NotificationsApi();

        const ctx = await allure.step('Seed fresh contractor & verify push token', async () => {
            const created = await createFreshContractorViaApi('E2E-ORDERCANCEL-003', 2, cleanup);
            await loginContractorInUi(created);
            const tokenInfo = await verifyDevicePushTokenRegistered(
                notificationsApi,
                created.contractorToken,
                created.telemetry
            );
            expect(tokenInfo.registered).toBe(true);
            return created;
        });

        await disableSecurityCheckTemporarily(ctx.ordersApi, securityApi, cleanup);
        const category = ctx.categories[0];

        await allure.step('V7: DELETE assigned shift delivers push notification on iPhone', async () => {
            const { explicitSchedule } = buildNearNowOrderSchedule(1);
            const { orderId: orderAId, shiftIds: shiftsA } = await createActiveOrderWithCleanup(
                ctx.ordersApi,
                cleanup,
                {
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `E2E-ORDERCANCEL-003A-${Date.now()}`,
                    explicitSchedule,
                }
            );
            await seedContractorShiftStatus({
                shiftsApi: ctx.shiftsApi,
                contractorToken: ctx.contractorToken,
                contractorId: ctx.contractorId,
                orderId: orderAId,
                shiftId: shiftsA[0],
                targetStatus: 'assigned',
            });

            const snapA = await snapshotExistingIosPushes(ctx.bundleId);
            const delRes = await ctx.ordersApi.deleteShiftAsCrm(orderAId, shiftsA[0]);
            expect(delRes.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.deleteFreeShift);
            const pushesOnDelete = await collectNewIosPushesSince(ctx.bundleId, snapA, 25_000);
            await allure.addAttachment(
                'v7-delete-assigned-pushes.json',
                JSON.stringify(pushesOnDelete),
                'application/json'
            );
            expect(pushesOnDelete.length).toBeGreaterThanOrEqual(1);
        });

        await allure.step('miss_work: cancelling order sends 0 pushes on iPhone', async () => {
            expect(djangoAdmin).toBeDefined();
            const { explicitSchedule } = buildNearNowOrderSchedule(1);
            const { orderId: orderBId, shiftIds: shiftsB } = await createActiveOrderWithCleanup(
                ctx.ordersApi,
                cleanup,
                {
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `E2E-ORDERCANCEL-003B-${Date.now()}`,
                    explicitSchedule,
                }
            );
            await seedContractorShiftStatus({
                shiftsApi: ctx.shiftsApi,
                djangoAdmin,
                contractorToken: ctx.contractorToken,
                contractorId: ctx.contractorId,
                orderId: orderBId,
                shiftId: shiftsB[0],
                targetStatus: 'miss_work',
            });

            const snapB = await snapshotExistingIosPushes(ctx.bundleId);
            await ctx.ordersApi.changeOrderStatusAsCrm(orderBId, 'cancelled', true);
            const pushesOnMiss = await collectNewIosPushesSince(ctx.bundleId, snapB, 10_000);
            expect(pushesOnMiss).toHaveLength(0);
        });
    });

    it('[E2E-ORDERCANCEL-004] @ds @e2e @mutating @regression @positive @orders keeps live working shift visible and controllable in DS iOS app after order is cancelled (B7)', async () => {
        await allure.addFeature('Order Cancel UI E2E');
        await allure.addSeverity('critical');

        const securityApi = new CompanySecurityApi();
        const ctx = await allure.step('Seed fresh contractor & log in on iPhone', async () => {
            const created = await createFreshContractorViaApi('E2E-ORDERCANCEL-004', 2, cleanup);
            await loginContractorInUi(created);
            return created;
        });

        await disableSecurityCheckTemporarily(ctx.ordersApi, securityApi, cleanup);
        const category = ctx.categories[0];

        await allure.step('Seed live working shift and cancel order as CRM', async () => {
            const { explicitSchedule } = buildNearNowOrderSchedule(1);
            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ctx.ordersApi, cleanup, {
                categoryId: category.id,
                categoryName: category.name,
                testId: `E2E-ORDERCANCEL-004-${Date.now()}`,
                explicitSchedule,
            });
            const csWorking = await seedContractorShiftStatus({
                shiftsApi: ctx.shiftsApi,
                contractorToken: ctx.contractorToken,
                contractorId: ctx.contractorId,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'working',
            });

            await ctx.ordersApi.changeOrderStatusAsCrm(orderId, 'cancelled', true);
            expect((await ctx.shiftsApi.getContractorShiftDetail(ctx.contractorToken, csWorking)).status).toBe(
                'working'
            );
        });

        await allure.step('Verify active working shift UI remains visible & controllable in DS iOS app', async () => {
            await relaunchApp(ctx.bundleId);
            await ctx.homeScreen.dismissOnboardingIfPresent();
            await ctx.homeScreen.waitForLoaded(15_000);
            await ctx.homeScreen.openShiftTab();
            await ctx.activeShiftScreen.dismissCoachMarksAndOverlays();
            await ctx.activeShiftScreen.waitForWorkingState(20_000);
        });
    });
});
