import { getEnv } from '@config/env.js';
import { expect, test } from '@shared/fixtures/apiTest.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    assertInviteSnapshotMatchesStatus,
    computeFutureKyivDate,
    fetchCrmAndMobileInviteSnapshot,
} from '@shared/helpers/dsCrmInvitesCases.js';

interface DsInviteApiContext {
    ordersApi: OrdersApi;
    invitesApi: InvitesApi;
    shiftsApi: ShiftsApi;
    contractorToken: string;
    contractorId: string;
    categoryId: string;
    categoryName: string;
}

async function initDsInviteContext(cleanup: CleanupRegistry): Promise<DsInviteApiContext> {
    const env = getEnv();
    const apiUrl = env.ADMIN_API_URL;
    const phone = env.DS_CONTRACTOR_1_PHONE || env.DS_CONTRACTOR_PHONE;
    const otp = env.DS_CONTRACTOR_1_OTP || env.DS_CONTRACTOR_OTP || '0000';
    if (!apiUrl || !phone) {
        throw new Error(`Missing ADMIN_API_URL or DS_CONTRACTOR_1_PHONE for TEST_ENV=${env.TEST_ENV}`);
    }

    const contractorsApi = new ContractorsApi(apiUrl);
    const ordersApi = new OrdersApi(apiUrl);
    const invitesApi = new InvitesApi(apiUrl);
    const shiftsApi = new ShiftsApi(apiUrl);

    const session = await contractorsApi.ensureContractorSession(phone, otp, cleanup);
    const categories = await contractorsApi.getLeafCategories();
    const firstCategory = categories[0];
    if (!firstCategory) {
        throw new Error('No leaf categories returned from GET /v1/categories/categories/');
    }

    return {
        ordersApi,
        invitesApi,
        shiftsApi,
        contractorToken: session.token,
        contractorId: session.contractorId,
        categoryId: firstCategory.id,
        categoryName: firstCategory.name,
    };
}

