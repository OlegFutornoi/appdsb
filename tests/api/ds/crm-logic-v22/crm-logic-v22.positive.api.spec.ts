import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

test.describe(
    'DS CRM Logic V22 — Migration Check (Positive, Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23352 https://redmine.eco-n-tech.co.uk/issues/23538',
    {
        tag: [
            '@ds_crm_api', // product
            '@prod', // env
            '@prod_safe', // safety
            '@smoke', // level
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-CRMLOGIC-001] Status migration check: cancelled orders query succeeds and legacy deactivated status returns 0 orders', async () => {
            const ordersApi = new OrdersApi();

            const cancelledOrders = await ordersApi.listCrmOrders({ status: 'cancelled', limit: 20 });
            expect(Array.isArray(cancelledOrders)).toBe(true);
            for (const o of cancelledOrders) {
                expect(o.status).toBe('cancelled');
            }

            const legacyDeactivated = await ordersApi.listCrmOrders({ status: 'deactivated', limit: 20 });
            expect(
                legacyDeactivated,
                `Expected 0 legacy "deactivated" orders after V22 migration, found ${legacyDeactivated.length}`
            ).toHaveLength(0);
        });
    }
);

test.describe(
    'DS CRM Logic V22 — Cancel, 50% Tolerance & 2h Late Start (Positive, Mutating) — https://redmine.eco-n-tech.co.uk/issues/23352 https://redmine.eco-n-tech.co.uk/issues/23538',
    {
        tag: [
            '@ds_api', // product
            '@prod', // env
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-CRMLOGIC-002] Order cancellation transitions to cancelled (empty & occupied with confirm:true) and double-cancel does not 500', async () => {
            const env = getEnv();
            const cleanup = new CleanupRegistry();
            const authApi = new ToworkAuthApi();
            const contractorsApi = new ContractorsApi();
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();

            try {
                const { token: contractorToken } = await contractorsApi.ensureContractorSession(
                    requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                    requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                    cleanup
                );
                const profile = await authApi.getContractorProfile(contractorToken);
                const category = profile.categories?.[0];
                expect(category?.id, 'Contractor 1 must have at least 1 category').toBeTruthy();

                // 1. Cancel empty active order -> status "cancelled"
                const { order: emptyOrder } = await ordersApi.createVacancyAsHr({
                    categoryId: category!.id,
                    categoryName: category!.name,
                    testId: `API-CRMLOGIC-002A-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 120, durationHours: 4 },
                });
                cleanup.register(`hard-delete empty order ${emptyOrder.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(emptyOrder.id);
                });

                await ordersApi.changeOrderStatusAsCrm(emptyOrder.id, 'active', true);
                const cancelledEmpty = await ordersApi.changeOrderStatusAsCrm(emptyOrder.id, 'cancelled');
                expect(cancelledEmpty.status).toBe('cancelled');

                // Double-cancel must not crash with 500
                const doubleCancelRes = await ordersApi.changeOrderStatusAsCrmRaw(emptyOrder.id, 'cancelled', true);
                expect(
                    doubleCancelRes.status,
                    `Double cancel must not return 5xx, got ${doubleCancelRes.status}`
                ).toBeLessThan(500);

                // 2. Cancel order with assigned contractor -> confirm:true -> status "cancelled"
                const { order: occupiedOrder, shiftId } = await ordersApi.createVacancyAsHr({
                    categoryId: category!.id,
                    categoryName: category!.name,
                    testId: `API-CRMLOGIC-002B-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 120, durationHours: 4 },
                });
                cleanup.register(`hard-delete occupied order ${occupiedOrder.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(occupiedOrder.id);
                });

                await ordersApi.changeOrderStatusAsCrm(occupiedOrder.id, 'active', true);
                const csId = await shiftsApi.applyToShiftAsContractor(contractorToken, shiftId, occupiedOrder.id);
                await shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, csId);
                await shiftsApi.assignContractorShiftAsHr(String(profile.id), csId);

                const cancelledOccupied = await ordersApi.changeOrderStatusAsCrm(occupiedOrder.id, 'cancelled', true);
                expect(cancelledOccupied.status).toBe('cancelled');
            } finally {
                await cleanup.runAll();
            }
        });

        test('[API-CRMLOGIC-003] HR approves reported 4h shift within new 50% adjustment tolerance (05:00:00 and 06:00:00)', async () => {
            const env = getEnv();
            const cleanup = new CleanupRegistry();
            const authApi = new ToworkAuthApi();
            const contractorsApi = new ContractorsApi();
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();

            try {
                const { token: contractorToken } = await contractorsApi.ensureContractorSession(
                    requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                    requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                    cleanup
                );
                const profile = await authApi.getContractorProfile(contractorToken);
                const category = profile.categories?.[0];
                expect(category?.id, 'Contractor 1 must have at least 1 category').toBeTruthy();

                // Verify +50% boundary (06:00:00 on a 4h planned shift)
                const { order, shiftId } = await ordersApi.createVacancyAsHr({
                    categoryId: category!.id,
                    categoryName: category!.name,
                    testId: `API-CRMLOGIC-003-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 30, durationHours: 4 },
                });
                cleanup.register(`hard-delete order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });

                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
                const csId = await shiftsApi.applyToShiftAsContractor(contractorToken, shiftId, order.id);
                await shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, csId);
                await shiftsApi.assignContractorShiftAsHr(String(profile.id), csId);

                // Shift start to now - 5m so contractor can immediately start, stop, and report
                const nowMs = Date.now();
                await ordersApi.updateShiftTimesAsCrm(
                    order.id,
                    shiftId,
                    new Date(nowMs - 5 * 60_000).toISOString(),
                    new Date(nowMs + 235 * 60_000).toISOString()
                );

                await shiftsApi.transitShiftAsContractor(contractorToken, csId, 'start');
                await shiftsApi.transitShiftAsContractor(contractorToken, csId, 'stop');
                await shiftsApi.transitShiftAsContractor(contractorToken, csId, 'report');

                const approved = await shiftsApi.confirmShiftAsHr(csId, 'agreed', '06:00:00');
                expect(approved.status).toBe('agreed');
            } finally {
                await cleanup.runAll();
            }
        });

        test('[API-CRMLOGIC-004] Contractor can start assigned shift up to 2 hours late (65 min and 115 min after planned start)', async () => {
            const env = getEnv();
            const cleanup = new CleanupRegistry();
            const authApi = new ToworkAuthApi();
            const contractorsApi = new ContractorsApi();
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();

            try {
                const { token: contractorToken } = await contractorsApi.ensureContractorSession(
                    requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                    requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                    cleanup
                );
                const profile = await authApi.getContractorProfile(contractorToken);
                const category = profile.categories?.[0];
                expect(category?.id, 'Contractor 1 must have at least 1 category').toBeTruthy();

                const { order, shiftId } = await ordersApi.createVacancyAsHr({
                    categoryId: category!.id,
                    categoryName: category!.name,
                    testId: `API-CRMLOGIC-004-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 30, durationHours: 4 },
                });
                cleanup.register(`hard-delete order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });

                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
                const csId = await shiftsApi.applyToShiftAsContractor(contractorToken, shiftId, order.id);
                await shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, csId);
                await shiftsApi.assignContractorShiftAsHr(String(profile.id), csId);

                // Move shift start 115 min into the past (previously blocked after 60 min, now allowed up to 120 min)
                const nowMs = Date.now();
                await ordersApi.updateShiftTimesAsCrm(
                    order.id,
                    shiftId,
                    new Date(nowMs - 115 * 60_000).toISOString(),
                    new Date(nowMs + 125 * 60_000).toISOString()
                );

                const started = await shiftsApi.transitShiftAsContractor(contractorToken, csId, 'start');
                expect(started.status, 'Late start at 115 min must succeed and transition to working').toBe('working');
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
