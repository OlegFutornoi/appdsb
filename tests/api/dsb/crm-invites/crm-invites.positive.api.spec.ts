import { expect, test } from '@shared/fixtures/apiTest.js';
import { requireDsbShiftApiEnv } from '@config/env.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function computeFutureKyivDate(daysAhead: number): string {
    const target = new Date(Date.now() + daysAhead * 86_400_000);
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(target);
    const year = parts.find((p) => p.type === 'year')?.value ?? '';
    const month = parts.find((p) => p.type === 'month')?.value ?? '';
    const day = parts.find((p) => p.type === 'day')?.value ?? '';
    return `${year}-${month}-${day}`;
}

async function initDsbInviteContext(slot: 1 | 2 = 1) {
    const dsbEnv = requireDsbShiftApiEnv(slot);
    const authOverrides: ApiAuthOverrides = {
        hr: { phone: dsbEnv.hrPhone, otp: dsbEnv.hrOtp },
        agent: { email: dsbEnv.agentEmail, password: dsbEnv.agentPassword },
    };
    const authApi = new ToworkAuthApi(dsbEnv.apiUrl);
    const tenantsApi = new TenantsApi(dsbEnv.apiUrl, undefined, authOverrides);
    const ordersApi = new OrdersApi(dsbEnv.apiUrl, undefined, authOverrides);
    const invitesApi = new InvitesApi(dsbEnv.apiUrl, undefined, authOverrides);

    const [contractorAuth, hrProfile, contractorCrm] = await Promise.all([
        authApi.loginContractorWithOtp(dsbEnv.contractorPhone, dsbEnv.contractorOtp),
        ordersApi.getHrProfile(),
        tenantsApi.getContractorByPhoneAsAgent(dsbEnv.contractorPhone),
    ]);
    const matchedCategories = await tenantsApi.resolveStoreMatchingCategories(
        contractorCrm.categories,
        hrProfile.company.id
    );
    const pickedCategory = matchedCategories[0];
    if (!pickedCategory) {
        throw new Error('No matching store category found for DSB contractor');
    }

    return {
        dsbEnv,
        ordersApi,
        invitesApi,
        contractorToken: contractorAuth.token,
        contractorId: contractorCrm.id,
        pickedCategory,
    };
}

