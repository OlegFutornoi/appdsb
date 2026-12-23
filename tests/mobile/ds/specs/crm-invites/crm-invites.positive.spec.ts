import fs from 'node:fs';
import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { MyShiftsScreen } from '@ds/screens/MyShiftsScreen.js';
import { VacancyDetailsScreen } from '@ds/screens/VacancyDetailsScreen.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import { ensureGuestBaseline } from '@shared/helpers/dsAppBaseline.js';
import {
    assertInviteSnapshotMatchesStatus,
    cleanupStaleTestCompanyOrders,
    computeFutureKyivDate,
    computeSafeTodayShiftWindow,
    fetchCrmAndMobileInviteSnapshot,
    seedRegularScheduledOrder,
} from '@shared/helpers/dsCrmInvitesCases.js';
import {
    resolveTaskVideoPath,
    startIosScreenRecording,
    stopIosScreenRecording,
} from '@shared/helpers/iosScreenRecorder.js';
import { pollUntil } from '@shared/helpers/polling.js';
import {
    assertAllBadgesCleared,
    loginSeededContractorAndOpenPlanned,
} from '@tests/mobile/ds/specs/crm-invites/support/crm-invites.helpers.js';

describe('DS CRM Invites ("Заплановані" Calendar Slots & "Пропозиції вам") (Positive) — https://redmine.eco-n-tech.co.uk/issues/23535', () => {
    let homeScreen: HomeScreen;
    let loginModal: LoginModalScreen;
    let myShiftsScreen: MyShiftsScreen;
    let vacancyDetails: VacancyDetailsScreen;

    let bundleId: string;
    let contractorPhone: string;
    let contractorOtp: string;
    let authApi: ToworkAuthApi;
    let contractorsApi: ContractorsApi;
    let ordersApi: OrdersApi;
    let invitesApi: InvitesApi;
    let shiftsApi: ShiftsApi;

    let contractorId: string;
    let contractorToken: string;
    let inviteCategoryId: string;
    let inviteCategoryName: string;
    let secondInviteCategoryId: string;
    let secondInviteCategoryName: string;
    let regularCategoryId: string;
    let regularCategoryName: string;
    let cleanup: CleanupRegistry;

    before(async () => {
        homeScreen = new HomeScreen();
        loginModal = new LoginModalScreen();
        myShiftsScreen = new MyShiftsScreen();
        vacancyDetails = new VacancyDetailsScreen();
        cleanup = new CleanupRegistry();
        const env = requireMobileEnv();
        if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL || !env.DS_CONTRACTOR_2_PHONE || !env.DS_CONTRACTOR_2_OTP) {
            throw new Error('Missing DS_BUNDLE_ID, ADMIN_API_URL, DS_CONTRACTOR_2_PHONE, or DS_CONTRACTOR_2_OTP');
        }
        bundleId = env.DS_BUNDLE_ID;
        contractorPhone = env.DS_CONTRACTOR_2_PHONE;
        contractorOtp = env.DS_CONTRACTOR_2_OTP;

        authApi = new ToworkAuthApi(env.ADMIN_API_URL);
        contractorsApi = new ContractorsApi(env.ADMIN_API_URL);
        ordersApi = new OrdersApi(env.ADMIN_API_URL);
        invitesApi = new InvitesApi(env.ADMIN_API_URL);
        shiftsApi = new ShiftsApi(env.ADMIN_API_URL);

        await cleanupStaleTestCompanyOrders(ordersApi);

        const suiteVideoPath = resolveTaskVideoPath('23535', 'ds-crm-invites-positive');
        process.env.SAVE_SUITE_VIDEO_PATH = suiteVideoPath;
        await startIosScreenRecording(suiteVideoPath);
    });

    // Clean slate -> create fresh contractor via API so each test seeds regular orders + invites BEFORE UI login.
    beforeEach(async () => {
        cleanup = new CleanupRegistry();
        await ensureGuestBaseline(bundleId);
        await contractorsApi.deleteByPhoneIfExists(contractorPhone);

        const leafCategories = await contractorsApi.getRandomLeafCategories(3);
        const cat1 = leafCategories[0]!;
        const cat2 = leafCategories[1] ?? cat1;
        const cat3 = leafCategories[2] ?? cat2;
        inviteCategoryId = cat1.id;
        inviteCategoryName = cat1.name;
        secondInviteCategoryId = cat2.id;
        secondInviteCategoryName = cat2.name;
        regularCategoryId = cat3.id;
        regularCategoryName = cat3.name;

        const generated = generateContractorData({ cityDesired: 'Київ' });
        const [firstName, ...rest] = generated.fullName.split(' ');
        const { contractor } = await contractorsApi.createViaCrm({
            phone: contractorPhone,
            first_name: firstName || 'AQA',
            last_name: rest.join(' ') || 'Invite',
            city_desired: 'Київ',
            categories: Array.from(new Set([inviteCategoryId, secondInviteCategoryId, regularCategoryId])),
        });
        contractorId = contractor.id;
        const auth = await authApi.loginContractorWithOtp(contractorPhone, contractorOtp);
        contractorToken = auth.token;
    });

    afterEach(async () => {
        try {
            await cleanup.runAll();
        } finally {
            await ensureGuestBaseline(bundleId).catch(() => undefined);
            await contractorsApi.deleteByPhoneIfExists(contractorPhone).catch(() => undefined);
        }
    });

    after(async () => {
        try {
            const savedMp4 = await stopIosScreenRecording();
            if (savedMp4 && fs.existsSync(savedMp4)) {
                await allure.addAttachment(
                    'DS CRM Invites Positive Video (MP4)',
                    fs.readFileSync(savedMp4),
                    'video/mp4'
                );
            }
        } finally {
            delete process.env.SAVE_SUITE_VIDEO_PATH;
        }
    });

    it('[DS-INVUI-001] 1-shift CRM invite on current date alongside regular orders: calendar slot direct accept, CRM confirmed, badges cleared @ds @mutating @regression @positive @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('critical');

        const todayWin = computeSafeTodayShiftWindow();
        const nextDay = computeFutureKyivDate(todayWin.isToday ? 1 : 2);

        // Seed mixed regular orders (D8: today + next day) BEFORE UI login
        await seedRegularScheduledOrder({
            ordersApi,
            shiftsApi,
            cleanup,
            contractorId,
            contractorToken,
            categoryId: regularCategoryId,
            categoryName: regularCategoryName,
            testId: 'DS-INVUI-001-REG-TODAY',
            dateStr: todayWin.date.dateStr,
            startTime: todayWin.regularStart,
            endTime: todayWin.regularEnd,
        });
        await seedRegularScheduledOrder({
            ordersApi,
            shiftsApi,
            cleanup,
            contractorId,
            contractorToken,
            categoryId: secondInviteCategoryId,
            categoryName: secondInviteCategoryName,
            testId: 'DS-INVUI-001-REG-NEXT',
            dateStr: nextDay.dateStr,
            startTime: '10:00',
            endTime: '14:00',
        });

        // Seed 1-shift personal invite on current date (D3)
        const { order, shiftId } = await ordersApi.createVacancyAsHr({
            categoryId: inviteCategoryId,
            categoryName: inviteCategoryName,
            testId: 'DS-INVUI-001',
            explicitSchedule: {
                dateStr: todayWin.date.dateStr,
                startTime: todayWin.inviteStart,
                endTime: todayWin.inviteEnd,
            },
            extraPayloadFields: { is_open: false },
        });
        cleanup.register(`cleanup invite order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const created = await invitesApi.createInviteAsCrm(order.id, contractorId);

        await loginSeededContractorAndOpenPlanned(
            homeScreen,
            loginModal,
            myShiftsScreen,
            contractorPhone,
            contractorOtp,
            bundleId
        );

        // Both regular order and "Обране для тебе" invite slot must be visible in "Заплановані"
        expect(await myShiftsScreen.hasShiftCardDisplayed(regularCategoryName)).toBe(true);
        await myShiftsScreen.tapAcceptOnCalendarSlot(inviteCategoryName);

        expect(await myShiftsScreen.isMultiShiftPickerVisible(2500)).toBe(false);
        await myShiftsScreen.dismissPostConfirmIfPresent();

        const snapshot = await pollUntil(
            async () => {
                const snap = await fetchCrmAndMobileInviteSnapshot(
                    invitesApi,
                    order.id,
                    created.invite_id,
                    contractorToken
                );
                return snap.crmInvite.status === 'confirmed' ? snap : null;
            },
            {
                timeoutMs: 20_000,
                intervalMs: 1000,
                description: `DS 1-shift invite ${created.invite_id} confirmed in CRM`,
            }
        );
        assertInviteSnapshotMatchesStatus(snapshot, 'confirmed', { expectedShiftIds: [shiftId] });
        expect((await shiftsApi.listMyShiftsForOrder(contractorToken, order.id)).length).toBeGreaterThanOrEqual(1);

        await myShiftsScreen.assertCalendarInviteSlotAbsent(inviteCategoryName);
        await assertAllBadgesCleared(myShiftsScreen);
    });

    it('[DS-INVUI-002] 4-shift same-day CRM invite alongside regular orders: absent from calendar, available in "Пропозиції вам", confirms via Vacancy Details, badges cleared (#126201, #126474) @ds @mutating @regression @positive @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('critical');

        const todayWin = computeSafeTodayShiftWindow();
        const inviteDate = computeFutureKyivDate(1);
        const nextDay = computeFutureKyivDate(2);

        await seedRegularScheduledOrder({
            ordersApi,
            shiftsApi,
            cleanup,
            contractorId,
            contractorToken,
            categoryId: regularCategoryId,
            categoryName: regularCategoryName,
            testId: 'DS-INVUI-002-REG-TODAY',
            dateStr: todayWin.date.dateStr,
            startTime: todayWin.regularStart,
            endTime: todayWin.regularEnd,
        });
        await seedRegularScheduledOrder({
            ordersApi,
            shiftsApi,
            cleanup,
            contractorId,
            contractorToken,
            categoryId: regularCategoryId,
            categoryName: regularCategoryName,
            testId: 'DS-INVUI-002-REG-NEXT',
            dateStr: nextDay.dateStr,
            startTime: '15:00',
            endTime: '18:00',
        });

        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: secondInviteCategoryId,
            categoryName: secondInviteCategoryName,
            testId: 'DS-INVUI-002',
            explicitSchedule: { dateStr: inviteDate.dateStr, startTime: '08:00', endTime: '11:00' },
            extraShifts: [
                { start: '11:30', end: '14:30', amount: 1 },
                { start: '15:00', end: '18:00', amount: 1 },
                { start: '18:30', end: '21:30', amount: 1 },
            ],
            extraPayloadFields: { is_open: false },
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const orderShiftIds = (order.shifts ?? []).map((s) => s.id);
        expect(orderShiftIds).toHaveLength(4);

        const created = await invitesApi.createInviteAsCrm(order.id, contractorId);

        await loginSeededContractorAndOpenPlanned(
            homeScreen,
            loginModal,
            myShiftsScreen,
            contractorPhone,
            contractorOtp,
            bundleId
        );
        // Regular order must be visible in "Заплановані", while multi-shift invite slot MUST be absent (#126201, #126474)
        expect(await myShiftsScreen.hasShiftCardDisplayed(regularCategoryName)).toBe(true);
        await myShiftsScreen.assertCalendarInviteSlotAbsent(secondInviteCategoryName);

        await myShiftsScreen.selectInvitedTab();
        await myShiftsScreen.openOfferCardDetailsFromOffersTab(secondInviteCategoryName);

        await vacancyDetails.waitForLoaded();
        await vacancyDetails.selectFirstDayAndShiftAndApply();

        const snapshot = await pollUntil(
            async () => {
                const snap = await fetchCrmAndMobileInviteSnapshot(
                    invitesApi,
                    order.id,
                    created.invite_id,
                    contractorToken
                );
                return snap.crmInvite.status === 'confirmed' ? snap : null;
            },
            { timeoutMs: 20_000, intervalMs: 1000, description: `DS 4-shift invite ${created.invite_id} confirmed` }
        );
        expect(snapshot.crmInvite.confirmed_shifts.length).toBeGreaterThanOrEqual(1);
        expect(orderShiftIds).toContain(snapshot.crmInvite.confirmed_shifts[0]?.id);
        await assertAllBadgesCleared(myShiftsScreen);
    });

    it('[DS-INVUI-003] 1-shift CRM invite on current date: decline with custom reason from calendar slot, CRM rejected, 0 shifts, badges cleared @ds @mutating @regression @positive @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('critical');

        const todayWin = computeSafeTodayShiftWindow();
        const nextDay = computeFutureKyivDate(todayWin.isToday ? 1 : 2);

        await seedRegularScheduledOrder({
            ordersApi,
            shiftsApi,
            cleanup,
            contractorId,
            contractorToken,
            categoryId: regularCategoryId,
            categoryName: regularCategoryName,
            testId: 'DS-INVUI-003-REG-NEXT',
            dateStr: nextDay.dateStr,
            startTime: '10:00',
            endTime: '14:00',
        });

        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: inviteCategoryId,
            categoryName: inviteCategoryName,
            testId: 'DS-INVUI-003',
            explicitSchedule: {
                dateStr: todayWin.date.dateStr,
                startTime: todayWin.inviteStart,
                endTime: todayWin.inviteEnd,
            },
            extraPayloadFields: { is_open: false },
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const created = await invitesApi.createInviteAsCrm(order.id, contractorId);

        await loginSeededContractorAndOpenPlanned(
            homeScreen,
            loginModal,
            myShiftsScreen,
            contractorPhone,
            contractorOtp,
            bundleId
        );

        const reason = 'AQATEST DS 1-shift calendar decline';
        await myShiftsScreen.tapDeclineOnCalendarSlot(inviteCategoryName);
        await myShiftsScreen.completeDeclineFlow(reason);

        const snapshot = await pollUntil(
            async () => {
                const snap = await fetchCrmAndMobileInviteSnapshot(
                    invitesApi,
                    order.id,
                    created.invite_id,
                    contractorToken
                );
                return snap.crmInvite.status === 'rejected' ? snap : null;
            },
            { timeoutMs: 20_000, intervalMs: 1000, description: `DS 1-shift invite ${created.invite_id} rejected` }
        );
        assertInviteSnapshotMatchesStatus(snapshot, 'rejected', {
            expectedShiftIds: [],
            expectedRejectReason: reason,
        });
        expect(await shiftsApi.listMyShiftsForOrder(contractorToken, order.id)).toEqual([]);

        await myShiftsScreen.assertCalendarInviteSlotAbsent(inviteCategoryName);
        await assertAllBadgesCleared(myShiftsScreen);
    });

    it('[DS-INVUI-004] Multi-day CRM invite (5 days) alongside regular orders: absent from calendar, confirms via "Пропозиції вам" -> Vacancy Details, badges cleared (#126201, #126474) @ds @mutating @regression @positive @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('critical');

        const todayWin = computeSafeTodayShiftWindow();
        const startDate = computeFutureKyivDate(1);
        const endDate = computeFutureKyivDate(5);
        const afterDate = computeFutureKyivDate(6);

        await seedRegularScheduledOrder({
            ordersApi,
            shiftsApi,
            cleanup,
            contractorId,
            contractorToken,
            categoryId: regularCategoryId,
            categoryName: regularCategoryName,
            testId: 'DS-INVUI-004-REG-TODAY',
            dateStr: todayWin.date.dateStr,
            startTime: todayWin.regularStart,
            endTime: todayWin.regularEnd,
        });
        await seedRegularScheduledOrder({
            ordersApi,
            shiftsApi,
            cleanup,
            contractorId,
            contractorToken,
            categoryId: regularCategoryId,
            categoryName: regularCategoryName,
            testId: 'DS-INVUI-004-REG-AFTER',
            dateStr: afterDate.dateStr,
            startTime: '14:00',
            endTime: '18:00',
        });

        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: secondInviteCategoryId,
            categoryName: secondInviteCategoryName,
            testId: 'DS-INVUI-004',
            extraPayloadFields: {
                is_open: false,
                order_time: [
                    {
                        shift_period: [startDate.dateStr, endDate.dateStr],
                        shifts: [{ start: '09:00', end: '13:00', amount: 1 }],
                        hourly_rate: '200',
                    },
                ],
            },
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const orderShiftIds = (order.shifts ?? []).map((s) => s.id);
        expect(orderShiftIds).toHaveLength(5);

        const created = await invitesApi.createInviteAsCrm(order.id, contractorId);

        await loginSeededContractorAndOpenPlanned(
            homeScreen,
            loginModal,
            myShiftsScreen,
            contractorPhone,
            contractorOtp,
            bundleId
        );
        // Regular order must be visible in "Заплановані", while multi-day invite slot MUST be absent (#126201, #126474)
        expect(await myShiftsScreen.hasShiftCardDisplayed(regularCategoryName)).toBe(true);
        await myShiftsScreen.assertCalendarInviteSlotAbsent(secondInviteCategoryName);

        await myShiftsScreen.selectInvitedTab();
        await myShiftsScreen.openOfferCardDetailsFromOffersTab(secondInviteCategoryName);

        await vacancyDetails.waitForLoaded();
        await vacancyDetails.selectFirstDayAndShiftAndApply();

        const snapshot = await pollUntil(
            async () => {
                const snap = await fetchCrmAndMobileInviteSnapshot(
                    invitesApi,
                    order.id,
                    created.invite_id,
                    contractorToken
                );
                return snap.crmInvite.status === 'confirmed' ? snap : null;
            },
            { timeoutMs: 20_000, intervalMs: 1000, description: `DS multi-day invite ${created.invite_id} confirmed` }
        );
        expect(snapshot.crmInvite.confirmed_shifts.length).toBeGreaterThanOrEqual(1);
        expect(orderShiftIds).toContain(snapshot.crmInvite.confirmed_shifts[0]?.id);
        await assertAllBadgesCleared(myShiftsScreen);
    });

    it('[DS-INVUI-005] Multi-day CRM invite (5 days) alongside regular orders: NO calendar slots in "Заплановані", card stays in "Пропозиції вам" with pulsing badges (#126201, #126474) @ds @mutating @regression @positive @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('critical');

        const todayWin = computeSafeTodayShiftWindow();
        const startDate = computeFutureKyivDate(1);
        const endDate = computeFutureKyivDate(5);

        await seedRegularScheduledOrder({
            ordersApi,
            shiftsApi,
            cleanup,
            contractorId,
            contractorToken,
            categoryId: regularCategoryId,
            categoryName: regularCategoryName,
            testId: 'DS-INVUI-005-REG-TODAY',
            dateStr: todayWin.date.dateStr,
            startTime: todayWin.regularStart,
            endTime: todayWin.regularEnd,
        });

        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: inviteCategoryId,
            categoryName: inviteCategoryName,
            testId: 'DS-INVUI-005',
            extraPayloadFields: {
                is_open: false,
                order_time: [
                    {
                        shift_period: [startDate.dateStr, endDate.dateStr],
                        shifts: [{ start: '11:00', end: '15:00', amount: 1 }],
                        hourly_rate: '200',
                    },
                ],
            },
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const created = await invitesApi.createInviteAsCrm(order.id, contractorId);

        await loginSeededContractorAndOpenPlanned(
            homeScreen,
            loginModal,
            myShiftsScreen,
            contractorPhone,
            contractorOtp,
            bundleId
        );

        // Regular order proves calendar is loaded; multi-day invite must produce ZERO "Обране для тебе" slots
        expect(await myShiftsScreen.hasShiftCardDisplayed(regularCategoryName)).toBe(true);
        await myShiftsScreen.assertCalendarInviteSlotAbsent(inviteCategoryName);

        await myShiftsScreen.selectInvitedTab();
        await myShiftsScreen.assertOfferCardVisible(inviteCategoryName);

        const snapshot = await fetchCrmAndMobileInviteSnapshot(
            invitesApi,
            order.id,
            created.invite_id,
            contractorToken
        );
        assertInviteSnapshotMatchesStatus(snapshot, 'invited', { expectedShiftIds: [] });
        expect(await shiftsApi.listMyShiftsForOrder(contractorToken, order.id)).toEqual([]);

        expect((await myShiftsScreen.hasInvitedTabBadge({ expectPresent: true })).detected).toBe(true);
        expect((await myShiftsScreen.hasTasksTabBadge({ expectPresent: true })).detected).toBe(true);
    });

    it('[DS-INVUI-006] Decline via quick chip / skip & pulsing badge clearance @ds @mutating @regression @positive @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('normal');

        const targetDate = computeFutureKyivDate(1);
        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: inviteCategoryId,
            categoryName: inviteCategoryName,
            testId: 'DS-INVUI-006',
            explicitSchedule: { dateStr: targetDate.dateStr, startTime: '14:00', endTime: '18:00' },
            extraPayloadFields: { is_open: false },
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const created = await invitesApi.createInviteAsCrm(order.id, contractorId);

        await loginSeededContractorAndOpenPlanned(
            homeScreen,
            loginModal,
            myShiftsScreen,
            contractorPhone,
            contractorOtp,
            bundleId
        );
        await myShiftsScreen.tapDeclineOnCalendarSlot(inviteCategoryName);
        await myShiftsScreen.completeDeclineFlow();

        const snapshot = await pollUntil(
            async () => {
                const snap = await fetchCrmAndMobileInviteSnapshot(
                    invitesApi,
                    order.id,
                    created.invite_id,
                    contractorToken
                );
                return snap.crmInvite.status === 'rejected' ? snap : null;
            },
            {
                timeoutMs: 20_000,
                intervalMs: 1000,
                description: `DS quick-decline invite ${created.invite_id} rejected`,
            }
        );
        assertInviteSnapshotMatchesStatus(snapshot, 'rejected', { expectedShiftIds: [] });
        await assertAllBadgesCleared(myShiftsScreen);
    });

    it('[DS-INVUI-007] Multi-invite badge persistence: resolving 1st of 2 invites keeps pulsing badges visible until 2nd invite is resolved @ds @mutating @regression @positive @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('critical');

        const d1 = computeFutureKyivDate(1);
        const d2 = computeFutureKyivDate(2);

        const [{ order: order1, shiftId: shift1 }, { order: order2 }] = await Promise.all([
            ordersApi.createVacancyAsHr({
                categoryId: inviteCategoryId,
                categoryName: inviteCategoryName,
                testId: 'DS-INVUI-007-1',
                explicitSchedule: { dateStr: d1.dateStr, startTime: '10:00', endTime: '14:00' },
                extraPayloadFields: { is_open: false },
            }),
            ordersApi.createVacancyAsHr({
                categoryId: secondInviteCategoryId,
                categoryName: secondInviteCategoryName,
                testId: 'DS-INVUI-007-2',
                explicitSchedule: { dateStr: d2.dateStr, startTime: '12:00', endTime: '16:00' },
                extraPayloadFields: { is_open: false },
            }),
        ]);
        cleanup.register(`cleanup order1 ${order1.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order1.id);
        });
        cleanup.register(`cleanup order2 ${order2.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order2.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order1.id, 'active', true);
        await ordersApi.changeOrderStatusAsCrm(order2.id, 'active', true);

        const invite1 = await invitesApi.createInviteAsCrm(order1.id, contractorId);
        const invite2 = await invitesApi.createInviteAsCrm(order2.id, contractorId);

        await loginSeededContractorAndOpenPlanned(
            homeScreen,
            loginModal,
            myShiftsScreen,
            contractorPhone,
            contractorOtp,
            bundleId
        );

        // Accept 1st invite -> badges MUST stay visible because invite2 is still pending
        await myShiftsScreen.tapAcceptOnCalendarSlot(inviteCategoryName);
        await myShiftsScreen.dismissPostConfirmIfPresent();

        const snap1 = await pollUntil(
            async () => {
                const snap = await fetchCrmAndMobileInviteSnapshot(
                    invitesApi,
                    order1.id,
                    invite1.invite_id,
                    contractorToken
                );
                return snap.crmInvite.status === 'confirmed' ? snap : null;
            },
            { timeoutMs: 20_000, intervalMs: 1000, description: `DS invite1 ${invite1.invite_id} confirmed` }
        );
        assertInviteSnapshotMatchesStatus(snap1, 'confirmed', { expectedShiftIds: [shift1] });

        await myShiftsScreen.waitForLoaded();
        const tabBadgeMid = await pollUntil(
            async () => {
                const sample = await myShiftsScreen.hasInvitedTabBadge({ expectPresent: true });
                return sample.detected ? sample : null;
            },
            { timeoutMs: 8_000, intervalMs: 800, description: 'orange pulsing badge on "Пропозиції вам" tab' }
        );
        expect(tabBadgeMid.detected).toBe(true);
        const tasksBadgeMid = await pollUntil(
            async () => {
                const sample = await myShiftsScreen.hasTasksTabBadge({ expectPresent: true });
                return sample.detected ? sample : null;
            },
            { timeoutMs: 8_000, intervalMs: 800, description: 'orange pulsing badge on bottom "Завдання" tab' }
        );
        expect(tasksBadgeMid.detected).toBe(true);

        // Decline 2nd invite -> NOW all badges must disappear
        await myShiftsScreen.tapDeclineOnCalendarSlot(secondInviteCategoryName);
        await myShiftsScreen.completeDeclineFlow('AQATEST resolve 2nd invite');

        const snap2 = await pollUntil(
            async () => {
                const snap = await fetchCrmAndMobileInviteSnapshot(
                    invitesApi,
                    order2.id,
                    invite2.invite_id,
                    contractorToken
                );
                return snap.crmInvite.status === 'rejected' ? snap : null;
            },
            { timeoutMs: 20_000, intervalMs: 1000, description: `DS invite2 ${invite2.invite_id} rejected` }
        );
        assertInviteSnapshotMatchesStatus(snap2, 'rejected', { expectedShiftIds: [] });
        await assertAllBadgesCleared(myShiftsScreen);
    });

    it('[DS-INVUI-008] "Пропозиції вам" tab card -> opens Vacancy Details to select & confirm shift (#126012) @ds @mutating @regression @positive @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('normal');

        const startDate = computeFutureKyivDate(1);
        const endDate = computeFutureKyivDate(3);

        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: inviteCategoryId,
            categoryName: inviteCategoryName,
            testId: 'DS-INVUI-008',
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
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const created = await invitesApi.createInviteAsCrm(order.id, contractorId);

        await loginSeededContractorAndOpenPlanned(
            homeScreen,
            loginModal,
            myShiftsScreen,
            contractorPhone,
            contractorOtp,
            bundleId
        );
        await myShiftsScreen.selectInvitedTab();
        await myShiftsScreen.openOfferCardDetailsFromOffersTab(inviteCategoryName);

        await vacancyDetails.waitForLoaded();
        await vacancyDetails.selectFirstDayAndShiftAndApply();

        const snapshot = await pollUntil(
            async () => {
                const snap = await fetchCrmAndMobileInviteSnapshot(
                    invitesApi,
                    order.id,
                    created.invite_id,
                    contractorToken
                );
                return snap.crmInvite.status === 'confirmed' ? snap : null;
            },
            { timeoutMs: 20_000, intervalMs: 1000, description: `DS offers-tab invite ${created.invite_id} confirmed` }
        );
        expect(snapshot.crmInvite.confirmed_shifts.length).toBeGreaterThanOrEqual(1);
    });
});
