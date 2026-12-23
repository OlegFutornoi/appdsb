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
import { loginAndOpenTasks } from '@tests/mobile/ds/specs/crm-invites/support/crm-invites.helpers.js';

describe('DS CRM Invites UI Constraints & Cancel Flows (Negative) — https://redmine.eco-n-tech.co.uk/issues/23535', () => {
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
    let categoryId: string;
    let categoryName: string;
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
    });

    beforeEach(async () => {
        cleanup = new CleanupRegistry();
        await ensureGuestBaseline(bundleId);
        await contractorsApi.deleteByPhoneIfExists(contractorPhone);

        const picked = await contractorsApi.getRandomLeafCategories(2);
        const cat = picked[0]!;
        const regCat = picked[1] ?? cat;
        categoryId = cat.id;
        categoryName = cat.name;
        regularCategoryId = regCat.id;
        regularCategoryName = regCat.name;

        const generated = generateContractorData({ cityDesired: 'Київ' });
        const [firstName, ...rest] = generated.fullName.split(' ');
        const { contractor } = await contractorsApi.createViaCrm({
            phone: contractorPhone,
            first_name: firstName || 'AQA',
            last_name: rest.join(' ') || 'NegInvite',
            city_desired: 'Київ',
            categories: Array.from(new Set([categoryId, regularCategoryId])),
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

    it('[DS-INVUI-009] DS Marketplace "Пропозиції вам" tab displays offer card WITHOUT inline Accept/Decline buttons (#125750, #126012) @ds @mutating @regression @negative @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('normal');

        const targetDate = computeFutureKyivDate(1);
        const { order } = await ordersApi.createVacancyAsHr({
            categoryId,
            categoryName,
            testId: 'DS-INVUI-009',
            explicitSchedule: { dateStr: targetDate.dateStr, startTime: '10:00', endTime: '14:00' },
            extraPayloadFields: { is_open: false },
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const created = await invitesApi.createInviteAsCrm(order.id, contractorId);

        await loginAndOpenTasks(homeScreen, loginModal, myShiftsScreen, contractorPhone, contractorOtp, bundleId);
        await myShiftsScreen.selectInvitedTab();
        await myShiftsScreen.assertOffersTabCardHasNoInlineActionButtons(categoryName);

        // Invite must remain untouched in CRM & Mobile
        const snapshot = await fetchCrmAndMobileInviteSnapshot(
            invitesApi,
            order.id,
            created.invite_id,
            contractorToken
        );
        assertInviteSnapshotMatchesStatus(snapshot, 'invited', { expectedShiftIds: [] });
    });

    it('[DS-INVUI-010] Multi-day invite absent from calendar; leaving Vacancy Details from "Пропозиції вам" without confirming keeps invite "invited" and badges active (#126201, #126474) @ds @mutating @regression @negative @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('normal');

        const todayWin = computeSafeTodayShiftWindow();
        const startDate = computeFutureKyivDate(1);
        const endDate = computeFutureKyivDate(4);

        await seedRegularScheduledOrder({
            ordersApi,
            shiftsApi,
            cleanup,
            contractorId,
            contractorToken,
            categoryId: regularCategoryId,
            categoryName: regularCategoryName,
            testId: 'DS-INVUI-010-REG-TODAY',
            dateStr: todayWin.date.dateStr,
            startTime: todayWin.regularStart,
            endTime: todayWin.regularEnd,
        });

        const { order } = await ordersApi.createVacancyAsHr({
            categoryId,
            categoryName,
            testId: 'DS-INVUI-010',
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

        await loginAndOpenTasks(homeScreen, loginModal, myShiftsScreen, contractorPhone, contractorOtp, bundleId);
        // Regular order proves calendar is loaded; multi-day invite MUST NOT appear as a calendar slot
        expect(await myShiftsScreen.hasShiftCardDisplayed(regularCategoryName)).toBe(true);
        await myShiftsScreen.assertCalendarInviteSlotAbsent(categoryName);

        expect((await myShiftsScreen.hasInvitedTabBadge({ expectPresent: true })).detected).toBe(true);
        expect((await myShiftsScreen.hasTasksTabBadge({ expectPresent: true })).detected).toBe(true);

        await myShiftsScreen.selectInvitedTab();
        await myShiftsScreen.openOfferCardDetailsFromOffersTab(categoryName);
        await vacancyDetails.waitForLoaded();
        await vacancyDetails.goBack();

        await myShiftsScreen.waitForLoaded();
        expect((await myShiftsScreen.hasInvitedTabBadge({ expectPresent: true })).detected).toBe(true);
        expect((await myShiftsScreen.hasTasksTabBadge({ expectPresent: true })).detected).toBe(true);

        await myShiftsScreen.selectPlannedTab();
        await myShiftsScreen.assertCalendarInviteSlotAbsent(categoryName);

        const snapshot = await fetchCrmAndMobileInviteSnapshot(
            invitesApi,
            order.id,
            created.invite_id,
            contractorToken
        );
        assertInviteSnapshotMatchesStatus(snapshot, 'invited', { expectedShiftIds: [] });
    });
});
