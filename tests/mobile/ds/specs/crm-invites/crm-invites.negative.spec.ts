import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { MyShiftsScreen } from '@ds/screens/MyShiftsScreen.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import { ensureGuestBaseline } from '@shared/helpers/dsAppBaseline.js';
import {
    assertInviteSnapshotMatchesStatus,
    cleanupStaleTestCompanyOrders,
    computeFutureKyivDate,
    fetchCrmAndMobileInviteSnapshot,
} from '@shared/helpers/dsCrmInvitesCases.js';

describe('DS CRM Invites UI Constraints & Cancel Flows (Negative) — https://redmine.eco-n-tech.co.uk/issues/23535', () => {
    const homeScreen = new HomeScreen();
    const loginModal = new LoginModalScreen();
    const myShiftsScreen = new MyShiftsScreen();

    let bundleId = '';
    let contractorPhone = '';
    let contractorOtp = '';
    let authApi!: ToworkAuthApi;
    let contractorsApi!: ContractorsApi;
    let ordersApi!: OrdersApi;
    let invitesApi!: InvitesApi;

    let contractorId = '';
    let contractorToken = '';
    let categoryId = '';
    let categoryName = '';
    let cleanup = new CleanupRegistry();

    async function loginAndOpenTasks(): Promise<void> {
        await homeScreen.openLoginModal();
        await loginModal.enterPhoneAndContinue(contractorPhone);
        await loginModal.enterOtpAndComplete(contractorOtp, bundleId);
        await homeScreen.waitForLoaded();
        expect(await homeScreen.isAuthenticated()).toBe(true);
        await homeScreen.openTasksTab();
        await myShiftsScreen.waitForLoaded();
    }

    before(async () => {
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

        await cleanupStaleTestCompanyOrders(ordersApi);
    });

    beforeEach(async () => {
        cleanup = new CleanupRegistry();
        await ensureGuestBaseline(bundleId);
        await contractorsApi.deleteByPhoneIfExists(contractorPhone);

        const picked = await contractorsApi.getRandomLeafCategories(1);
        const cat = picked[0]!;
        categoryId = cat.id;
        categoryName = cat.name;

        const generated = generateContractorData({ cityDesired: 'Київ' });
        const [firstName, ...rest] = generated.fullName.split(' ');
        const { contractor } = await contractorsApi.createViaCrm({
            phone: contractorPhone,
            first_name: firstName || 'AQA',
            last_name: rest.join(' ') || 'NegInvite',
            city_desired: 'Київ',
            categories: [categoryId],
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

        await loginAndOpenTasks();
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

    it('[DS-INVUI-010] Dismissing multi-shift picker without confirming keeps invite "invited", slot visible, and pulsing badges active @ds @mutating @regression @negative @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('normal');

        const startDate = computeFutureKyivDate(1);
        const endDate = computeFutureKyivDate(4);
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

        await loginAndOpenTasks();
        await myShiftsScreen.tapAcceptOnCalendarSlot(categoryName);
        expect(await myShiftsScreen.isMultiShiftPickerVisible(10_000)).toBe(true);

        await myShiftsScreen.dismissMultiShiftPickerWithoutConfirming();

        await myShiftsScreen.assertCalendarInviteSlotVisible(categoryName);
        expect((await myShiftsScreen.hasInvitedTabBadge({ expectPresent: true })).detected).toBe(true);
        expect((await myShiftsScreen.hasTasksTabBadge({ expectPresent: true })).detected).toBe(true);

        const snapshot = await fetchCrmAndMobileInviteSnapshot(
            invitesApi,
            order.id,
            created.invite_id,
            contractorToken
        );
        assertInviteSnapshotMatchesStatus(snapshot, 'invited', { expectedShiftIds: [] });
    });
});