test.describe('DS CRM Invites API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23535', () => {
    test.describe.configure({ mode: 'serial' });

    test(
        '[API-INVITE-001] 1-shift CRM invite lifecycle (Accept): CRM & Mobile invited -> confirm -> confirmed + contractor_shift, decoy excluded',
        {
            tag: ['@ds_api', '@mutating', '@smoke', '@regression', '@positive', '@orders'],
        },
        async ({ cleanup, leaseSlot }) => {
            await leaseSlot('ds-contractor-1');
            const ctx = await initDsInviteContext(cleanup);

            const targetDate = computeFutureKyivDate(1);
            const decoyDate = computeFutureKyivDate(3);

            const [{ order, shiftId }, { order: decoyOrder }] = await Promise.all([
                ctx.ordersApi.createVacancyAsHr({
                    categoryId: ctx.categoryId,
                    categoryName: ctx.categoryName,
                    testId: 'API-INVITE-001',
                    explicitSchedule: { dateStr: targetDate.dateStr, startTime: '10:00', endTime: '14:00' },
                    extraPayloadFields: { is_open: false },
                }),
                ctx.ordersApi.createVacancyAsHr({
                    categoryId: ctx.categoryId,
                    categoryName: ctx.categoryName,
                    testId: 'API-INVITE-001-DECOY',
                    explicitSchedule: { dateStr: decoyDate.dateStr, startTime: '10:00', endTime: '14:00' },
                    extraPayloadFields: { is_open: false },
                }),
            ]);
            cleanup.register(`cleanup order ${order.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(order.id);
            });
            cleanup.register(`cleanup decoy order ${decoyOrder.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(decoyOrder.id);
            });

            await ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
            await ctx.ordersApi.changeOrderStatusAsCrm(decoyOrder.id, 'active', true);

            const created = await ctx.invitesApi.createInviteAsCrm(order.id, ctx.contractorId);
            expect(created.invite_id).toBeTruthy();

            const before = await fetchCrmAndMobileInviteSnapshot(
                ctx.invitesApi,
                order.id,
                created.invite_id,
                ctx.contractorToken
            );
            assertInviteSnapshotMatchesStatus(before, 'invited', { expectedShiftIds: [] });

            // Precision check: uninvited decoy order must never appear in mobile invite orders
            const inviteOrders = await ctx.invitesApi.listMobileInviteOrders(ctx.contractorToken);
            expect(inviteOrders.some((item) => item.order.id === decoyOrder.id)).toBe(false);

            const inviteShifts = await ctx.invitesApi.listMobileInviteShifts(ctx.contractorToken, created.invite_id);
            expect(inviteShifts).toHaveLength(1);
            expect(inviteShifts[0]?.id).toBe(shiftId);

            const confirmed = await ctx.invitesApi.confirmInviteAsContractor(ctx.contractorToken, created.invite_id, [
                shiftId,
            ]);
            expect(confirmed.status).toBe('confirmed');
            expect(confirmed.confirmed_shifts.map((s) => s.id)).toEqual([shiftId]);

            const after = await fetchCrmAndMobileInviteSnapshot(
                ctx.invitesApi,
                order.id,
                created.invite_id,
                ctx.contractorToken
            );
            assertInviteSnapshotMatchesStatus(after, 'confirmed', { expectedShiftIds: [shiftId] });

            const assignedShifts = await ctx.shiftsApi.listMyShiftsForOrder(ctx.contractorToken, order.id);
            expect(assignedShifts.length).toBeGreaterThanOrEqual(1);
        }
    );

    test(
        '[API-INVITE-002] Multi-shift CRM invite (4-shift same-day & 5-day multi-day): selective confirm persists exact confirmed_shifts in CRM & Mobile',
        {
            tag: ['@ds_api', '@mutating', '@regression', '@positive', '@orders'],
        },
        async ({ cleanup, leaseSlot }) => {
            await leaseSlot('ds-contractor-1');
            const ctx = await initDsInviteContext(cleanup);

            const day1 = computeFutureKyivDate(2);
            const multiStart = computeFutureKyivDate(4);
            const multiEnd = computeFutureKyivDate(8);

            const { order: sameDayOrder } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: 'API-INVITE-002-SAMEDAY',
                explicitSchedule: { dateStr: day1.dateStr, startTime: '08:00', endTime: '11:00' },
                extraShifts: [
                    { start: '11:30', end: '14:30', amount: 1 },
                    { start: '15:00', end: '18:00', amount: 1 },
                    { start: '18:30', end: '21:30', amount: 1 },
                ],
                extraPayloadFields: { is_open: false },
            });
            cleanup.register(`cleanup same-day order ${sameDayOrder.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(sameDayOrder.id);
            });
            await ctx.ordersApi.changeOrderStatusAsCrm(sameDayOrder.id, 'active', true);

            const { order: multiDayOrder } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: 'API-INVITE-002-MULTIDAY',
                extraPayloadFields: {
                    is_open: false,
                    order_time: [
                        {
                            shift_period: [multiStart.dateStr, multiEnd.dateStr],
                            shifts: [{ start: '09:00', end: '13:00', amount: 1 }],
                            hourly_rate: '200',
                        },
                    ],
                },
            });
            cleanup.register(`cleanup multi-day order ${multiDayOrder.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(multiDayOrder.id);
            });
            await ctx.ordersApi.changeOrderStatusAsCrm(multiDayOrder.id, 'active', true);

            const sameDayInvite = await ctx.invitesApi.createInviteAsCrm(sameDayOrder.id, ctx.contractorId);
            const sameDayShifts = await ctx.invitesApi.listMobileInviteShifts(
                ctx.contractorToken,
                sameDayInvite.invite_id
            );
            expect(sameDayShifts).toHaveLength(4);

            const pickedSameDayId = sameDayShifts[1]!.id;
            await ctx.invitesApi.confirmInviteAsContractor(ctx.contractorToken, sameDayInvite.invite_id, [
                pickedSameDayId,
            ]);
            const sameDaySnap = await fetchCrmAndMobileInviteSnapshot(
                ctx.invitesApi,
                sameDayOrder.id,
                sameDayInvite.invite_id,
                ctx.contractorToken
            );
            assertInviteSnapshotMatchesStatus(sameDaySnap, 'confirmed', { expectedShiftIds: [pickedSameDayId] });

            const multiDayInvite = await ctx.invitesApi.createInviteAsCrm(multiDayOrder.id, ctx.contractorId);
            const multiDayShifts = await ctx.invitesApi.listMobileInviteShifts(
                ctx.contractorToken,
                multiDayInvite.invite_id
            );
            expect(multiDayShifts).toHaveLength(5);

            const pickedMultiIds = [multiDayShifts[0]!.id, multiDayShifts[2]!.id];
            await ctx.invitesApi.confirmInviteAsContractor(
                ctx.contractorToken,
                multiDayInvite.invite_id,
                pickedMultiIds
            );
            const multiDaySnap = await fetchCrmAndMobileInviteSnapshot(
                ctx.invitesApi,
                multiDayOrder.id,
                multiDayInvite.invite_id,
                ctx.contractorToken
            );
            assertInviteSnapshotMatchesStatus(multiDaySnap, 'confirmed', { expectedShiftIds: pickedMultiIds });

            const multiAssigned = await ctx.shiftsApi.listMyShiftsForOrder(ctx.contractorToken, multiDayOrder.id);
            expect(multiAssigned.length).toBeGreaterThanOrEqual(2);
        }
    );

    test(
        '[API-INVITE-003] 1-shift & multi-day CRM invite lifecycle (Decline): reject_reason persisted in CRM & Mobile, zero contractor_shifts created',
        {
            tag: ['@ds_api', '@mutating', '@regression', '@positive', '@orders'],
        },
        async ({ cleanup, leaseSlot }) => {
            await leaseSlot('ds-contractor-1');
            const ctx = await initDsInviteContext(cleanup);

            const singleDate = computeFutureKyivDate(2);
            const multiStart = computeFutureKyivDate(4);
            const multiEnd = computeFutureKyivDate(6);

            const { order: singleOrder } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: 'API-INVITE-003-SINGLE',
                explicitSchedule: { dateStr: singleDate.dateStr, startTime: '10:00', endTime: '14:00' },
                extraPayloadFields: { is_open: false },
            });
            cleanup.register(`cleanup single order ${singleOrder.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(singleOrder.id);
            });
            await ctx.ordersApi.changeOrderStatusAsCrm(singleOrder.id, 'active', true);

            const { order: multiOrder } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: 'API-INVITE-003-MULTI',
                extraPayloadFields: {
                    is_open: false,
                    order_time: [
                        {
                            shift_period: [multiStart.dateStr, multiEnd.dateStr],
                            shifts: [{ start: '10:00', end: '14:00', amount: 1 }],
                            hourly_rate: '200',
                        },
                    ],
                },
            });
            cleanup.register(`cleanup multi order ${multiOrder.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(multiOrder.id);
            });
            await ctx.ordersApi.changeOrderStatusAsCrm(multiOrder.id, 'active', true);

            const singleInvite = await ctx.invitesApi.createInviteAsCrm(singleOrder.id, ctx.contractorId);
            const customReason = 'AQATEST DS 1-shift decline reason';
            await ctx.invitesApi.rejectInviteAsContractor(ctx.contractorToken, singleInvite.invite_id, customReason);

            const singleSnap = await fetchCrmAndMobileInviteSnapshot(
                ctx.invitesApi,
                singleOrder.id,
                singleInvite.invite_id,
                ctx.contractorToken
            );
            assertInviteSnapshotMatchesStatus(singleSnap, 'rejected', {
                expectedShiftIds: [],
                expectedRejectReason: customReason,
            });
            expect(await ctx.shiftsApi.listMyShiftsForOrder(ctx.contractorToken, singleOrder.id)).toEqual([]);

            const multiInvite = await ctx.invitesApi.createInviteAsCrm(multiOrder.id, ctx.contractorId);
            await ctx.invitesApi.rejectInviteAsContractor(ctx.contractorToken, multiInvite.invite_id);

            const multiSnap = await fetchCrmAndMobileInviteSnapshot(
                ctx.invitesApi,
                multiOrder.id,
                multiInvite.invite_id,
                ctx.contractorToken
            );
            assertInviteSnapshotMatchesStatus(multiSnap, 'rejected', { expectedShiftIds: [] });
            expect(await ctx.shiftsApi.listMyShiftsForOrder(ctx.contractorToken, multiOrder.id)).toEqual([]);
        }
    );

    test(
        '[API-INVITE-004] Calendar window filtering on GET /v1/mobile/invites/{id}/shifts/?date_start&date_end returns exact matching dates',
        {
            tag: ['@ds_api', '@mutating', '@regression', '@positive', '@orders'],
        },
        async ({ cleanup, leaseSlot }) => {
            await leaseSlot('ds-contractor-1');
            const ctx = await initDsInviteContext(cleanup);

            const startDate = computeFutureKyivDate(3);
            const midDate = computeFutureKyivDate(5);
            const endDate = computeFutureKyivDate(7);
            const farFutureStart = computeFutureKyivDate(60);
            const farFutureEnd = computeFutureKyivDate(65);

            const { order } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: 'API-INVITE-004',
                extraPayloadFields: {
                    is_open: false,
                    order_time: [
                        {
                            shift_period: [startDate.dateStr, endDate.dateStr],
                            shifts: [{ start: '10:00', end: '14:00', amount: 1 }],
                            hourly_rate: '200',
                        },
                    ],
                },
            });
            cleanup.register(`cleanup order ${order.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(order.id);
            });
            await ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

            const invite = await ctx.invitesApi.createInviteAsCrm(order.id, ctx.contractorId);
            const allShifts = await ctx.invitesApi.listMobileInviteShifts(ctx.contractorToken, invite.invite_id);
            expect(allShifts).toHaveLength(5);

            const narrowShifts = await ctx.invitesApi.listMobileInviteShifts(ctx.contractorToken, invite.invite_id, {
                dateStart: startDate.dateStr,
                dateEnd: midDate.dateStr,
            });
            expect(narrowShifts.length).toBeGreaterThanOrEqual(1);
            expect(narrowShifts.length).toBeLessThanOrEqual(3);
            for (const s of narrowShifts) {
                const dayPrefix = s.date_start.slice(0, 10);
                expect(dayPrefix >= startDate.dateStr && dayPrefix <= midDate.dateStr).toBe(true);
            }

            const emptyShifts = await ctx.invitesApi.listMobileInviteShifts(ctx.contractorToken, invite.invite_id, {
                dateStart: farFutureStart.dateStr,
                dateEnd: farFutureEnd.dateStr,
            });
            expect(emptyShifts).toEqual([]);
        }
    );

    test(
        '[API-INVITE-005] Multiple concurrent invites: resolving 1st invite leaves 2nd invite active and visible in mobile invite orders',
        {
            tag: ['@ds_api', '@mutating', '@regression', '@positive', '@orders'],
        },
        async ({ cleanup, leaseSlot }) => {
            await leaseSlot('ds-contractor-1');
            const ctx = await initDsInviteContext(cleanup);

            const d1 = computeFutureKyivDate(2);
            const d2 = computeFutureKyivDate(3);

            const [{ order: orderA, shiftId: shiftA }, { order: orderB }] = await Promise.all([
                ctx.ordersApi.createVacancyAsHr({
                    categoryId: ctx.categoryId,
                    categoryName: ctx.categoryName,
                    testId: 'API-INVITE-005-A',
                    explicitSchedule: { dateStr: d1.dateStr, startTime: '10:00', endTime: '14:00' },
                    extraPayloadFields: { is_open: false },
                }),
                ctx.ordersApi.createVacancyAsHr({
                    categoryId: ctx.categoryId,
                    categoryName: ctx.categoryName,
                    testId: 'API-INVITE-005-B',
                    explicitSchedule: { dateStr: d2.dateStr, startTime: '10:00', endTime: '14:00' },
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

            const inviteA = await ctx.invitesApi.createInviteAsCrm(orderA.id, ctx.contractorId);
            const inviteB = await ctx.invitesApi.createInviteAsCrm(orderB.id, ctx.contractorId);

            const ordersBefore = await ctx.invitesApi.listMobileInviteOrders(ctx.contractorToken);
            expect(ordersBefore.some((o) => o.invite_id === inviteA.invite_id)).toBe(true);
            expect(ordersBefore.some((o) => o.invite_id === inviteB.invite_id)).toBe(true);

            // Resolve invite A -> invite B must stay pending & visible
            await ctx.invitesApi.confirmInviteAsContractor(ctx.contractorToken, inviteA.invite_id, [shiftA]);

            const snapA = await fetchCrmAndMobileInviteSnapshot(
                ctx.invitesApi,
                orderA.id,
                inviteA.invite_id,
                ctx.contractorToken
            );
            assertInviteSnapshotMatchesStatus(snapA, 'confirmed', { expectedShiftIds: [shiftA] });

            const snapB = await fetchCrmAndMobileInviteSnapshot(
                ctx.invitesApi,
                orderB.id,
                inviteB.invite_id,
                ctx.contractorToken
            );
            assertInviteSnapshotMatchesStatus(snapB, 'invited', { expectedShiftIds: [] });
        }
    );
});
