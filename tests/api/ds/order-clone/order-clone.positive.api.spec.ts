import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { pollUntil } from '@shared/helpers/polling.js';

function getShiftsCount(shifts: unknown): number {
    return Array.isArray(shifts) ? shifts.length : 0;
}

function getCompanyId(client: unknown): string | undefined {
    if (typeof client === 'string') return client;
    if (client && typeof client === 'object' && 'id' in client && typeof client.id === 'string') {
        return client.id;
    }
    return undefined;
}

test.describe(
    'DS Order Clone API (Positive)',
    {
        tag: [
            '@ds_api', // product
            '@prod', // env
            '@mutating', // safety
            '@smoke', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-CLONE-001] Cloning open order (is_open: true) preserves is_open: true and keeps clone visible in CRM and contractor open feed', async () => {
            test.setTimeout(60_000);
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

                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: category!.id,
                    categoryName: category!.name,
                    testId: `API-CLONE-001-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 120, durationHours: 4 },
                });
                cleanup.register(`hard-delete original order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });

                const originalCrm = await ordersApi.getCrmOrderDetail(order.id);
                expect(originalCrm.is_open).toBe(true);

                const cloned = await ordersApi.cloneOrderAsCrm(order.id);
                cleanup.register(`hard-delete cloned order ${cloned.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(cloned.id);
                });

                const clonedCrm = await ordersApi.getCrmOrderDetail(cloned.id);
                expect(clonedCrm.id).toBe(cloned.id);
                expect(clonedCrm.id).not.toBe(order.id);
                expect(clonedCrm.is_open, 'Cloned order must preserve is_open=true from source order').toBe(true);
                expect(clonedCrm.hourly_rate).toBe(originalCrm.hourly_rate);
                expect(getShiftsCount(clonedCrm.shifts)).toBe(getShiftsCount(originalCrm.shifts));

                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
                await ordersApi.changeOrderStatusAsCrm(cloned.id, 'active', true);

                const companyId = getCompanyId(originalCrm.client);
                const crmOpenOrders = await ordersApi.listCrmOrders({
                    is_open: true,
                    status: 'active',
                    company: companyId ?? '',
                    limit: 100,
                });
                const crmOpenIds = crmOpenOrders.map((o) => o.id);
                expect(crmOpenIds).toContain(order.id);
                expect(crmOpenIds).toContain(cloned.id);

                expect(await shiftsApi.isOrderVisibleInOpenFeed(contractorToken, order.id)).toBe(true);
                expect(await shiftsApi.isOrderVisibleInOpenFeed(contractorToken, cloned.id)).toBe(true);
            } finally {
                await cleanup.runAll();
            }
        });
    }
);

test.describe(
    'DS Order Clone Private Invite API (Positive)',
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
        test('[API-CLONE-002] Cloning closed order (is_open: false) keeps it out of open feed and delivers it via CRM invite in contractor offers', async () => {
            test.setTimeout(60_000);
            const env = getEnv();
            const cleanup = new CleanupRegistry();
            const authApi = new ToworkAuthApi();
            const contractorsApi = new ContractorsApi();
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();
            const invitesApi = new InvitesApi();

            try {
                const { token: contractorToken, contractorId } = await contractorsApi.ensureContractorSession(
                    requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                    requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                    cleanup
                );
                const profile = await authApi.getContractorProfile(contractorToken);
                const category = profile.categories?.[0];
                expect(category?.id, 'Contractor 1 must have at least 1 category').toBeTruthy();

                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: category!.id,
                    categoryName: category!.name,
                    testId: `API-CLONE-002-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 120, durationHours: 4 },
                    extraPayloadFields: { is_open: false },
                });
                cleanup.register(`hard-delete original private order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });

                const cloned = await ordersApi.cloneOrderAsCrm(order.id);
                cleanup.register(`hard-delete cloned private order ${cloned.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(cloned.id);
                });

                const clonedCrm = await ordersApi.getCrmOrderDetail(cloned.id);
                expect(clonedCrm.is_open).toBe(false);

                await ordersApi.changeOrderStatusAsCrm(cloned.id, 'active', true);

                expect(await shiftsApi.isOrderVisibleInOpenFeed(contractorToken, cloned.id)).toBe(false);

                const createdInvite = await invitesApi.createInviteAsCrm(cloned.id, contractorId);
                const foundInvite = await pollUntil(
                    async () => {
                        try {
                            return await invitesApi.getMobileInviteDetail(contractorToken, createdInvite.invite_id);
                        } catch {
                            return null;
                        }
                    },
                    {
                        timeoutMs: 20_000,
                        intervalMs: 1000,
                        description: `Cloned order invite ${createdInvite.invite_id} visible in mobile offers`,
                    }
                );
                expect(foundInvite.invite_id).toBe(createdInvite.invite_id);
                expect(foundInvite.order.id).toBe(cloned.id);
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
