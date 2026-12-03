import { expect, test } from '@shared/fixtures/apiTest.js';
import { requireDsbShiftApiEnv } from '@config/env.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { assertNoServerInfoLeak, SECURITY_FUZZ_PAYLOADS } from '@shared/helpers/testDataGenerators.js';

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

async function initDualContractorInviteContext() {
    const slot1Env = requireDsbShiftApiEnv(1);
    const slot2Env = requireDsbShiftApiEnv(2);
    const authOverrides: ApiAuthOverrides = {
        hr: { phone: slot1Env.hrPhone, otp: slot1Env.hrOtp },
        agent: { email: slot1Env.agentEmail, password: slot1Env.agentPassword },
    };
    const authApi = new ToworkAuthApi(slot1Env.apiUrl);
    const tenantsApi = new TenantsApi(slot1Env.apiUrl, undefined, authOverrides);
    const ordersApi = new OrdersApi(slot1Env.apiUrl, undefined, authOverrides);
    const invitesApi = new InvitesApi(slot1Env.apiUrl, undefined, authOverrides);

    const [contractor1Auth, contractor2Auth, hrProfile, contractor1Crm] = await Promise.all([
        authApi.loginContractorWithOtp(slot1Env.contractorPhone, slot1Env.contractorOtp),
        authApi.loginContractorWithOtp(slot2Env.contractorPhone, slot2Env.contractorOtp),
        ordersApi.getHrProfile(),
        tenantsApi.getContractorByPhoneAsAgent(slot1Env.contractorPhone),
    ]);

    const matchedCategories = await tenantsApi.resolveStoreMatchingCategories(
        contractor1Crm.categories,
        hrProfile.company.id
    );
    const pickedCategory = matchedCategories[0];
    if (!pickedCategory) {
        throw new Error('No matching store category found for DSB contractor slot 1');
    }

    return {
        ordersApi,
        invitesApi,
        contractor1Token: contractor1Auth.token,
        contractor2Token: contractor2Auth.token,
        contractor1Id: contractor1Crm.id,
        pickedCategory,
    };
}

