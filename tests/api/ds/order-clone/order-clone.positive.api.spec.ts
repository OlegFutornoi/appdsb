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

function getCategoryId(category: unknown): string | undefined {
    if (typeof category === 'string') return category;
    if (category && typeof category === 'object' && 'id' in category && typeof category.id === 'string') {
        return category.id;
    }
    return undefined;
}

function getAddressesSignature(addresses: unknown): string[] {
    if (!Array.isArray(addresses)) return [];
    return addresses
        .map((addr) => {
            if (!addr || typeof addr !== 'object') return '';
            const a = addr as { city?: string; street?: string; house_number?: string };
            return `${a.city ?? ''}|${a.street ?? ''}|${a.house_number ?? ''}`;
        })
        .sort();
}

test.describe(
    'DS Order Clone API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23572',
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
                expect(getCompanyId(originalCrm.client), 'Source order must have client id').toBeTruthy();
                expect(getCategoryId(originalCrm.category), 'Source order must match seeded category').toBe(
                    category!.id
                );
                expect(originalCrm.hourly_rate, 'Source order must have non-empty hourly_rate').toBeTruthy();
                expect(getShiftsCount(originalCrm.shifts), 'Source order must have >= 1 shift').toBeGreaterThan(0);
                expect(
                    getAddressesSignature(originalCrm.addresses).length,
                    'Source order must have >= 1 address'
                ).toBeGreaterThan(0);

                const cloned = await ordersApi.cloneOrderAsCrm(order.id);
                cleanup.register(`hard-delete cloned order ${cloned.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(cloned.id);
                });

                const clonedCrm = await ordersApi.getCrmOrderDetail(cloned.id);
                expect(clonedCrm.id).toBe(cloned.id);
                expect(clonedCrm.id).not.toBe(order.id);
                expect(clonedCrm.is_open, 'Cloned order must preserve is_open=true from source order').toBe(true);
                expect(clonedCrm.name, 'Cloned order must preserve order name').toBe(originalCrm.name);
                expect(getCompanyId(clonedCrm.client), 'Cloned order must preserve client company').toBe(
                    getCompanyId(originalCrm.client)
                );
                expect(getCategoryId(clonedCrm.category), 'Cloned order must preserve category').toBe(
                    getCategoryId(originalCrm.category)
                );
                expect(getAddressesSignature(clonedCrm.addresses), 'Cloned order must preserve addresses').toEqual(
                    getAddressesSignature(originalCrm.addresses)
                );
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
    'DS Order Clone Private Invite API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23572',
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

test.describe(
    'DS Order Clone Across Lifecycle Statuses (Positive, Non-Prod) — https://redmine.eco-n-tech.co.uk/issues/23572',
    {
        tag: [
            '@ds_api', // product
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-CLONE-006] Cloning active and paused open orders preserves is_open: true and core business fields', async () => {
            test.setTimeout(90_000);
            const cleanup = new CleanupRegistry();
            const ordersApi = new OrdersApi();

            try {
                const baseline = await ordersApi.listCrmOrders({ limit: 20 });
                const catSource = requireDefined(
                    baseline.find((o) => Boolean(getCategoryId(o.category))),
                    'Need at least 1 existing CRM order with a valid category'
                );
                const categoryId = requireDefined(getCategoryId(catSource.category), 'Missing category id');

                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId,
                    categoryName: `AqaCloneStatus-${Date.now()}`,
                    testId: `API-CLONE-006-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 120, durationHours: 4 },
                    extraPayloadFields: { is_open: true },
                });
                cleanup.register(`cleanup source order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });

                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
                const activeSource = await ordersApi.getCrmOrderDetail(order.id);
                expect(activeSource.status).toBe('active');
                expect(activeSource.is_open).toBe(true);
                expect(activeSource.hourly_rate, 'Active source order must have non-empty hourly_rate').toBeTruthy();
                expect(getShiftsCount(activeSource.shifts), 'Active source order must have >= 1 shift').toBeGreaterThan(
                    0
                );

                const cloneFromActive = await ordersApi.cloneOrderAsCrm(order.id);
                cleanup.register(`cleanup clone-from-active ${cloneFromActive.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(cloneFromActive.id);
                });
                const cloneFromActiveDetail = await ordersApi.getCrmOrderDetail(cloneFromActive.id);
                expect(cloneFromActiveDetail.is_open, 'Clone of active order must preserve is_open=true').toBe(true);
                expect(cloneFromActiveDetail.name).toBe(activeSource.name);
                expect(cloneFromActiveDetail.hourly_rate).toBe(activeSource.hourly_rate);
                expect(getShiftsCount(cloneFromActiveDetail.shifts)).toBe(getShiftsCount(activeSource.shifts));

                await ordersApi.changeOrderStatusAsCrm(order.id, 'paused', true);
                const pausedSource = await ordersApi.getCrmOrderDetail(order.id);
                expect(pausedSource.status).toBe('paused');
                expect(pausedSource.hourly_rate, 'Paused source order must have non-empty hourly_rate').toBeTruthy();
                expect(getShiftsCount(pausedSource.shifts), 'Paused source order must have >= 1 shift').toBeGreaterThan(
                    0
                );

                const cloneFromPaused = await ordersApi.cloneOrderAsCrm(order.id);
                cleanup.register(`cleanup clone-from-paused ${cloneFromPaused.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(cloneFromPaused.id);
                });
                const cloneFromPausedDetail = await ordersApi.getCrmOrderDetail(cloneFromPaused.id);
                expect(cloneFromPausedDetail.is_open, 'Clone of paused order must preserve is_open=true').toBe(true);
                expect(cloneFromPausedDetail.name).toBe(pausedSource.name);
                expect(cloneFromPausedDetail.hourly_rate).toBe(pausedSource.hourly_rate);
                expect(getShiftsCount(cloneFromPausedDetail.shifts)).toBe(getShiftsCount(pausedSource.shifts));
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
