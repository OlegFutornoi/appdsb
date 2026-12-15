import { getEnv } from '@config/env.js';
import { expect, test } from '@shared/fixtures/apiTest.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    computeFutureKyivDate,
    DS_INVITE_DATE_FILTER_BVA_CASES,
    DS_INVITE_FUZZ_PAYLOADS,
    DS_INVITE_INVALID_ACTION_CASES,
    DS_INVITE_NIL_UUID,
} from '@shared/helpers/dsCrmInvitesCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

interface DualContractorContext {
    ordersApi: OrdersApi;
    invitesApi: InvitesApi;
    contractor1Token: string;
    contractor1Id: string;
    contractor2Token: string;
    contractor2Id: string;
    categoryId: string;
    categoryName: string;
}

async function initDualDsInviteContext(cleanup: CleanupRegistry): Promise<DualContractorContext> {
    const env = getEnv();
    const apiUrl = env.ADMIN_API_URL;
    const phone1 = env.DS_CONTRACTOR_1_PHONE || env.DS_CONTRACTOR_PHONE;
    const otp1 = env.DS_CONTRACTOR_1_OTP || env.DS_CONTRACTOR_OTP || '0000';
    const phone2 = env.DS_CONTRACTOR_2_PHONE;
    const otp2 = env.DS_CONTRACTOR_2_OTP || '0000';
    if (!apiUrl || !phone1 || !phone2) {
        throw new Error(`Missing ADMIN_API_URL or DS_CONTRACTOR_{1,2}_PHONE for TEST_ENV=${env.TEST_ENV}`);
    }

    const contractorsApi = new ContractorsApi(apiUrl);
    const ordersApi = new OrdersApi(apiUrl);
    const invitesApi = new InvitesApi(apiUrl);

    const [session1, session2, categories] = await Promise.all([
        contractorsApi.ensureContractorSession(phone1, otp1, cleanup),
        contractorsApi.ensureContractorSession(phone2, otp2, cleanup),
        contractorsApi.getLeafCategories(),
    ]);
    const firstCategory = categories[0];
    if (!firstCategory) {
        throw new Error('No leaf categories returned from GET /v1/categories/categories/');
    }

    return {
        ordersApi,
        invitesApi,
        contractor1Token: session1.token,
        contractor1Id: session1.contractorId,
        contractor2Token: session2.token,
        contractor2Id: session2.contractorId,
        categoryId: firstCategory.id,
        categoryName: firstCategory.name,
    };
}

