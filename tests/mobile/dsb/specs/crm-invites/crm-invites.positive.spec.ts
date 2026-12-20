import fs from 'node:fs';
import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireDsbShiftApiEnv, requireMobileEnv } from '@config/env.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';
import {
    resolveTaskVideoPath,
    startIosScreenRecording,
    stopIosScreenRecording,
} from '@shared/helpers/iosScreenRecorder.js';
import { pollUntil } from '@shared/helpers/polling.js';
import {
    computeFutureKyivDate,
    clearPendingInvites,
    dsbHome,
    dsbTasks,
    dsbLogin,
    refreshAndExpectTasksBadge,
    openOffersAndExpectBadge,
    assertAllBadgesCleared,
    suiteState,
} from '@tests/mobile/dsb/specs/crm-invites/support/crm-invites.positive.support.js';

describe('DSB CRM Invites Visibility, Accept & Decline — https://redmine.eco-n-tech.co.uk/issues/23537', () => {
    let ordersApi!: OrdersApi;
    let invitesApi!: InvitesApi;

    before(async () => {
        const mobileEnv = requireMobileEnv();
        if (!mobileEnv.DSB_BUNDLE_ID) {
            throw new Error('Missing DSB_BUNDLE_ID in .env / .env.<env>');
        }
        suiteState.bundleId = mobileEnv.DSB_BUNDLE_ID;

        const dsbEnv = requireDsbShiftApiEnv(1);
        suiteState.envName = dsbEnv.envName;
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
        suiteState.contractorToken = contractorAuth.token;
        suiteState.contractorId = contractorCrm.id;
        suiteState.contractorPhone = dsbEnv.contractorPhone;
        suiteState.contractorOtp = dsbEnv.contractorOtp;

        const matchedCategories = await tenantsApi.resolveStoreMatchingCategories(
            contractorCrm.categories,
            hrProfile.company.id
        );
        const picked = matchedCategories[0];
        if (!picked) {
            throw new Error('No matching store category found for DSB contractor slot 1');
        }
        suiteState.categoryId = picked.id;
        suiteState.categoryName = picked.name;
        suiteState.hourlyRate = picked.hourlyRate;

        await clearPendingInvites(invitesApi);

        const suiteVideoPath = resolveTaskVideoPath('23537', 'dsb-crm-invites');
        process.env.SAVE_SUITE_VIDEO_PATH = suiteVideoPath;
        await startIosScreenRecording(suiteVideoPath);

        await relaunchApp(suiteState.bundleId);
    });

    beforeEach(async () => {
        suiteState.cleanup = new CleanupRegistry();
        await clearPendingInvites(invitesApi);
        if (!(await dsbHome.isAuthenticated(2500))) {
            await dsbTasks.dismissPostConfirmIfPresent();
            if (!(await dsbHome.isAuthenticated(1500))) {
                await relaunchApp(suiteState.bundleId);
            }
        }
        await dsbLogin.ensureLoggedIn(suiteState.contractorPhone, suiteState.contractorOtp, () =>
            dsbHome.isAuthenticated(2500)
        );
    });

    afterEach(async () => {
        await suiteState.cleanup.runAll();
    });

    after(async () => {
        try {
            const savedMp4 = await stopIosScreenRecording();
            if (savedMp4 && fs.existsSync(savedMp4)) {
                await allure.addAttachment('DSB CRM Invites Suite Video (MP4)', fs.readFileSync(savedMp4), 'video/mp4');
            }
        } finally {
            delete process.env.SAVE_SUITE_VIDEO_PATH;
        }
    });

    it('[DSB-INVUI-001] 1-day invite: Accept directly without calendar picker, backend confirmed, badges cleared @dsb @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DSB CRM Invites');
        await allure.addSeverity('critical');
        const log = new E2eTelemetry('DSB-INVUI-001', suiteState.envName);

        const targetDate = computeFutureKyivDate(1);
        const { order, shiftId } = await ordersApi.createVacancyAsHr({
            categoryId: suiteState.categoryId,
            categoryName: suiteState.categoryName,
            testId: 'DSB-INVUI-001',
            hourlyRate: suiteState.hourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: targetDate.dateStr,
                startTime: '10:00',
                endTime: '14:00',
            },
        });
        suiteState.cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });

        const created = await invitesApi.createInviteAsCrm(order.id, suiteState.contractorId);
        const initialDetail = await invitesApi.getMobileInviteDetail(suiteState.contractorToken, created.invite_id);
        log.logStep(
            1,
            `API: order=${order.id} invite=${created.invite_id} date=${targetDate.dateStr} shift=${shiftId} status=${initialDetail.status}`
        );
        if (initialDetail.status !== 'invited') {
            log.logFail(1, `Expected initial invite status="invited", got "${initialDetail.status}"`);
        }

        log.logStep(2, 'UI: Verify orange badge on "Завдання" tab');
        await refreshAndExpectTasksBadge(log, 2);

        log.logStep(3, 'UI: Open "Пропозиції вам" -> verify badge & invite card');
        await openOffersAndExpectBadge(log, 3);

        log.logStep(4, 'UI: Tap "Прийняти" -> must confirm directly without calendar picker');
        await dsbTasks.tapAcceptOnCalendarSlot(suiteState.categoryName);
        if (await dsbTasks.isMultiShiftPickerVisible(2500)) {
            log.logFail(4, '1-day invite opened calendar picker instead of direct confirmation');
        }
        await dsbTasks.dismissPostConfirmIfPresent();

        const confirmedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(suiteState.contractorToken, created.invite_id);
                return detail.status === 'confirmed' ? detail : null;
            },
            {
                timeoutMs: 20_000,
                intervalMs: 1000,
                description: `1-day invite ${created.invite_id} to transition to confirmed`,
            }
        );
        expect(confirmedDetail.status).toBe('confirmed');
        expect(confirmedDetail.confirmed_shifts.map((s) => s.id)).toContain(shiftId);

        const crmInvitesAfter = await invitesApi.listOrderInvitesAsCrm(order.id);
        const crmStatus = crmInvitesAfter.find((inv) => inv.id === created.invite_id)?.status;
        expect(crmStatus).toBe('confirmed');

        log.logStep(
            5,
            `API + UI: mobileStatus=${confirmedDetail.status} crmStatus=${crmStatus} confirmedShifts=${confirmedDetail.confirmed_shifts.map((s) => s.id).join(',')}`
        );
        await assertAllBadgesCleared(log, 5, '1-day confirm');
        log.logStep('OK', `1-day Accept passed (order=${order.id} cleaned in afterEach)`);
    });

    it('[DSB-INVUI-002] 1-day invite: Decline flow ("Відмовитися" -> reason -> "Надіслати"), backend rejected, badges cleared @dsb @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DSB CRM Invites');
        await allure.addSeverity('critical');
        const log = new E2eTelemetry('DSB-INVUI-002', suiteState.envName);

        const targetDate = computeFutureKyivDate(1);
        const { order, shiftId } = await ordersApi.createVacancyAsHr({
            categoryId: suiteState.categoryId,
            categoryName: suiteState.categoryName,
            testId: 'DSB-INVUI-002',
            hourlyRate: suiteState.hourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: targetDate.dateStr,
                startTime: '12:00',
                endTime: '16:00',
            },
        });
        suiteState.cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });

        const created = await invitesApi.createInviteAsCrm(order.id, suiteState.contractorId);
        log.logStep(
            1,
            `API: order=${order.id} invite=${created.invite_id} date=${targetDate.dateStr} shift=${shiftId}`
        );

        log.logStep(2, 'UI: Verify orange badge on "Завдання" tab');
        await refreshAndExpectTasksBadge(log, 2);

        log.logStep(3, 'UI: Open "Пропозиції вам" -> verify badge & invite card');
        await openOffersAndExpectBadge(log, 3);

        const reason = 'AQATEST 1-day decline';
        log.logStep(4, `UI: Tap "Відмовитися", enter reason="${reason}", tap "Надіслати"`);
        await dsbTasks.tapDeclineOnCard(suiteState.categoryName);
        await dsbTasks.completeDeclineFlow(reason);

        const rejectedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(suiteState.contractorToken, created.invite_id);
                return detail.status === 'rejected' ? detail : null;
            },
            {
                timeoutMs: 20_000,
                intervalMs: 1000,
                description: `1-day invite ${created.invite_id} to transition to rejected`,
            }
        );
        expect(rejectedDetail.status).toBe('rejected');
        expect(rejectedDetail.reject_reason).toBe(reason);
        expect(rejectedDetail.confirmed_shifts).toEqual([]);

        const crmInvitesAfter = await invitesApi.listOrderInvitesAsCrm(order.id);
        const crmRejected = crmInvitesAfter.find((inv) => inv.id === created.invite_id);
        expect(crmRejected?.status).toBe('rejected');
        expect(crmRejected?.reject_reason).toBe(reason);

        const mobileListAfter = await invitesApi.listMobileInvites(suiteState.contractorToken);
        expect(mobileListAfter.results.find((i) => i.invite_id === created.invite_id)).toBeUndefined();

        log.logStep(
            5,
            `API + UI: mobileStatus=${rejectedDetail.status} crmStatus=${crmRejected?.status} reason="${rejectedDetail.reject_reason}"`
        );
        await assertAllBadgesCleared(log, 5, '1-day decline');
        log.logStep('OK', `1-day Decline passed (order=${order.id} cleaned in afterEach)`);
    });

    it('[DSB-INVUI-003] Multi-day invite (5 days, n+1..n+5): Accept opens calendar picker, select day & shift -> confirm, badges cleared @dsb @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DSB CRM Invites');
        await allure.addSeverity('critical');
        const log = new E2eTelemetry('DSB-INVUI-003', suiteState.envName);

        const startDate = computeFutureKyivDate(1);
        const endDate = computeFutureKyivDate(5);
        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: suiteState.categoryId,
            categoryName: suiteState.categoryName,
            testId: 'DSB-INVUI-003',
            hourlyRate: suiteState.hourlyRate,
            omitAddresses: true,
            extraPayloadFields: {
                order_time: [
                    {
                        shift_period: [startDate.dateStr, endDate.dateStr],
                        shifts: [{ start: '09:00', end: '13:00', amount: 1 }],
                        hourly_rate: suiteState.hourlyRate,
                    },
                ],
            },
        });
        suiteState.cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });

        const orderShiftIds = (order.shifts ?? []).map((s) => s.id);
        expect(orderShiftIds.length).toBeGreaterThanOrEqual(2);
        const created = await invitesApi.createInviteAsCrm(order.id, suiteState.contractorId);
        log.logStep(
            1,
            `API: order=${order.id} invite=${created.invite_id} period=${startDate.dateStr}..${endDate.dateStr} shifts=${orderShiftIds.length}`
        );

        log.logStep(2, 'UI: Verify orange badge on "Завдання" tab');
        await refreshAndExpectTasksBadge(log, 2);

        log.logStep(3, 'UI: Open "Пропозиції вам" -> verify badge & invite card');
        await openOffersAndExpectBadge(log, 3);

        log.logStep(4, `UI: Tap "Прийняти" -> open calendar picker, pick day=${startDate.dayOfMonth} & shift, confirm`);
        await dsbTasks.tapAcceptOnCalendarSlot(suiteState.categoryName);
        if (!(await dsbTasks.isMultiShiftPickerVisible(10_000))) {
            log.logFail(4, 'Multi-day invite did NOT open calendar shift picker after tapping "Прийняти"');
        }
        await dsbTasks.selectDayAndShiftAndConfirmInDetails(startDate.dayOfMonth, 0);

        const confirmedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(suiteState.contractorToken, created.invite_id);
                return detail.status === 'confirmed' ? detail : null;
            },
            {
                timeoutMs: 20_000,
                intervalMs: 1000,
                description: `multi-day invite ${created.invite_id} to transition to confirmed`,
            }
        );
        expect(confirmedDetail.status).toBe('confirmed');
        expect(confirmedDetail.confirmed_shifts.length).toBeGreaterThanOrEqual(1);
        expect(orderShiftIds).toContain(confirmedDetail.confirmed_shifts[0]?.id);

        const crmInvitesAfter = await invitesApi.listOrderInvitesAsCrm(order.id);
        expect(crmInvitesAfter.find((inv) => inv.id === created.invite_id)?.status).toBe('confirmed');

        log.logStep(
            5,
            `API + UI: status=${confirmedDetail.status} confirmedShift=${confirmedDetail.confirmed_shifts[0]?.id}`
        );
        await assertAllBadgesCleared(log, 5, 'multi-day confirm');
        log.logStep('OK', `Multi-day Accept passed (order=${order.id} cleaned in afterEach)`);
    });

    it('[DSB-INVUI-004] Multi-day invite (5 days, n+1..n+5): Decline flow ("Відмовитися" -> reason -> "Надіслати"), backend rejected, badges cleared @dsb @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DSB CRM Invites');
        await allure.addSeverity('critical');
        const log = new E2eTelemetry('DSB-INVUI-004', suiteState.envName);

        const startDate = computeFutureKyivDate(1);
        const endDate = computeFutureKyivDate(5);
        const { order } = await ordersApi.createVacancyAsHr({
            categoryId: suiteState.categoryId,
            categoryName: suiteState.categoryName,
            testId: 'DSB-INVUI-004',
            hourlyRate: suiteState.hourlyRate,
            omitAddresses: true,
            extraPayloadFields: {
                order_time: [
                    {
                        shift_period: [startDate.dateStr, endDate.dateStr],
                        shifts: [{ start: '11:00', end: '15:00', amount: 1 }],
                        hourly_rate: suiteState.hourlyRate,
                    },
                ],
            },
        });
        suiteState.cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });

        const orderShiftIds = (order.shifts ?? []).map((s) => s.id);
        const created = await invitesApi.createInviteAsCrm(order.id, suiteState.contractorId);
        log.logStep(
            1,
            `API: order=${order.id} invite=${created.invite_id} period=${startDate.dateStr}..${endDate.dateStr} shifts=${orderShiftIds.length}`
        );

        log.logStep(2, 'UI: Verify orange badge on "Завдання" tab');
        await refreshAndExpectTasksBadge(log, 2);

        log.logStep(3, 'UI: Open "Пропозиції вам" -> verify badge & invite card');
        await openOffersAndExpectBadge(log, 3);

        const reason = 'AQATEST multi-day decline';
        log.logStep(4, `UI: Tap "Відмовитися", enter reason="${reason}", tap "Надіслати"`);
        await dsbTasks.tapDeclineOnCard(suiteState.categoryName);
        await dsbTasks.completeDeclineFlow(reason);

        const rejectedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(suiteState.contractorToken, created.invite_id);
                return detail.status === 'rejected' ? detail : null;
            },
            {
                timeoutMs: 20_000,
                intervalMs: 1000,
                description: `multi-day invite ${created.invite_id} to transition to rejected`,
            }
        );
        expect(rejectedDetail.status).toBe('rejected');
        expect(rejectedDetail.reject_reason).toBe(reason);
        expect(rejectedDetail.confirmed_shifts).toEqual([]);

        const crmInvitesAfter = await invitesApi.listOrderInvitesAsCrm(order.id);
        const crmRejected = crmInvitesAfter.find((inv) => inv.id === created.invite_id);
        expect(crmRejected?.status).toBe('rejected');
        expect(crmRejected?.reject_reason).toBe(reason);

        log.logStep(
            5,
            `API + UI: status=${rejectedDetail.status} reason="${rejectedDetail.reject_reason}" confirmedShifts=0`
        );
        await assertAllBadgesCleared(log, 5, 'multi-day decline');
        log.logStep('OK', `Multi-day Decline passed (order=${order.id} cleaned in afterEach)`);
    });

    it('[DSB-INVUI-005] Pulsing orange badges lifecycle: appear on new invite and disappear when skipped/dismissed @dsb @regression @positive @mutating @orders', async () => {
        await allure.addFeature('DSB CRM Invites');
        await allure.addSeverity('normal');
        const log = new E2eTelemetry('DSB-INVUI-005', suiteState.envName);

        const targetDate = computeFutureKyivDate(1);
        const { order, shiftId } = await ordersApi.createVacancyAsHr({
            categoryId: suiteState.categoryId,
            categoryName: suiteState.categoryName,
            testId: 'DSB-INVUI-005',
            hourlyRate: suiteState.hourlyRate,
            omitAddresses: true,
            explicitSchedule: {
                dateStr: targetDate.dateStr,
                startTime: '14:00',
                endTime: '18:00',
            },
        });
        suiteState.cleanup.register(`cleanup order ${order.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });

        const created = await invitesApi.createInviteAsCrm(order.id, suiteState.contractorId);
        log.logStep(
            1,
            `API: order=${order.id} invite=${created.invite_id} date=${targetDate.dateStr} shift=${shiftId}`
        );

        log.logStep(2, 'UI: Verify pulsing orange badge appears on "Завдання" tab');
        await refreshAndExpectTasksBadge(log, 2);

        log.logStep(3, 'UI: Verify pulsing orange badge appears on "Пропозиції вам" & decline via "Пропустити"');
        await openOffersAndExpectBadge(log, 3);
        await dsbTasks.tapDeclineOnCard(suiteState.categoryName);
        await dsbTasks.completeDeclineFlow();

        const rejectedDetail = await pollUntil(
            async () => {
                const detail = await invitesApi.getMobileInviteDetail(suiteState.contractorToken, created.invite_id);
                return detail.status === 'rejected' ? detail : null;
            },
            {
                timeoutMs: 20_000,
                intervalMs: 1000,
                description: `badge-check invite ${created.invite_id} to transition to rejected`,
            }
        );
        expect(rejectedDetail.status).toBe('rejected');

        log.logStep(4, `API + UI: status=${rejectedDetail.status} -> verify pulsing badges disappeared everywhere`);
        await assertAllBadgesCleared(log, 4, 'skip-reason decline');
        log.logStep('OK', `Badge lifecycle passed (order=${order.id} cleaned in afterEach)`);
    });
});
