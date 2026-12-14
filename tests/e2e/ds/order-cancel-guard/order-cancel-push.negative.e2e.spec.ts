import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { createFreshContractorViaApi, loginContractorInUi } from '@shared/helpers/appRatingFlow.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    snapshotExistingIosPushes,
    verifyDevicePushTokenRegistered,
} from '@shared/helpers/milestonePushDiagnostics.js';
import { ORDER_CANCEL_PINNED_HTTP_CODES } from '@shared/helpers/orderCancelGuardCases.js';
import { collectNewIosPushesSince } from '@shared/helpers/orderCancelGuardPush.js';
import {
    buildNearNowOrderSchedule,
    createActiveOrderWithCleanup,
    disableSecurityCheckTemporarily,
    seedContractorShiftStatus,
} from '@shared/helpers/orderCancelGuardSetup.js';

const ISSUE_URL = 'https://redmine.eco-n-tech.co.uk/issues/23615';

describe(`E2E Order Cancel Push Suppression (Negative) — ${ISSUE_URL}`, () => {
    // Tags: @ds @e2e @mutating @regression @negative @orders
    let cleanup: CleanupRegistry;

    beforeEach(() => {
        cleanup = new CleanupRegistry();
    });

    afterEach(async () => {
        await cleanup.runAll();
    });

    it('[E2E-ORDERCANCEL-002] @ds @e2e @mutating @regression @negative @orders sends 0 pushes when cancelling agreed-only/applied-only orders or rejecting mixed-shift DELETE', async () => {
        await allure.addFeature('Order Cancel Push E2E');
        await allure.addSeverity('normal');

        const env = getEnv();
        const authApi = new ToworkAuthApi();
        const contractorsApi = new ContractorsApi();
        const securityApi = new CompanySecurityApi();
        const notificationsApi = new NotificationsApi();

        const ctx = await allure.step('Seed fresh contractor & verify push token on iPhone', async () => {
            const created = await createFreshContractorViaApi('E2E-ORDERCANCEL-002', 2, cleanup);
            await loginContractorInUi(created);
            const deviceToken = await verifyDevicePushTokenRegistered(
                notificationsApi,
                created.contractorToken,
                created.telemetry
            );
            expect(deviceToken.registered).toBe(true);
            return created;
        });

        await disableSecurityCheckTemporarily(ctx.ordersApi, securityApi, cleanup);
        const category = ctx.categories[0];

        const { orderBId, orderCId, orderDId, shiftsD } = await allure.step(
            'Seed agreed-only, applied-only, and mixed (agreed + assigned) orders',
            async () => {
                const { token: tok1 } = await contractorsApi.ensureContractorSession(
                    requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                    requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                    cleanup
                );
                const prof1 = await authApi.getContractorProfile(tok1);

                const { explicitSchedule: schedB } = buildNearNowOrderSchedule(1);
                const orderB = await createActiveOrderWithCleanup(ctx.ordersApi, cleanup, {
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `E2E-ORDERCANCEL-002B-${Date.now()}`,
                    explicitSchedule: schedB,
                });
                await seedContractorShiftStatus({
                    shiftsApi: ctx.shiftsApi,
                    contractorToken: ctx.contractorToken,
                    contractorId: ctx.contractorId,
                    orderId: orderB.orderId,
                    shiftId: orderB.shiftIds[0],
                    targetStatus: 'agreed',
                });

                const { explicitSchedule: schedC } = buildNearNowOrderSchedule(1);
                const orderC = await createActiveOrderWithCleanup(ctx.ordersApi, cleanup, {
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `E2E-ORDERCANCEL-002C-${Date.now()}`,
                    explicitSchedule: schedC,
                });
                await seedContractorShiftStatus({
                    shiftsApi: ctx.shiftsApi,
                    contractorToken: ctx.contractorToken,
                    contractorId: ctx.contractorId,
                    orderId: orderC.orderId,
                    shiftId: orderC.shiftIds[0],
                    targetStatus: 'applied',
                });

                const { explicitSchedule: schedD } = buildNearNowOrderSchedule(1);
                const orderD = await createActiveOrderWithCleanup(ctx.ordersApi, cleanup, {
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `E2E-ORDERCANCEL-002D-${Date.now()}`,
                    amount: 2,
                    explicitSchedule: schedD,
                });
                await seedContractorShiftStatus({
                    shiftsApi: ctx.shiftsApi,
                    contractorToken: tok1,
                    contractorId: String(prof1.id),
                    orderId: orderD.orderId,
                    shiftId: orderD.shiftIds[0],
                    targetStatus: 'agreed',
                });
                await seedContractorShiftStatus({
                    shiftsApi: ctx.shiftsApi,
                    contractorToken: ctx.contractorToken,
                    contractorId: ctx.contractorId,
                    orderId: orderD.orderId,
                    shiftId: orderD.shiftIds[0],
                    targetStatus: 'assigned',
                });

                return {
                    orderBId: orderB.orderId,
                    orderCId: orderC.orderId,
                    orderDId: orderD.orderId,
                    shiftsD: orderD.shiftIds,
                };
            }
        );

        await allure.step('Trigger cancellations & blocked DELETE and assert 0 pushes arrive', async () => {
            const preSnapshot = await snapshotExistingIosPushes(ctx.bundleId);

            await ctx.ordersApi.changeOrderStatusAsCrm(orderBId, 'cancelled', true);
            await ctx.ordersApi.changeOrderStatusAsCrm(orderCId, 'cancelled', true);
            const delMixed = await ctx.ordersApi.deleteShiftAsCrm(orderDId, shiftsD[0]);
            expect(delMixed.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.deleteProtectedShift);

            const unexpectedPushes = await collectNewIosPushesSince(ctx.bundleId, preSnapshot, 10_000);
            expect(unexpectedPushes).toHaveLength(0);
        });
    });
});
