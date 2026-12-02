import fs from 'node:fs';
import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireDsbShiftApiEnv, requireMobileEnv } from '@config/env.js';
import { DsbHomeScreen } from '@dsb/screens/DsbHomeScreen.js';
import { DsbLoginScreen } from '@dsb/screens/DsbLoginScreen.js';
import { DsbTasksScreen } from '@dsb/screens/DsbTasksScreen.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { startIosScreenRecording, stopIosScreenRecording } from '@shared/helpers/iosScreenRecorder.js';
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

describe('DSB CRM Invites Calendar Visibility & Acceptance — https://redmine.eco-n-tech.co.uk/issues/23537', () => {
    const dsbLogin = new DsbLoginScreen();
    const dsbHome = new DsbHomeScreen();
    const dsbTasks = new DsbTasksScreen();

    let bundleId = '';
    let ordersApi!: OrdersApi;
    let invitesApi!: InvitesApi;
    let contractorToken = '';
    let contractorId = '';
    let categoryId = '';
    let categoryName = '';
    let hourlyRate = '';
    let secondCategoryId = '';
    let secondCategoryName = '';
    let secondHourlyRate = '';

    before(async () => {
        const mobileEnv = requireMobileEnv();
        if (!mobileEnv.DSB_BUNDLE_ID) {
            throw new Error('Missing DSB_BUNDLE_ID in .env / .env.<env>');
        }
        bundleId = mobileEnv.DSB_BUNDLE_ID;

        const dsbEnv = requireDsbShiftApiEnv(1);
        const authOverrides: ApiAuthOverrides = {
            hr: { phone: dsbEnv.hrPhone, otp: dsbEnv.hrOtp },
            agent: { email: dsbEnv.agentEmail, password: dsbEnv.agentPassword },
        };

        const authApi = new ToworkAuthApi(dsbEnv.apiUrl);
        const tenantsApi = new TenantsApi(dsbEnv.apiUrl, undefined, authOverrides);
        ordersApi = new OrdersApi(dsbEnv.apiUrl, undefined, authOverrides);
        invitesApi = new InvitesApi(dsbEnv.apiUrl, undefined, authOverrides);

        const [contractorAuth, hrProfile, contractorCrm] = await Promise.all([
            authApi.loginContractorWithOtp(dsbEnv.contractorPhone, dsbEnv.contractorOtp),
            ordersApi.getHrProfile(),
            tenantsApi.getContractorByPhoneAsAgent(dsbEnv.contractorPhone),
        ]);
        contractorToken = contractorAuth.token;
        contractorId = contractorCrm.id;

        const matchedCategories = await tenantsApi.resolveStoreMatchingCategories(
            contractorCrm.categories,
            hrProfile.company.id
        );
        const picked = matchedCategories[0];
        if (!picked) {
            throw new Error('No matching store category found for DSB contractor slot 1');
        }
        const secondPicked = matchedCategories[1] ?? picked;
        categoryId = picked.id;
        categoryName = picked.name;
        hourlyRate = picked.hourlyRate;
        secondCategoryId = secondPicked.id;
        secondCategoryName = secondPicked.name;
        secondHourlyRate = secondPicked.hourlyRate;

        const suiteVideoPath = process.env.SAVE_SUITE_VIDEO_PATH || `logs/videos/dsb-crm-invites-${Date.now()}.mp4`;
        process.env.SAVE_SUITE_VIDEO_PATH = suiteVideoPath;
        await startIosScreenRecording(suiteVideoPath);

        await relaunchApp(bundleId);
        await dsbLogin.ensureLoggedIn(dsbEnv.contractorPhone, dsbEnv.contractorOtp, () =>
            dsbHome.isAuthenticated(2500)
        );
    });

    after(async () => {
        const savedMp4 = await stopIosScreenRecording();
        if (savedMp4 && fs.existsSync(savedMp4)) {
            await allure.addAttachment('DSB CRM Invites Suite Video (MP4)', fs.readFileSync(savedMp4), 'video/mp4');
        }
    });

    it('[DSB-INVUI-001] 1-shift CRM invite (tomorrow): pulsing badges, Offers tab, Calendar slot, direct accept @dsb @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DSB CRM Invites');
        await allure.addSeverity('critical');

        const tomorrowStr = getTomorrowKyivDateStr();
        const { order, shiftId } = await ordersApi.createVacancyAsHr({
            categoryId,
            categoryName,
            testId: 'DSB-INVUI-001',
            hourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: tomorrowStr,
                startTime: '10:00',
                endTime: '14:00',
            },
        });

        const created = await invitesApi.createInviteAsCrm(order.id, contractorId);

        await relaunchApp(bundleId);
        await dsbHome.waitForLoaded();

        const tabBadgeBefore = await dsbHome.hasTasksTabInviteBadge({ expectPresent: true });
        expect(tabBadgeBefore.detected).toBe(true);

        await dsbHome.openTasksTab();
        await dsbTasks.waitForLoaded();

        const offersBadgeBefore = await dsbTasks.hasOffersSegmentInviteBadge({ expectPresent: true });
        expect(offersBadgeBefore.detected).toBe(true);

        await dsbTasks.selectOffersSegment();
        await dsbTasks.assertOfferCardVisible(categoryName);

        await dsbTasks.tapAcceptOnCalendarSlot(categoryName);

        const pickerOpened = await dsbTasks.isMultiShiftPickerVisible(2500);
        expect(pickerOpened).toBe(false);

        const confirmedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(contractorToken, created.invite_id);
                return detail.status === 'confirmed' ? detail : null;
            },
            {
                timeoutMs: 20_000,
                intervalMs: 1000,
                description: `1-shift invite ${created.invite_id} to transition to confirmed`,
            }
        );
        expect(confirmedDetail.status).toBe('confirmed');
        expect(confirmedDetail.confirmed_shifts.map((s) => s.id)).toContain(shiftId);
    });

    it('[DSB-INVUI-002] 4-shift CRM invite (tomorrow, same day): pulsing badges, Offers tab, Calendar accept opens shift list @dsb @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DSB CRM Invites');
        await allure.addSeverity('critical');

        const tomorrowStr = getTomorrowKyivDateStr();
        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: secondCategoryId,
            categoryName: secondCategoryName,
            testId: 'DSB-INVUI-002',
            hourlyRate: secondHourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: tomorrowStr,
                startTime: '08:00',
                endTime: '11:00',
            },
            extraShifts: [
                { start: '11:30', end: '14:30', amount: 1 },
                { start: '15:00', end: '18:00', amount: 1 },
                { start: '18:30', end: '21:30', amount: 1 },
            ],
        });

        const orderShiftIds = (order.shifts ?? []).map((s) => s.id);
        expect(orderShiftIds).toHaveLength(4);

        const created = await invitesApi.createInviteAsCrm(order.id, contractorId);

        await relaunchApp(bundleId);
        await dsbHome.waitForLoaded();

        const tabBadgeBefore = await dsbHome.hasTasksTabInviteBadge({ expectPresent: true });
        expect(tabBadgeBefore.detected).toBe(true);

        await dsbHome.openTasksTab();
        await dsbTasks.waitForLoaded();

        const offersBadgeBefore = await dsbTasks.hasOffersSegmentInviteBadge({ expectPresent: true });
        expect(offersBadgeBefore.detected).toBe(true);

        await dsbTasks.selectOffersSegment();
        await dsbTasks.assertOfferCardVisible(secondCategoryName);

        await dsbTasks.tapAcceptOnCalendarSlot(secondCategoryName);

        const pickerVisible = await dsbTasks.isMultiShiftPickerVisible(10_000);
        expect(pickerVisible).toBe(true);

        await dsbTasks.selectShiftAndConfirmInDetails(0);

        const confirmedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(contractorToken, created.invite_id);
                return detail.status === 'confirmed' ? detail : null;
            },
            {
                timeoutMs: 20_000,
                intervalMs: 1000,
                description: `4-shift invite ${created.invite_id} to transition to confirmed`,
            }
        );
        expect(confirmedDetail.status).toBe('confirmed');
        expect(confirmedDetail.confirmed_shifts.length).toBeGreaterThanOrEqual(1);
        expect(orderShiftIds).toContain(confirmedDetail.confirmed_shifts[0]?.id);

        await dsbHome.openTasksTab();
        await dsbTasks.waitForLoaded();

        const offersBadgeAfter = await dsbTasks.hasOffersSegmentInviteBadge({ expectPresent: false });
        expect(offersBadgeAfter.detected).toBe(false);

        const tabBadgeAfter = await dsbHome.hasTasksTabInviteBadge({ expectPresent: false });
        expect(tabBadgeAfter.detected).toBe(false);
    });

    it('[DSB-INVUI-003] Interact (decline) with CRM invite clears pulsing badges on both Tasks tab and Offers segment @dsb @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DSB CRM Invites');
        await allure.addSeverity('normal');

        const tomorrowStr = getTomorrowKyivDateStr();
        const { order } = await ordersApi.createVacancyAsHr({
            categoryId,
            categoryName,
            testId: 'DSB-INVUI-003',
            hourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: tomorrowStr,
                startTime: '12:00',
                endTime: '16:00',
            },
        });

        const created = await invitesApi.createInviteAsCrm(order.id, contractorId);

        await relaunchApp(bundleId);
        await dsbHome.waitForLoaded();

        const tabBadgeBefore = await dsbHome.hasTasksTabInviteBadge({ expectPresent: true });
        expect(tabBadgeBefore.detected).toBe(true);

        await dsbHome.openTasksTab();
        await dsbTasks.waitForLoaded();

        const offersBadgeBefore = await dsbTasks.hasOffersSegmentInviteBadge({ expectPresent: true });
        expect(offersBadgeBefore.detected).toBe(true);

        await dsbTasks.selectOffersSegment();
        await dsbTasks.assertOfferCardVisible(categoryName);

        // Interact with the invite (reject) and verify pulsing badges disappear everywhere
        await invitesApi.rejectInviteAsContractor(contractorToken, created.invite_id, 'AQATEST badge clear check');

        await relaunchApp(bundleId);
        await dsbHome.waitForLoaded();

        const tabBadgeAfter = await dsbHome.hasTasksTabInviteBadge({ expectPresent: false });
        expect(tabBadgeAfter.detected).toBe(false);

        await dsbHome.openTasksTab();
        await dsbTasks.waitForLoaded();

        const offersBadgeAfter = await dsbTasks.hasOffersSegmentInviteBadge({ expectPresent: false });
        expect(offersBadgeAfter.detected).toBe(false);
    });
});
