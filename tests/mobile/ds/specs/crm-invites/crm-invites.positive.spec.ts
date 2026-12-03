import fs from 'node:fs';
import allure from '@wdio/allure-reporter';
import { $, expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { MyShiftsScreen } from '@ds/screens/MyShiftsScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { detectOrangeBadgeInRect } from '@shared/helpers/iosBadgeDetector.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import {
    resolveTaskVideoPath,
    startIosScreenRecording,
    stopIosScreenRecording,
} from '@shared/helpers/iosScreenRecorder.js';
import { pollUntil } from '@shared/helpers/polling.js';

function getTomorrowKyivDateStr(): string {
    const target = new Date(Date.now() + 86_400_000);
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

async function hasTasksTabBadge(expectPresent: boolean): Promise<boolean> {
    const tabEl = await $('~Завдання\nЗавдання\nЗавдання');
    const fallbackEl = (await tabEl.isDisplayed().catch(() => false))
        ? tabEl
        : await $('-ios predicate string:type == "XCUIElementTypeButton" AND label CONTAINS "Завдання"');
    await fallbackEl.waitForDisplayed({ timeout: 10_000 });
    const loc = await fallbackEl.getLocation();
    const size = await fallbackEl.getSize();
    const res = await detectOrangeBadgeInRect(
        { x: loc.x, y: loc.y, width: size.width, height: size.height },
        { expectPresent }
    );
    return res.detected;
}

describe('DS CRM Invites ( @prod"Запрошені") Visibility & Acceptance — https://redmine.eco-n-tech.co.uk/issues/23535', () => {
    const homeScreen = new HomeScreen();
    const loginModal = new LoginModalScreen();
    const profileScreen = new ProfileScreen();
    const myShiftsScreen = new MyShiftsScreen();

    let bundleId = '';
    let ordersApi!: OrdersApi;
    let invitesApi!: InvitesApi;
    let contractorToken = '';
    let contractorId = '';
    let contractorPhone = '';
    let contractorOtp = '';
    let categoryId = '';
    let categoryName = '';
    let secondCategoryId = '';
    let secondCategoryName = '';
    let cleanup = new CleanupRegistry();

    before(async () => {
        const env = requireMobileEnv();
        if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL || !env.DS_CONTRACTOR_2_PHONE || !env.DS_CONTRACTOR_2_OTP) {
            throw new Error('Missing DS_BUNDLE_ID, ADMIN_API_URL, DS_CONTRACTOR_2_PHONE, or DS_CONTRACTOR_2_OTP');
        }
        bundleId = env.DS_BUNDLE_ID;

        const authApi = new ToworkAuthApi(env.ADMIN_API_URL);
        const contractorsApi = new ContractorsApi(env.ADMIN_API_URL);
        ordersApi = new OrdersApi(env.ADMIN_API_URL);
        invitesApi = new InvitesApi(env.ADMIN_API_URL);

        const leafCats = await contractorsApi.getLeafCategories();
        const cat1 = leafCats[0];
        const cat2 = leafCats[1] ?? cat1;
        if (!cat1) {
            throw new Error('No leaf categories available on environment');
        }
        categoryId = cat1.id;
        categoryName = cat1.name;
        secondCategoryId = cat2.id;
        secondCategoryName = cat2.name;

        await contractorsApi.deleteByPhoneIfExists(env.DS_CONTRACTOR_2_PHONE);
        const generated = generateContractorData({ cityDesired: 'Київ' });
        const [firstName, ...restName] = generated.fullName.split(' ');
        const createdContractor = await contractorsApi.createViaCrm({
            phone: env.DS_CONTRACTOR_2_PHONE,
            first_name: firstName,
            last_name: restName.join(' ') || 'Автотест',
            city_desired: 'Київ',
            categories: [cat1.id, cat2.id],
            gender: 'any',
        });
        contractorId = createdContractor.contractor.id;

        const contractorAuth = await authApi.loginContractorWithOtp(env.DS_CONTRACTOR_2_PHONE, env.DS_CONTRACTOR_2_OTP);
        contractorToken = contractorAuth.token;
        contractorPhone = env.DS_CONTRACTOR_2_PHONE;
        contractorOtp = env.DS_CONTRACTOR_2_OTP;

        const suiteVideoPath = resolveTaskVideoPath('23535', 'ds-crm-invites');
        process.env.SAVE_SUITE_VIDEO_PATH = suiteVideoPath;
        await startIosScreenRecording(suiteVideoPath);

        await relaunchApp(bundleId);
    });

    beforeEach(async () => {
        cleanup = new CleanupRegistry();
        await homeScreen.dismissOnboardingIfPresent();
        await homeScreen.waitForLoaded();
        if (await homeScreen.isGuest()) {
            await homeScreen.openLoginModal();
            await loginModal.enterPhoneAndContinue(contractorPhone);
            await loginModal.enterOtpAndComplete(contractorOtp, bundleId);
        }
    });

    afterEach(async () => {
        await cleanup.runAll();
    });

    after(async () => {
        try {
            const savedMp4 = await stopIosScreenRecording();
            if (savedMp4 && fs.existsSync(savedMp4)) {
                await allure.addAttachment('DS CRM Invites Suite Video (MP4)', fs.readFileSync(savedMp4), 'video/mp4');
            }
            if (bundleId && !(await homeScreen.isGuest().catch(() => true))) {
                await homeScreen.openProfileTab().catch(() => undefined);
                await profileScreen.logout().catch(() => undefined);
            }
        } finally {
            delete process.env.SAVE_SUITE_VIDEO_PATH;
        }
    });

    it('[DS-INVUI-001] 1-shift CRM invite (tomorrow): pulsing badges, "Запрошені" tab, direct accept @ds @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('critical');

        const tomorrowStr = getTomorrowKyivDateStr();
        const { order, shiftId } = await ordersApi.createVacancyAsHr({
            categoryId,
            categoryName,
            testId: 'DS-INVUI-001',
            explicitSchedule: { dateStr: tomorrowStr, startTime: '10:00', endTime: '14:00' },
            extraPayloadFields: { is_open: false },
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const created = await invitesApi.createInviteAsCrm(order.id, contractorId);

        await relaunchApp(bundleId);
        await homeScreen.waitForLoaded();

        expect(await hasTasksTabBadge(true)).toBe(true);

        await homeScreen.openTasksTab();
        await myShiftsScreen.waitForLoaded();

        const tabBadge = await myShiftsScreen.hasInvitedTabBadge({ expectPresent: true });
        expect(tabBadge.detected).toBe(true);

        await myShiftsScreen.selectInvitedTab();
        await myShiftsScreen.assertOfferCardVisible(categoryName);
        await myShiftsScreen.tapAcceptOnInviteCard(categoryName);

        expect(await myShiftsScreen.isMultiShiftPickerVisible(2500)).toBe(false);

        const confirmedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(contractorToken, created.invite_id);
                return detail.status === 'confirmed' ? detail : null;
            },
            { timeoutMs: 20_000, intervalMs: 1000, description: `DS 1-shift invite ${created.invite_id} confirmed` }
        );
        expect(confirmedDetail.confirmed_shifts.map((s) => s.id)).toContain(shiftId);
    });

    it('[DS-INVUI-002] 4-shift CRM invite (tomorrow, same day): pulsing badges, "Запрошені" tab, accept opens shift list @ds @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('critical');

        const tomorrowStr = getTomorrowKyivDateStr();
        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: secondCategoryId,
            categoryName: secondCategoryName,
            testId: 'DS-INVUI-002',
            explicitSchedule: { dateStr: tomorrowStr, startTime: '08:00', endTime: '11:00' },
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

        await relaunchApp(bundleId);
        await homeScreen.waitForLoaded();

        expect(await hasTasksTabBadge(true)).toBe(true);

        await homeScreen.openTasksTab();
        await myShiftsScreen.waitForLoaded();

        const tabBadge = await myShiftsScreen.hasInvitedTabBadge({ expectPresent: true });
        expect(tabBadge.detected).toBe(true);

        await myShiftsScreen.selectInvitedTab();
        await myShiftsScreen.assertOfferCardVisible(secondCategoryName);
        await myShiftsScreen.tapAcceptOnInviteCard(secondCategoryName);

        expect(await myShiftsScreen.isMultiShiftPickerVisible(10_000)).toBe(true);
        await myShiftsScreen.selectShiftAndConfirmInDetails(0);

        const confirmedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(contractorToken, created.invite_id);
                return detail.status === 'confirmed' ? detail : null;
            },
            { timeoutMs: 20_000, intervalMs: 1000, description: `DS 4-shift invite ${created.invite_id} confirmed` }
        );
        expect(confirmedDetail.confirmed_shifts.length).toBeGreaterThanOrEqual(1);
    });

    it('[DS-INVUI-003] Interact with CRM invite clears pulsing badges on both Tasks tab and "Запрошені" tab @ds @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DS CRM Invites');
        await allure.addSeverity('normal');

        const tomorrowStr = getTomorrowKyivDateStr();
        const { order } = await ordersApi.createVacancyAsHr({
            categoryId,
            categoryName,
            testId: 'DS-INVUI-003',
            explicitSchedule: { dateStr: tomorrowStr, startTime: '12:00', endTime: '16:00' },
            extraPayloadFields: { is_open: false },
        });
        cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
        const created = await invitesApi.createInviteAsCrm(order.id, contractorId);

        await relaunchApp(bundleId);
        await homeScreen.waitForLoaded();

        expect(await hasTasksTabBadge(true)).toBe(true);

        await homeScreen.openTasksTab();
        await myShiftsScreen.waitForLoaded();

        const tabBadgeBefore = await myShiftsScreen.hasInvitedTabBadge({ expectPresent: true });
        expect(tabBadgeBefore.detected).toBe(true);

        await myShiftsScreen.selectInvitedTab();
        await myShiftsScreen.assertOfferCardVisible(categoryName);

        await invitesApi.rejectInviteAsContractor(contractorToken, created.invite_id, 'AQATEST badge clear check');

        await relaunchApp(bundleId);
        await homeScreen.waitForLoaded();

        expect(await hasTasksTabBadge(false)).toBe(false);

        await homeScreen.openTasksTab();
        await myShiftsScreen.waitForLoaded();

        const tabBadgeAfter = await myShiftsScreen.hasInvitedTabBadge({ expectPresent: false });
        expect(tabBadgeAfter.detected).toBe(false);
    });
});