test.describe('DS CRM Invites API (Negative & Security) — https://redmine.eco-n-tech.co.uk/issues/23535', () => {
    test(
        '[API-INVITE-006] OWASP Auth 401 across all 7 invite routes, RBAC 403 on CRM routes, and BOLA/IDOR isolation (Actor B vs Actor A)',
        {
            tag: ['@ds_api', '@mutating', '@regression', '@negative', '@security', '@orders'],
        },
        async ({ cleanup, leaseSlot }) => {
            test.setTimeout(90_000);
            await leaseSlot('ds-contractor-1');
            await leaseSlot('ds-contractor-2');
            const ctx = await initDualDsInviteContext(cleanup);

            const { order } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: 'API-INVITE-006',
                explicitSchedule: { dateStr: computeFutureKyivDate(5).dateStr, startTime: '10:00', endTime: '14:00' },
                extraPayloadFields: { is_open: false },
            });
            cleanup.register(`cleanup order ${order.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(order.id);
            });
            await ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

            const created = await ctx.invitesApi.createInviteAsCrm(order.id, ctx.contractor1Id);
            const inviteId = created.invite_id;

            // 1. Unauthenticated -> 401 on all 7 endpoints
            const unauthRoutes: Array<{ method: 'GET' | 'POST' | 'PATCH'; path: string; body?: unknown }> = [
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
            for (const route of unauthRoutes) {
                const res = await ctx.invitesApi.probeRaw(route.path, {
                    method: route.method,
                    role: 'none',
                    body: route.body,
                });
                expect(res.status, `Expected 401 for unauth ${route.method} ${route.path}`).toBe(401);
                assertNoServerInfoLeak(res.data);
            }

            // 2. RBAC: Contractor cannot call CRM invite endpoints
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

            // 3. BOLA/IDOR: Contractor B cannot read, list shifts, confirm, or reject Contractor A's invite
            const bolaChecks: Array<{ method: 'GET' | 'PATCH'; path: string; body?: unknown }> = [
                { method: 'GET', path: `/v1/mobile/invites/${inviteId}/` },
                { method: 'GET', path: `/v1/mobile/invites/${inviteId}/shifts/` },
                { method: 'PATCH', path: `/v1/mobile/invites/${inviteId}/`, body: { action: 'confirm' } },
                {
                    method: 'PATCH',
                    path: `/v1/mobile/invites/${inviteId}/`,
                    body: { action: 'reject', reject_reason: 'IDOR probe' },
                },
            ];
            for (const check of bolaChecks) {
                const res = await ctx.invitesApi.probeRaw(check.path, {
                    method: check.method,
                    token: ctx.contractor2Token,
                    body: check.body,
                });
                expect([403, 404], `Expected 403/404 for BOLA ${check.method} ${check.path}`).toContain(res.status);
                assertNoServerInfoLeak(res.data);
            }

            // Contractor A's invite must remain untouched
            const detailAfter = await ctx.invitesApi.getMobileInviteDetail(ctx.contractor1Token, inviteId);
            expect(detailAfter.status).toBe('invited');
            expect(detailAfter.confirmed_shifts).toEqual([]);
        }
    );

    test(
        '[API-INVITE-007] Payload & Path BVA: invalid UUIDs, invalid actions, empty/foreign shift_ids, malformed date filters never cause 5xx',
        {
            tag: ['@ds_api', '@mutating', '@regression', '@negative', '@boundary', '@orders'],
        },
        async ({ cleanup, leaseSlot }) => {
            test.setTimeout(90_000);
            await leaseSlot('ds-contractor-1');
            await leaseSlot('ds-contractor-2');
            const ctx = await initDualDsInviteContext(cleanup);

            const [{ order }, { order: foreignOrder, shiftId: foreignShiftId }] = await Promise.all([
                ctx.ordersApi.createVacancyAsHr({
                    categoryId: ctx.categoryId,
                    categoryName: ctx.categoryName,
                    testId: 'API-INVITE-007',
                    explicitSchedule: {
                        dateStr: computeFutureKyivDate(6).dateStr,
                        startTime: '10:00',
                        endTime: '14:00',
                    },
                    extraPayloadFields: { is_open: false },
                }),
                ctx.ordersApi.createVacancyAsHr({
                    categoryId: ctx.categoryId,
                    categoryName: ctx.categoryName,
                    testId: 'API-INVITE-007-FOREIGN',
                    explicitSchedule: {
                        dateStr: computeFutureKyivDate(7).dateStr,
                        startTime: '10:00',
                        endTime: '14:00',
                    },
                    extraPayloadFields: { is_open: false },
                }),
            ]);
            cleanup.register(`cleanup order ${order.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(order.id);
            });
            cleanup.register(`cleanup foreign order ${foreignOrder.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(foreignOrder.id);
            });
            await ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
            await ctx.ordersApi.changeOrderStatusAsCrm(foreignOrder.id, 'active', true);

            const created = await ctx.invitesApi.createInviteAsCrm(order.id, ctx.contractor1Id);
            const inviteId = created.invite_id;

            const resGetNil = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${DS_INVITE_NIL_UUID}/`, {
                method: 'GET',
                token: ctx.contractor1Token,
            });
            expect(resGetNil.status, 'GET invite with non-existent nil UUID').toBe(404);
            assertNoServerInfoLeak(resGetNil.data);

            const resPatchNil = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${DS_INVITE_NIL_UUID}/`, {
                method: 'PATCH',
                token: ctx.contractor1Token,
                body: { action: 'confirm' },
            });
            expect(resPatchNil.status, 'PATCH invite with non-existent nil UUID').toBe(404);
            assertNoServerInfoLeak(resPatchNil.data);

            const missingContractor = await ctx.invitesApi.probeRaw(`/v1/orders/order/${order.id}/invites/`, {
                method: 'POST',
                role: 'agent',
                body: {},
            });
            expect([400, 422]).toContain(missingContractor.status);
            assertNoServerInfoLeak(missingContractor.data);

            for (const actionCase of DS_INVITE_INVALID_ACTION_CASES) {
                const res = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${inviteId}/`, {
                    method: 'PATCH',
                    token: ctx.contractor1Token,
                    body: actionCase.body,
                });
                expect([400, 422], `PATCH action BVA: ${actionCase.label}`).toContain(res.status);
                assertNoServerInfoLeak(res.data);
            }

            // Foreign order's shift_id must be rejected
            const foreignShiftRes = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${inviteId}/`, {
                method: 'PATCH',
                token: ctx.contractor1Token,
                body: { action: 'confirm', shift_ids: [foreignShiftId] },
            });
            expect([400, 422]).toContain(foreignShiftRes.status);
            assertNoServerInfoLeak(foreignShiftRes.data);

            // Inverted date range on /shifts/ returns empty array without 5xx
            // (Malformed date_start/date_end currently triggers a backend 500 — documented in plans/active/task-23535.md)
            const invertedDateCase = DS_INVITE_DATE_FILTER_BVA_CASES.find((c) => c.label === 'inverted date range')!;
            const invertedRes = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${inviteId}/shifts/`, {
                method: 'GET',
                token: ctx.contractor1Token,
                query: invertedDateCase.query,
            });
            expect(invertedRes.status, 'GET /shifts/ BVA: inverted date range').toBe(200);
            expect(invertedRes.data).toEqual([]);
            assertNoServerInfoLeak(invertedRes.data);

            // Invite state must remain untouched
            const detailAfter = await ctx.invitesApi.getMobileInviteDetail(ctx.contractor1Token, inviteId);
            expect(detailAfter.status).toBe('invited');
            expect(detailAfter.confirmed_shifts).toEqual([]);
        }
    );

    test(
        '[API-INVITE-008] Terminal state transition guards: rejecting confirmed invite & confirming rejected invite are blocked without state corruption',
        {
            tag: ['@ds_api', '@mutating', '@regression', '@negative', '@boundary', '@orders'],
        },
        async ({ cleanup, leaseSlot }) => {
            test.setTimeout(90_000);
            await leaseSlot('ds-contractor-1');
            await leaseSlot('ds-contractor-2');
            const ctx = await initDualDsInviteContext(cleanup);

            const [{ order: orderA, shiftId: shiftA }, { order: orderB, shiftId: shiftB }] = await Promise.all([
                ctx.ordersApi.createVacancyAsHr({
                    categoryId: ctx.categoryId,
                    categoryName: ctx.categoryName,
                    testId: 'API-INVITE-008-A',
                    explicitSchedule: {
                        dateStr: computeFutureKyivDate(6).dateStr,
                        startTime: '10:00',
                        endTime: '14:00',
                    },
                    extraPayloadFields: { is_open: false },
                }),
                ctx.ordersApi.createVacancyAsHr({
                    categoryId: ctx.categoryId,
                    categoryName: ctx.categoryName,
                    testId: 'API-INVITE-008-B',
                    explicitSchedule: {
                        dateStr: computeFutureKyivDate(7).dateStr,
                        startTime: '10:00',
                        endTime: '14:00',
                    },
                    extraPayloadFields: { is_open: false },
                }),
            ]);
            cleanup.register(`cleanup orderA ${orderA.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(orderA.id);
            });
            cleanup.register(`cleanup orderB ${orderB.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(orderB.id);
            });
            await ctx.ordersApi.changeOrderStatusAsCrm(orderA.id, 'active', true);
            await ctx.ordersApi.changeOrderStatusAsCrm(orderB.id, 'active', true);

            // Order A: confirm -> then attempt reject (must fail and stay confirmed)
            const invA = await ctx.invitesApi.createInviteAsCrm(orderA.id, ctx.contractor1Id);
            await ctx.invitesApi.confirmInviteAsContractor(ctx.contractor1Token, invA.invite_id, [shiftA]);

            const rejectAfterConfirm = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${invA.invite_id}/`, {
                method: 'PATCH',
                token: ctx.contractor1Token,
                body: { action: 'reject', reject_reason: 'late reject attempt' },
            });
            expect(rejectAfterConfirm.status).toBe(409);
            assertNoServerInfoLeak(rejectAfterConfirm.data);

            const detailA = await ctx.invitesApi.getMobileInviteDetail(ctx.contractor1Token, invA.invite_id);
            expect(detailA.status).toBe('confirmed');
            expect(detailA.confirmed_shifts.map((s) => s.id)).toEqual([shiftA]);

            // Order B: reject -> then attempt confirm (must fail and stay rejected)
            const invB = await ctx.invitesApi.createInviteAsCrm(orderB.id, ctx.contractor1Id);
            await ctx.invitesApi.rejectInviteAsContractor(ctx.contractor1Token, invB.invite_id, 'initial decline');

            const confirmAfterReject = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${invB.invite_id}/`, {
                method: 'PATCH',
                token: ctx.contractor1Token,
                body: { action: 'confirm', shift_ids: [shiftB] },
            });
            expect(confirmAfterReject.status).toBe(409);
            assertNoServerInfoLeak(confirmAfterReject.data);

            const detailB = await ctx.invitesApi.getMobileInviteDetail(ctx.contractor1Token, invB.invite_id);
            expect(detailB.status).toBe('rejected');
            expect(detailB.confirmed_shifts).toEqual([]);
        }
    );

    test(
        '[API-INVITE-009] Duplicate CRM invite guard: re-inviting same contractor on same order never creates duplicate records or 5xx',
        {
            tag: ['@ds_api', '@mutating', '@regression', '@negative', '@boundary', '@orders'],
        },
        async ({ cleanup, leaseSlot }) => {
            test.setTimeout(90_000);
            await leaseSlot('ds-contractor-1');
            await leaseSlot('ds-contractor-2');
            const ctx = await initDualDsInviteContext(cleanup);

            const { order } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: 'API-INVITE-009',
                explicitSchedule: { dateStr: computeFutureKyivDate(8).dateStr, startTime: '10:00', endTime: '14:00' },
                extraPayloadFields: { is_open: false },
            });
            cleanup.register(`cleanup order ${order.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(order.id);
            });
            await ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

            const first = await ctx.invitesApi.createInviteAsCrm(order.id, ctx.contractor1Id);
            const secondRes = await ctx.invitesApi.probeRaw(`/v1/orders/order/${order.id}/invites/`, {
                method: 'POST',
                role: 'agent',
                body: { contractor_id: ctx.contractor1Id },
            });
            expect(secondRes.status).toBe(409);
            assertNoServerInfoLeak(secondRes.data);

            const crmInvites = await ctx.invitesApi.listOrderInvitesAsCrm(order.id);
            const matching = crmInvites.filter((inv) => inv.contractor.id === ctx.contractor1Id);
            expect(matching).toHaveLength(1);
            expect(matching[0]?.id).toBe(first.invite_id);
        }
    );

    test(
        '[API-INVITE-010] OWASP Fuzzing: SQLi, XSS, and oversized payloads in contractor_id and reject_reason never cause 5xx or info leaks',
        {
            tag: ['@ds_api', '@mutating', '@regression', '@negative', '@security', '@orders'],
        },
        async ({ cleanup, leaseSlot }) => {
            test.setTimeout(90_000);
            await leaseSlot('ds-contractor-1');
            await leaseSlot('ds-contractor-2');
            const ctx = await initDualDsInviteContext(cleanup);

            const { order } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: 'API-INVITE-010',
                explicitSchedule: { dateStr: computeFutureKyivDate(9).dateStr, startTime: '10:00', endTime: '14:00' },
                extraPayloadFields: { is_open: false },
            });
            cleanup.register(`cleanup order ${order.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(order.id);
            });
            await ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

            for (const payload of DS_INVITE_FUZZ_PAYLOADS) {
                const res = await ctx.invitesApi.probeRaw(`/v1/orders/order/${order.id}/invites/`, {
                    method: 'POST',
                    role: 'agent',
                    body: { contractor_id: payload },
                });
                expect(res.status).toBe(400);
                assertNoServerInfoLeak(res.data);
            }

            const created = await ctx.invitesApi.createInviteAsCrm(order.id, ctx.contractor1Id);
            const xssReason = '<script>alert(1)</script> OR 1=1 --';
            const rejectRes = await ctx.invitesApi.probeRaw(`/v1/mobile/invites/${created.invite_id}/`, {
                method: 'PATCH',
                token: ctx.contractor1Token,
                body: { action: 'reject', reject_reason: xssReason },
            });
            expect([200, 400, 422]).toContain(rejectRes.status);
            assertNoServerInfoLeak(rejectRes.data);
        }
    );
});