test.describe('DSB CRM Invites API (Negative & Security) — https://redmine.eco-n-tech.co.uk/issues/23537', () => {
    test('[DSB-INVITE-005] Auth 401 across all invite routes, RBAC 403, and BOLA/IDOR isolation @dsb_api @regression @mutating @negative @security @orders', async ({
        cleanup,
        leaseSlot,
    }) => {
        const ctx = await initDualContractorInviteContext();
        await leaseSlot('dsb-contractor-1');
        await leaseSlot('dsb-contractor-2');

        const { order } = await ctx.ordersApi.createVacancyAsHr({
            categoryId: ctx.pickedCategory.id,
            categoryName: ctx.pickedCategory.name,
            testId: 'DSB-INVITE-005',
            hourlyRate: ctx.pickedCategory.hourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: computeFutureKyivDate(5),
                startTime: '10:00',
                endTime: '14:00',
            },
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ctx.ordersApi.cleanupOrderAsCrm(order.id);
        });

        const created = await ctx.invitesApi.createInviteAsCrm(order.id, ctx.contractor1Id);
        const inviteId = created.invite_id;

        const unauthChecks: Array<{ method: 'GET' | 'POST' | 'PATCH'; path: string; body?: unknown }> = [
            {
                method: 'POST',
                path: `/v1/orders/order/${order.id}/invites/`,
                body: { contractor_id: ctx.contractor1Id },
            },
            { method: 'GET', path: `/v1/orders/order/${order.id}/invites/` },
            { method: 'GET', path: '/v1/mobile/invites/' },
            { method: 'GET', path: '/v1/mobile/invites/orders/' },
            { method: 'GET', path: `/v1/mobile/invites/${inviteId}/` },
            { method: 'GET', path: `/v1/mobile/invites/${inviteId}/shifts/` },
            { method: 'PATCH', path: `/v1/mobile/invites/${inviteId}/`, body: { action: 'confirm' } },
        ];
        for (const check of unauthChecks) {
            const res = await ctx.invitesApi.probeRaw(check.path, {
                method: check.method,
                role: 'none',
                body: check.body,
            });
            expect(res.status, `Expected 401 for unauthenticated ${check.method} ${check.path}`).toBe(401);
            assertNoServerInfoLeak(res.data);
        }

        // RBAC: contractor cannot invoke CRM invite endpoints
        const rbacCreate = await ctx.invitesApi.probeRaw(`/v1/orders/order/${order.id}/invites/`, {
            method: 'POST',
            token: ctx.contractor1Token,
            body: { contractor_id: ctx.contractor1Id },
        });
        expect([401, 403]).toContain(rbacCreate.status);
        assertNoServerInfoLeak(rbacCreate.data);

        const rbacList = await ctx.invitesApi.probeRaw(`/v1/orders/order/${order.id}/invites/`, {
            method: 'GET',
            token: ctx.contractor1Token,
        });
        expect([401, 403]).toContain(rbacList.status);
        assertNoServerInfoLeak(rbacList.data);

        // BOLA/IDOR: contractor 2 cannot read or mutate contractor 1's invite
        const bolaDetail = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${inviteId}/`, {
            method: 'GET',
            token: ctx.contractor2Token,
        });
        expect([403, 404]).toContain(bolaDetail.status);
        assertNoServerInfoLeak(bolaDetail.data);

        const bolaShifts = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${inviteId}/shifts/`, {
            method: 'GET',
            token: ctx.contractor2Token,
        });
        expect([403, 404]).toContain(bolaShifts.status);
        assertNoServerInfoLeak(bolaShifts.data);

        const bolaConfirm = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${inviteId}/`, {
            method: 'PATCH',
            token: ctx.contractor2Token,
            body: { action: 'confirm' },
        });
        expect([403, 404]).toContain(bolaConfirm.status);
        assertNoServerInfoLeak(bolaConfirm.data);

        const bolaReject = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${inviteId}/`, {
            method: 'PATCH',
            token: ctx.contractor2Token,
            body: { action: 'reject', reject_reason: 'IDOR attempt' },
        });
        expect([403, 404]).toContain(bolaReject.status);
        assertNoServerInfoLeak(bolaReject.data);

        // Verify contractor 1's invite state remained untouched
        const detailAfter = await ctx.invitesApi.getMobileInviteDetail(ctx.contractor1Token, inviteId);
        expect(detailAfter.status).toBe('invited');
        expect(detailAfter.confirmed_shifts).toEqual([]);
    });

    test('[DSB-INVITE-006] Validation and boundary checks: invalid UUID, invalid action, empty/non-existent shift_ids, missing contractor_id @dsb_api @regression @mutating @negative @boundary @orders', async ({
        cleanup,
        leaseSlot,
    }) => {
        const ctx = await initDualContractorInviteContext();
        await leaseSlot('dsb-contractor-1');

        const { order } = await ctx.ordersApi.createVacancyAsHr({
            categoryId: ctx.pickedCategory.id,
            categoryName: ctx.pickedCategory.name,
            testId: 'DSB-INVITE-006',
            hourlyRate: ctx.pickedCategory.hourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: computeFutureKyivDate(6),
                startTime: '10:00',
                endTime: '14:00',
            },
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ctx.ordersApi.cleanupOrderAsCrm(order.id);
        });

        const created = await ctx.invitesApi.createInviteAsCrm(order.id, ctx.contractor1Id);
        const inviteId = created.invite_id;

        const invalidUuidOrder = await ctx.invitesApi.probeRaw('/v1/orders/order/not-a-uuid/invites/', {
            method: 'POST',
            role: 'agent',
            body: { contractor_id: ctx.contractor1Id },
        });
        expect([400, 404]).toContain(invalidUuidOrder.status);
        assertNoServerInfoLeak(invalidUuidOrder.data);

        const invalidUuidGet = await ctx.invitesApi.probeRaw('/v1/mobile/invites/not-a-uuid/', {
            method: 'GET',
            token: ctx.contractor1Token,
        });
        expect([400, 404]).toContain(invalidUuidGet.status);
        assertNoServerInfoLeak(invalidUuidGet.data);

        const invalidUuidPatch = await ctx.invitesApi.probeRaw('/v1/mobile/invites/not-a-uuid/', {
            method: 'PATCH',
            token: ctx.contractor1Token,
            body: { action: 'confirm' },
        });
        expect([400, 404]).toContain(invalidUuidPatch.status);
        assertNoServerInfoLeak(invalidUuidPatch.data);

        const missingContractor = await ctx.invitesApi.probeRaw(`/v1/orders/order/${order.id}/invites/`, {
            method: 'POST',
            role: 'agent',
            body: {},
        });
        expect([400, 422]).toContain(missingContractor.status);
        assertNoServerInfoLeak(missingContractor.data);

        const invalidAction = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${inviteId}/`, {
            method: 'PATCH',
            token: ctx.contractor1Token,
            body: { action: 'invalid_action' },
        });
        expect([400, 422]).toContain(invalidAction.status);
        assertNoServerInfoLeak(invalidAction.data);

        const emptyShiftIds = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${inviteId}/`, {
            method: 'PATCH',
            token: ctx.contractor1Token,
            body: { action: 'confirm', shift_ids: [] },
        });
        expect([400, 422]).toContain(emptyShiftIds.status);
        assertNoServerInfoLeak(emptyShiftIds.data);

        const unknownShiftId = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${inviteId}/`, {
            method: 'PATCH',
            token: ctx.contractor1Token,
            body: { action: 'confirm', shift_ids: ['00000000-0000-4000-8000-000000000000'] },
        });
        expect([400, 422]).toContain(unknownShiftId.status);
        assertNoServerInfoLeak(unknownShiftId.data);

        // Verify invite state remained invited after all rejected boundary payloads
        const detailAfter = await ctx.invitesApi.getMobileInviteDetail(ctx.contractor1Token, inviteId);
        expect(detailAfter.status).toBe('invited');
        expect(detailAfter.confirmed_shifts).toEqual([]);
    });

    test('[DSB-INVITE-007] Security fuzzing payloads in contractor_id and reject_reason never cause 5xx or leaks @dsb_api @regression @mutating @negative @security @orders', async ({
        cleanup,
        leaseSlot,
    }) => {
        const ctx = await initDualContractorInviteContext();
        await leaseSlot('dsb-contractor-1');

        const { order } = await ctx.ordersApi.createVacancyAsHr({
            categoryId: ctx.pickedCategory.id,
            categoryName: ctx.pickedCategory.name,
            testId: 'DSB-INVITE-007',
            hourlyRate: ctx.pickedCategory.hourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: computeFutureKyivDate(7),
                startTime: '10:00',
                endTime: '14:00',
            },
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ctx.ordersApi.cleanupOrderAsCrm(order.id);
        });

        const created = await ctx.invitesApi.createInviteAsCrm(order.id, ctx.contractor1Id);
        const inviteId = created.invite_id;

        expect(SECURITY_FUZZ_PAYLOADS.length).toBeGreaterThan(0);
        for (const payload of SECURITY_FUZZ_PAYLOADS) {
            const crmFuzz = await ctx.invitesApi.probeRaw(`/v1/orders/order/${order.id}/invites/`, {
                method: 'POST',
                role: 'agent',
                body: { contractor_id: payload },
            });
            expect([400, 404, 422], `Unexpected status ${crmFuzz.status} for contractor_id fuzz`).toContain(
                crmFuzz.status
            );
            assertNoServerInfoLeak(crmFuzz.data);
        }

        // Verify CRM invite count stayed unchanged (only the 1 legitimate invite)
        const crmInvitesAfter = await ctx.invitesApi.listOrderInvitesAsCrm(order.id);
        expect(crmInvitesAfter).toHaveLength(1);

        // Fuzz reject_reason on non-existent invite UUID to test parser/validator resilience without 5xx
        for (const payload of SECURITY_FUZZ_PAYLOADS) {
            const rejectFuzz = await ctx.invitesApi.probeRaw(
                '/v1/mobile/invites/00000000-0000-4000-8000-000000000000/',
                {
                    method: 'PATCH',
                    token: ctx.contractor1Token,
                    body: { action: 'reject', reject_reason: payload },
                }
            );
            expect([400, 404, 422], `Unexpected status ${rejectFuzz.status} for reject_reason fuzz`).toContain(
                rejectFuzz.status
            );
            assertNoServerInfoLeak(rejectFuzz.data);
        }

        // Verify legitimate invite remained untouched
        const detailAfter = await ctx.invitesApi.getMobileInviteDetail(ctx.contractor1Token, inviteId);
        expect(detailAfter.status).toBe('invited');
    });

    test('[DSB-INVITE-008] Cross-order shift_ids injection, missing shift_ids on multi-shift confirm, and long reject_reason validation @dsb_api @regression @mutating @negative @security @orders', async ({
        cleanup,
        leaseSlot,
    }) => {
        const ctx = await initDualContractorInviteContext();
        await leaseSlot('dsb-contractor-1');

        const { order: orderA, shiftId: foreignShiftId } = await ctx.ordersApi.createVacancyAsHr({
            categoryId: ctx.pickedCategory.id,
            categoryName: ctx.pickedCategory.name,
            testId: 'DSB-INVITE-008A',
            hourlyRate: ctx.pickedCategory.hourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: computeFutureKyivDate(8),
                startTime: '09:00',
                endTime: '12:00',
            },
        });
        cleanup.register(`cleanup orderA ${orderA.id}`, async () => {
            await ctx.ordersApi.cleanupOrderAsCrm(orderA.id);
        });

        const { order: orderB } = await ctx.ordersApi.createVacancyAsHr({
            categoryId: ctx.pickedCategory.id,
            categoryName: ctx.pickedCategory.name,
            testId: 'DSB-INVITE-008B',
            hourlyRate: ctx.pickedCategory.hourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: computeFutureKyivDate(9),
                startTime: '09:00',
                endTime: '12:00',
            },
            extraShifts: [{ start: '14:00', end: '17:00', amount: 1 }],
        });
        cleanup.register(`cleanup orderB ${orderB.id}`, async () => {
            await ctx.ordersApi.cleanupOrderAsCrm(orderB.id);
        });

        const inviteB = await ctx.invitesApi.createInviteAsCrm(orderB.id, ctx.contractor1Id);

        // 1. Cross-order shift injection: shiftId from orderA must be rejected for inviteB
        const crossShiftRes = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${inviteB.invite_id}/`, {
            method: 'PATCH',
            token: ctx.contractor1Token,
            body: { action: 'confirm', shift_ids: [foreignShiftId] },
        });
        expect([400, 422]).toContain(crossShiftRes.status);
        assertNoServerInfoLeak(crossShiftRes.data);

        // 2. Confirm multi-shift invite without shift_ids must fail validation (no silent confirm-all)
        const noShiftsRes = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${inviteB.invite_id}/`, {
            method: 'PATCH',
            token: ctx.contractor1Token,
            body: { action: 'confirm' },
        });
        expect([400, 422]).toContain(noShiftsRes.status);
        assertNoServerInfoLeak(noShiftsRes.data);

        // 3. Oversized reject_reason (5000 chars) must not cause 5xx
        const longReasonRes = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${inviteB.invite_id}/`, {
            method: 'PATCH',
            token: ctx.contractor1Token,
            body: { action: 'reject', reject_reason: 'A'.repeat(5000) },
        });
        expect([200, 400, 422]).toContain(longReasonRes.status);
        assertNoServerInfoLeak(longReasonRes.data);
    });
});