test.describe('DSB CRM Invites API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23537', () => {
    test.describe.configure({ mode: 'serial' });

    test('[DSB-INVITE-001] 1-shift CRM invite lifecycle: create -> list -> confirm @dsb_api @smoke @regression @mutating @positive @orders', async ({
        cleanup,
        leaseSlot,
    }) => {
        const ctx = await initDsbInviteContext(1);
        await leaseSlot(`dsb-contractor-${ctx.dsbEnv.slot}`);

        const { order, shiftId } = await ctx.ordersApi.createVacancyAsHr({
            categoryId: ctx.pickedCategory.id,
            categoryName: ctx.pickedCategory.name,
            testId: 'DSB-INVITE-001',
            hourlyRate: ctx.pickedCategory.hourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: computeFutureKyivDate(10),
                startTime: '10:00',
                endTime: '14:00',
            },
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ctx.ordersApi.cleanupOrderAsCrm(order.id);
        });

        const created = await ctx.invitesApi.createInviteAsCrm(order.id, ctx.contractorId);
        expect(created.invite_id).toBeTruthy();

        const crmInvites = await ctx.invitesApi.listOrderInvitesAsCrm(order.id);
        expect(crmInvites.length).toBeGreaterThan(0);
        const crmInvite = crmInvites.find((inv) => inv.id === created.invite_id);
        expect(crmInvite).toBeDefined();
        expect(crmInvite?.contractor.id).toBe(ctx.contractorId);
        expect(crmInvite?.status).toBe('invited');
        expect(crmInvite?.confirmed_shifts).toEqual([]);

        const mobilePage = await ctx.invitesApi.listMobileInvites(ctx.contractorToken);
        expect(mobilePage.results.length).toBeGreaterThan(0);
        const mobileSummary = mobilePage.results.find((inv) => inv.invite_id === created.invite_id);
        expect(mobileSummary).toBeDefined();
        expect(mobileSummary?.status).toBe('invited');

        const mobileOrders = await ctx.invitesApi.listMobileInviteOrders(ctx.contractorToken);
        const invitedOrder = mobileOrders.find((item) => item.invite_id === created.invite_id);
        expect(invitedOrder).toBeDefined();
        expect(invitedOrder?.order.id).toBe(order.id);

        const detailBefore = await ctx.invitesApi.getMobileInviteDetail(ctx.contractorToken, created.invite_id);
        expect(detailBefore.status).toBe('invited');
        expect(detailBefore.order.id).toBe(order.id);
        expect(detailBefore.shifts).toBeDefined();
        expect((detailBefore.shifts ?? []).map((s) => s.id)).toContain(shiftId);

        const shiftsList = await ctx.invitesApi.listMobileInviteShifts(ctx.contractorToken, created.invite_id);
        expect(shiftsList).toHaveLength(1);
        expect(shiftsList[0]?.id).toBe(shiftId);

        const confirmed = await ctx.invitesApi.confirmInviteAsContractor(ctx.contractorToken, created.invite_id, [
            shiftId,
        ]);
        expect(confirmed.invite_id).toBe(created.invite_id);
        expect(confirmed.status).toBe('confirmed');
        expect(confirmed.confirmed_shifts.map((s) => s.id)).toEqual([shiftId]);

        const detailAfter = await ctx.invitesApi.getMobileInviteDetail(ctx.contractorToken, created.invite_id);
        expect(detailAfter.status).toBe('confirmed');
        expect(detailAfter.confirmed_shifts.map((s) => s.id)).toEqual([shiftId]);

        const crmInvitesAfter = await ctx.invitesApi.listOrderInvitesAsCrm(order.id);
        const crmAfter = crmInvitesAfter.find((inv) => inv.id === created.invite_id);
        expect(crmAfter?.status).toBe('confirmed');
        expect(crmAfter?.confirmed_shifts.map((s) => s.id)).toEqual([shiftId]);
    });

    test('[DSB-INVITE-002] 2-shift CRM invite: list both shifts and confirm 1 selected shift @dsb_api @regression @mutating @positive @orders', async ({
        cleanup,
        leaseSlot,
    }) => {
        const ctx = await initDsbInviteContext(1);
        await leaseSlot(`dsb-contractor-${ctx.dsbEnv.slot}`);

        const { order } = await ctx.ordersApi.createVacancyAsHr({
            categoryId: ctx.pickedCategory.id,
            categoryName: ctx.pickedCategory.name,
            testId: 'DSB-INVITE-002',
            hourlyRate: ctx.pickedCategory.hourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: computeFutureKyivDate(11),
                startTime: '09:00',
                endTime: '13:00',
            },
            extraShifts: [{ start: '14:00', end: '18:00', amount: 1 }],
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ctx.ordersApi.cleanupOrderAsCrm(order.id);
        });

        const orderShiftIds = (order.shifts ?? []).map((s) => s.id);
        expect(orderShiftIds).toHaveLength(2);

        const created = await ctx.invitesApi.createInviteAsCrm(order.id, ctx.contractorId);
        const detail = await ctx.invitesApi.getMobileInviteDetail(ctx.contractorToken, created.invite_id);
        expect(detail.shifts).toHaveLength(2);

        const shiftsList = await ctx.invitesApi.listMobileInviteShifts(ctx.contractorToken, created.invite_id);
        expect(shiftsList).toHaveLength(2);
        const selectedShiftId = shiftsList[1]?.id ?? '';
        expect(orderShiftIds).toContain(selectedShiftId);

        const confirmed = await ctx.invitesApi.confirmInviteAsContractor(ctx.contractorToken, created.invite_id, [
            selectedShiftId,
        ]);
        expect(confirmed.status).toBe('confirmed');
        expect(confirmed.confirmed_shifts.map((s) => s.id)).toEqual([selectedShiftId]);

        const detailAfter = await ctx.invitesApi.getMobileInviteDetail(ctx.contractorToken, created.invite_id);
        expect(detailAfter.status).toBe('confirmed');
        expect(detailAfter.confirmed_shifts.map((s) => s.id)).toEqual([selectedShiftId]);
    });

    test('[DSB-INVITE-003] CRM invite rejection with reject_reason persists in mobile and CRM lists @dsb_api @regression @mutating @positive @orders', async ({
        cleanup,
        leaseSlot,
    }) => {
        const ctx = await initDsbInviteContext(1);
        await leaseSlot(`dsb-contractor-${ctx.dsbEnv.slot}`);

        const { order } = await ctx.ordersApi.createVacancyAsHr({
            categoryId: ctx.pickedCategory.id,
            categoryName: ctx.pickedCategory.name,
            testId: 'DSB-INVITE-003',
            hourlyRate: ctx.pickedCategory.hourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: computeFutureKyivDate(12),
                startTime: '10:00',
                endTime: '14:00',
            },
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ctx.ordersApi.cleanupOrderAsCrm(order.id);
        });

        const created = await ctx.invitesApi.createInviteAsCrm(order.id, ctx.contractorId);
        const reason = 'AQATEST schedule conflict';

        const rejected = await ctx.invitesApi.rejectInviteAsContractor(ctx.contractorToken, created.invite_id, reason);
        expect(rejected.status).toBe('rejected');
        expect(rejected.reject_reason).toBe(reason);
        expect(rejected.confirmed_shifts).toEqual([]);

        const mobilePage = await ctx.invitesApi.listMobileInvites(ctx.contractorToken);
        const activeAfterReject = mobilePage.results.find((inv) => inv.invite_id === created.invite_id);
        expect(activeAfterReject).toBeUndefined();

        const detailAfter = await ctx.invitesApi.getMobileInviteDetail(ctx.contractorToken, created.invite_id);
        expect(detailAfter.status).toBe('rejected');
        expect(detailAfter.reject_reason).toBe(reason);
        expect(detailAfter.confirmed_shifts).toEqual([]);

        const crmInvites = await ctx.invitesApi.listOrderInvitesAsCrm(order.id);
        const crmRejected = crmInvites.find((inv) => inv.id === created.invite_id);
        expect(crmRejected?.status).toBe('rejected');
        expect(crmRejected?.reject_reason).toBe(reason);
    });

    test('[DSB-INVITE-004] Duplicate invite and re-actioning handled invite return 409 Conflict @dsb_api @regression @mutating @positive @orders', async ({
        cleanup,
        leaseSlot,
    }) => {
        const ctx = await initDsbInviteContext(1);
        await leaseSlot(`dsb-contractor-${ctx.dsbEnv.slot}`);

        const { order, shiftId } = await ctx.ordersApi.createVacancyAsHr({
            categoryId: ctx.pickedCategory.id,
            categoryName: ctx.pickedCategory.name,
            testId: 'DSB-INVITE-004',
            hourlyRate: ctx.pickedCategory.hourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: computeFutureKyivDate(13),
                startTime: '10:00',
                endTime: '14:00',
            },
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ctx.ordersApi.cleanupOrderAsCrm(order.id);
        });

        const created = await ctx.invitesApi.createInviteAsCrm(order.id, ctx.contractorId);

        const dupRes = await ctx.invitesApi.probeRaw(`/v1/orders/order/${order.id}/invites/`, {
            method: 'POST',
            role: 'agent',
            body: { contractor_id: ctx.contractorId },
        });
        expect(dupRes.status).toBe(409);
        assertNoServerInfoLeak(dupRes.data);

        await ctx.invitesApi.confirmInviteAsContractor(ctx.contractorToken, created.invite_id, [shiftId]);

        const reConfirmRes = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${created.invite_id}/`, {
            method: 'PATCH',
            token: ctx.contractorToken,
            body: { action: 'confirm', shift_ids: [shiftId] },
        });
        expect(reConfirmRes.status).toBe(409);
        assertNoServerInfoLeak(reConfirmRes.data);

        const reRejectRes = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${created.invite_id}/`, {
            method: 'PATCH',
            token: ctx.contractorToken,
            body: { action: 'reject', reject_reason: 'Late reject attempt' },
        });
        expect(reRejectRes.status).toBe(409);
        assertNoServerInfoLeak(reRejectRes.data);

        const detailAfter = await ctx.invitesApi.getMobileInviteDetail(ctx.contractorToken, created.invite_id);
        expect(detailAfter.status).toBe('confirmed');
        expect(detailAfter.confirmed_shifts.map((s) => s.id)).toEqual([shiftId]);
    });
});
