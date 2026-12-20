import fs from 'node:fs';
import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    resolveTaskVideoPath,
    startIosScreenRecording,
    stopIosScreenRecording,
} from '@shared/helpers/iosScreenRecorder.js';
import { pollUntil } from '@shared/helpers/polling.js';
import {
    computeFutureKyivDate,
    session,
    homeScreen,
    openInvitedAndExpectBadges,
    myShiftsScreen,
    assertAllBadgesCleared,
    suiteState,
} from '@tests/mobile/ds/specs/crm-invites/support/crm-invites.positive.support.js';

describe('DS CRM Invites ("Запрошені") Visibility, Accept & Decline — https://redmine.eco-n-tech.co.uk/issues/23535', () => {
    let ordersApi!: OrdersApi;
    let invitesApi!: InvitesApi;

    before(async () => {
        const env = requireMobileEnv();
        if (!env.ADMIN_API_URL) {
            throw new Error('Missing ADMIN_API_URL');
        }
        ordersApi = new OrdersApi(env.ADMIN_API_URL);
        invitesApi = new InvitesApi(env.ADMIN_API_URL);

        const suiteVideoPath = resolveTaskVideoPath('23535', 'ds-crm-invites');
        process.env.SAVE_SUITE_VIDEO_PATH = suiteVideoPath;
        await startIosScreenRecording(suiteVideoPath);
    });

    // Independent tests: every test gets a freshly UI-registered contractor
    // (onboarding is passed only if shown), and the contractor is deleted afterwards.
    beforeEach(async () => {
        suiteState.cleanup = new CleanupRegistry();
        const ctx = await session.start();
        expect(await homeScreen.isAuthenticated()).toBe(true);
        suiteState.bundleId = ctx.bundleId;
        suiteState.contractorId = ctx.contractorId;
        suiteState.contractorToken = ctx.token;
        suiteState.categoryId = ctx.categories[0].id;
        suiteState.categoryName = ctx.categories[0].name;
        const second = ctx.categories[1] ?? ctx.categories[0];
        suiteState.secondCategoryId = second.id;
        suiteState.secondCategoryName = second.name;
    });

    afterEach(async () => {
        await suiteState.cleanup.runAll();
        await session.stop();
    });

    after(async () => {
        try {
            const savedMp4 = await stopIosScreenRecording();
            if (savedMp4 && fs.existsSync(savedMp4)) {
                await allure.addAttachment('DS CRM Invites Suite Video (MP4)', fs.readFileSync(savedMp4), 'video/mp4');
            }
        } finally {
            delete process.env.SAVE_SUITE_VIDEO_PATH;
        }
    });

    it('[DS-INVUI-001] 1-shift CRM invite (n+1): pulsing badges, "Запрошені" tab, direct accept, badges cleared @ds @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('critical');

        const targetDate = computeFutureKyivDate(1);
        const { order, shiftId } = await ordersApi.createVacancyAsHr({
            categoryId: suiteState.categoryId,
            categoryName: suiteState.categoryName,
            testId: 'DS-INVUI-001',
            explicitSchedule: { dateStr: targetDate.dateStr, startTime: '10:00', endTime: '14:00' },
            extraPayloadFields: { is_open: false },
        });
        suiteState.cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const created = await invitesApi.createInviteAsCrm(order.id, suiteState.contractorId);

        await openInvitedAndExpectBadges();
        await myShiftsScreen.assertOfferCardVisible(suiteState.categoryName);
        await myShiftsScreen.tapAcceptOnInviteCard(suiteState.categoryName);

        expect(await myShiftsScreen.isMultiShiftPickerVisible(2500)).toBe(false);
        await myShiftsScreen.dismissPostConfirmIfPresent();

        const confirmedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(suiteState.contractorToken, created.invite_id);
                return detail.status === 'confirmed' ? detail : null;
            },
            { timeoutMs: 20_000, intervalMs: 1000, description: `DS 1-shift invite ${created.invite_id} confirmed` }
        );
        expect(confirmedDetail.confirmed_shifts.map((s) => s.id)).toContain(shiftId);
        await assertAllBadgesCleared();
    });

    it('[DS-INVUI-002] 4-shift same-day CRM invite (n+1): pulsing badges, "Запрошені" tab, accept opens shift list, badges cleared @ds @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('critical');

        const targetDate = computeFutureKyivDate(1);
        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: suiteState.secondCategoryId,
            categoryName: suiteState.secondCategoryName,
            testId: 'DS-INVUI-002',
            explicitSchedule: { dateStr: targetDate.dateStr, startTime: '08:00', endTime: '11:00' },
            extraShifts: [
                { start: '11:30', end: '14:30', amount: 1 },
                { start: '15:00', end: '18:00', amount: 1 },
                { start: '18:30', end: '21:30', amount: 1 },
            ],
            extraPayloadFields: { is_open: false },
        });
        suiteState.cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const orderShiftIds = (order.shifts ?? []).map((s) => s.id);
        expect(orderShiftIds).toHaveLength(4);

        const created = await invitesApi.createInviteAsCrm(order.id, suiteState.contractorId);

        await openInvitedAndExpectBadges();
        await myShiftsScreen.assertOfferCardVisible(suiteState.secondCategoryName);
        await myShiftsScreen.tapAcceptOnInviteCard(suiteState.secondCategoryName);

        expect(await myShiftsScreen.isMultiShiftPickerVisible(10_000)).toBe(true);
        await myShiftsScreen.selectShiftAndConfirmInDetails(0);

        const confirmedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(suiteState.contractorToken, created.invite_id);
                return detail.status === 'confirmed' ? detail : null;
            },
            { timeoutMs: 20_000, intervalMs: 1000, description: `DS 4-shift invite ${created.invite_id} confirmed` }
        );
        expect(confirmedDetail.confirmed_shifts.length).toBeGreaterThanOrEqual(1);
        await assertAllBadgesCleared();
    });

    it('[DS-INVUI-003] 1-day CRM invite (n+1): Decline flow ("Відмовитися" -> reason -> "Надіслати"), backend rejected, badges cleared @ds @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('critical');

        const targetDate = computeFutureKyivDate(1);
        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: suiteState.categoryId,
            categoryName: suiteState.categoryName,
            testId: 'DS-INVUI-003',
            explicitSchedule: { dateStr: targetDate.dateStr, startTime: '12:00', endTime: '16:00' },
            extraPayloadFields: { is_open: false },
        });
        suiteState.cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const created = await invitesApi.createInviteAsCrm(order.id, suiteState.contractorId);

        await openInvitedAndExpectBadges();
        await myShiftsScreen.assertOfferCardVisible(suiteState.categoryName);

        const reason = 'AQATEST DS 1-day decline';
        await myShiftsScreen.tapDeclineOnInviteCard(suiteState.categoryName);
        await myShiftsScreen.completeDeclineFlow(reason);

        const rejectedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(suiteState.contractorToken, created.invite_id);
                return detail.status === 'rejected' ? detail : null;
            },
            { timeoutMs: 20_000, intervalMs: 1000, description: `DS 1-day invite ${created.invite_id} rejected` }
        );
        expect(rejectedDetail.status).toBe('rejected');
        expect(rejectedDetail.confirmed_shifts).toEqual([]);
        await assertAllBadgesCleared();
    });

    it('[DS-INVUI-004] Multi-day CRM invite (5 days, n+1..n+5): Accept opens shift picker, select day & shift -> confirm, badges cleared @ds @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('critical');

        const startDate = computeFutureKyivDate(1);
        const endDate = computeFutureKyivDate(5);
        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: suiteState.secondCategoryId,
            categoryName: suiteState.secondCategoryName,
            testId: 'DS-INVUI-004',
            extraPayloadFields: {
                is_open: false,
                order_time: [
                    {
                        shift_period: [startDate.dateStr, endDate.dateStr],
                        shifts: [{ start: '09:00', end: '13:00', amount: 1 }],
                    },
                ],
            },
        });
        suiteState.cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const orderShiftIds = (order.shifts ?? []).map((s) => s.id);
        expect(orderShiftIds.length).toBeGreaterThanOrEqual(2);

        const created = await invitesApi.createInviteAsCrm(order.id, suiteState.contractorId);

        await openInvitedAndExpectBadges();
        await myShiftsScreen.assertOfferCardVisible(suiteState.secondCategoryName);
        await myShiftsScreen.tapAcceptOnInviteCard(suiteState.secondCategoryName);

        expect(await myShiftsScreen.isMultiShiftPickerVisible(10_000)).toBe(true);
        await myShiftsScreen.selectDayAndShiftAndConfirmInDetails(startDate.dayOfMonth, 0);

        const confirmedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(suiteState.contractorToken, created.invite_id);
                return detail.status === 'confirmed' ? detail : null;
            },
            { timeoutMs: 20_000, intervalMs: 1000, description: `DS multi-day invite ${created.invite_id} confirmed` }
        );
        expect(confirmedDetail.status).toBe('confirmed');
        expect(confirmedDetail.confirmed_shifts.length).toBeGreaterThanOrEqual(1);
        expect(orderShiftIds).toContain(confirmedDetail.confirmed_shifts[0]?.id);
        await assertAllBadgesCleared();
    });

    it('[DS-INVUI-005] Multi-day CRM invite (5 days, n+1..n+5): Decline flow ("Відмовитися" -> reason -> "Надіслати"), backend rejected, badges cleared @ds @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('critical');

        const startDate = computeFutureKyivDate(1);
        const endDate = computeFutureKyivDate(5);
        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: suiteState.categoryId,
            categoryName: suiteState.categoryName,
            testId: 'DS-INVUI-005',
            extraPayloadFields: {
                is_open: false,
                order_time: [
                    {
                        shift_period: [startDate.dateStr, endDate.dateStr],
                        shifts: [{ start: '11:00', end: '15:00', amount: 1 }],
                    },
                ],
            },
        });
        suiteState.cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const created = await invitesApi.createInviteAsCrm(order.id, suiteState.contractorId);

        await openInvitedAndExpectBadges();
        await myShiftsScreen.assertOfferCardVisible(suiteState.categoryName);

        const reason = 'AQATEST DS multi-day decline';
        await myShiftsScreen.tapDeclineOnInviteCard(suiteState.categoryName);
        await myShiftsScreen.completeDeclineFlow(reason);

        const rejectedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(suiteState.contractorToken, created.invite_id);
                return detail.status === 'rejected' ? detail : null;
            },
            { timeoutMs: 20_000, intervalMs: 1000, description: `DS multi-day invite ${created.invite_id} rejected` }
        );
        expect(rejectedDetail.status).toBe('rejected');
        expect(rejectedDetail.confirmed_shifts).toEqual([]);
        await assertAllBadgesCleared();
    });

    it('[DS-INVUI-006] Pulsing orange badges lifecycle: appear on new invite and disappear when skipped/dismissed @ds @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('normal');

        const targetDate = computeFutureKyivDate(1);
        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: suiteState.categoryId,
            categoryName: suiteState.categoryName,
            testId: 'DS-INVUI-006',
            explicitSchedule: { dateStr: targetDate.dateStr, startTime: '14:00', endTime: '18:00' },
            extraPayloadFields: { is_open: false },
        });
        suiteState.cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const created = await invitesApi.createInviteAsCrm(order.id, suiteState.contractorId);

        await openInvitedAndExpectBadges();
        await myShiftsScreen.assertOfferCardVisible(suiteState.categoryName);

        await myShiftsScreen.tapDeclineOnInviteCard(suiteState.categoryName);
        await myShiftsScreen.completeDeclineFlow();

        const rejectedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(suiteState.contractorToken, created.invite_id);
                return detail.status === 'rejected' ? detail : null;
            },
            {
                timeoutMs: 20_000,
                intervalMs: 1000,
                description: `DS badge lifecycle invite ${created.invite_id} rejected`,
            }
        );
        expect(rejectedDetail.status).toBe('rejected');
        await assertAllBadgesCleared();
    });
});
