import crypto from 'node:crypto';
import { expect, test } from '@shared/fixtures/apiTest.js';
import { getEnv } from '@config/env.js';
import { AnalyticsApi } from '@shared/api/admin/analyticsApi.js';
import { ToworkAuthApi } from '@shared/api/admin/authApi.js';
import { ContractorsApi } from '@shared/api/admin/contractorsApi.js';
import { DjangoAdminApi } from '@shared/api/admin/djangoAdminApi.js';
import { OrdersApi } from '@shared/api/admin/ordersApi.js';
import { ShiftsApi } from '@shared/api/admin/shiftsApi.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import { removeTrackedOrders } from '@shared/helpers/orderTracker.js';

function requireApplyAnalyticsEnv(): { apiUrl: string; phone: string; otp: string } {
    const env = getEnv();
    if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_2_PHONE || !env.DS_CONTRACTOR_2_OTP) {
        throw new Error(`Missing ADMIN_API_URL, DS_CONTRACTOR_2_PHONE, or DS_CONTRACTOR_2_OTP for ${env.TEST_ENV}`);
    }
    return {
        apiUrl: env.ADMIN_API_URL,
        phone: env.DS_CONTRACTOR_2_PHONE,
        otp: env.DS_CONTRACTOR_2_OTP,
    };
}

function getFutureDateStr(daysAhead: number): string {
    const dt = new Date(Date.now() + daysAhead * 86_400_000);
    return dt.toISOString().slice(0, 10);
}

test.describe(
    'DS Product Analytics Shift Apply & Lifecycle Hooks (Positive) — https://redmine.eco-n-tech.co.uk/issues/23465 & https://redmine.eco-n-tech.co.uk/issues/23500',
    {
        tag: ['@ds_api', '@regression', '@positive', '@mutating', '@orders'],
    },
    () => {
        test.describe.configure({ mode: 'serial' });

        test('[API-ANALYTICS-009] Multi-shift apply with jdp_id returns detail + per-shift apply_id pairs, accepts same-second action_type=8 events, and updates last_version via X-App-Version', async ({
            cleanup,
            leaseSlot,
        }) => {
            test.setTimeout(90_000);
            await leaseSlot('ds-contractor-2');
            const { apiUrl, phone, otp } = requireApplyAnalyticsEnv();
            const authApi = new ToworkAuthApi(apiUrl);
            const contractorsApi = new ContractorsApi(apiUrl);
            const ordersApi = new OrdersApi(apiUrl);
            const shiftsApi = new ShiftsApi(apiUrl);
            const analyticsApi = new AnalyticsApi(apiUrl);

            // Seed fresh contractor on slot 2
            await contractorsApi.deleteByPhoneIfExists(phone);
            const pickedCategories = await contractorsApi.getRandomLeafCategories(2);
            const category = pickedCategories[0];
            const generated = generateContractorData({ cityDesired: 'Київ' });
            const [firstName, ...restName] = generated.fullName.split(' ');
            const lastName = restName.join(' ') || 'Автотест';

            await contractorsApi.createViaCrm({
                phone,
                first_name: firstName,
                last_name: lastName,
                city_desired: generated.cityDesired,
                categories: pickedCategories.map((c) => c.id),
                gender: 'any',
            });
            cleanup.register(`Delete Contractor 2 (${phone})`, async () => {
                await contractorsApi.deleteByPhoneIfExists(phone);
            });

            const { token: contractorToken } = await authApi.loginContractorWithOtp(phone, otp);

            // Create 2-shift vacancy and activate via CRM
            const futureDate = getFutureDateStr(2);
            const { order } = await ordersApi.createVacancyAsHr({
                categoryId: category.id,
                categoryName: category.name,
                testId: `API-ANALYTICS-009-${Date.now()}`,
                explicitSchedule: { dateStr: futureDate, startTime: '09:00', endTime: '11:00' },
                extraShifts: [{ start: '13:00', end: '15:00', amount: 1 }],
            });
            cleanup.register(`Cleanup Order (${order.id})`, async () => {
                await ordersApi.cleanupOrderAsCrm(order.id);
            });

            await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
            const shiftIds = (order.shifts ?? []).map((s) => s.id);
            expect(shiftIds).toHaveLength(2);

            const installId = crypto.randomUUID();
            const sessionId = crypto.randomUUID();
            const jdpId = crypto.randomUUID();
            const appVersion = '1.7.89';
            const sameSecondIso = `${new Date().toISOString().slice(0, 19)}Z`;

            // Emit install_session + session_jdp before apply
            const preRes = await analyticsApi.sendSessionEvents(
                { installId, sessionId, appVersion: '1.7.80', osType: 'ios', token: contractorToken },
                [
                    {
                        table: 'install_session',
                        session_id: sessionId,
                        start_date: sameSecondIso,
                        end_date: null,
                        flags: 24,
                        source: 'open_app',
                    },
                    {
                        table: 'session_jdp',
                        session_id: sessionId,
                        jdp_id: jdpId,
                        date: sameSecondIso,
                        order_id: order.id,
                        search_id: null,
                        flags: 20, // 4 (apply available) | 16 (direct open)
                    },
                ]
            );
            expect(preRes.data).toEqual({ accepted: 2, rejected: [] });

            // Multi-shift apply passing jdp_id + bumped X-App-Version header on non-analytics endpoint
            const applyRes = await shiftsApi.applyToShiftsWithAnalytics(contractorToken, shiftIds, {
                jdpId,
                installId,
                sessionId,
                appVersion,
                osType: 'ios',
            });

            expect(applyRes.status).toBe(200);
            expect(applyRes.detail.length).toBeGreaterThanOrEqual(2);
            expect(applyRes.applies).toHaveLength(2);
            const returnedShiftIds = applyRes.applies.map((a) => a.shift_id).sort();
            expect(returnedShiftIds).toEqual([...shiftIds].sort());
            const distinctApplyIds = new Set(applyRes.applies.map((a) => a.apply_id));
            expect(distinctApplyIds.size).toBe(2);

            // Verify X-App-Version from non-analytics apply request immediately updated analytics_user_installs.last_version
            const adminApi = new DjangoAdminApi();
            const userInstall = await adminApi.getUserInstallFields(installId);
            expect(userInstall.exists).toBe(true);
            expect(userInstall.lastVersion).toBe(appVersion);

            // Feed both apply_id pairs into same-second session_jdp_action (action_type = 8)
            const applySuccessEvents = applyRes.applies.map((pair) => ({
                table: 'session_jdp_action' as const,
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                jdp_id: jdpId,
                date: sameSecondIso,
                action_type: 8,
                flags: 2,
                data: { apply_id: pair.apply_id, shift_id: pair.shift_id },
            }));

            const postRes = await analyticsApi.sendSessionEvents(
                { installId, sessionId, appVersion, osType: 'ios', token: contractorToken },
                applySuccessEvents
            );
            expect(postRes.data).toEqual({ accepted: 2, rejected: [] });
        });

        test('[API-ANALYTICS-010] Backward-compatible apply without jdp_id succeeds, and order deactivation triggers session_apply_status hooks cleanly', async ({
            cleanup,
            leaseSlot,
        }) => {
            test.setTimeout(90_000);
            await leaseSlot('ds-contractor-2');
            const { apiUrl, phone, otp } = requireApplyAnalyticsEnv();
            const authApi = new ToworkAuthApi(apiUrl);
            const contractorsApi = new ContractorsApi(apiUrl);
            const ordersApi = new OrdersApi(apiUrl);
            const shiftsApi = new ShiftsApi(apiUrl);

            await contractorsApi.deleteByPhoneIfExists(phone);
            const pickedCategories = await contractorsApi.getRandomLeafCategories(2);
            const category = pickedCategories[0];
            const generated = generateContractorData({ cityDesired: 'Київ' });
            const [firstName, ...restName] = generated.fullName.split(' ');
            const lastName = restName.join(' ') || 'Автотест';

            await contractorsApi.createViaCrm({
                phone,
                first_name: firstName,
                last_name: lastName,
                city_desired: generated.cityDesired,
                categories: pickedCategories.map((c) => c.id),
                gender: 'any',
            });
            cleanup.register(`Delete Contractor 2 (${phone})`, async () => {
                await contractorsApi.deleteByPhoneIfExists(phone);
            });

            const { token: contractorToken } = await authApi.loginContractorWithOtp(phone, otp);

            const { order, shiftId } = await ordersApi.createVacancyAsHr({
                categoryId: category.id,
                categoryName: category.name,
                testId: `API-ANALYTICS-010-${Date.now()}`,
                explicitSchedule: { dateStr: getFutureDateStr(3), startTime: '10:00', endTime: '12:00' },
            });
            cleanup.register(`Hard-Delete Cancelled Order (${order.id})`, async () => {
                const adminApi = new DjangoAdminApi();
                await adminApi.hardDeleteOrder(order.id);
                removeTrackedOrders([order.id]);
            });

            await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

            // Apply WITHOUT jdp_id and WITHOUT analytics headers (backward compatibility)
            const applyRes = await shiftsApi.applyToShiftsWithAnalytics(contractorToken, [shiftId]);
            expect(applyRes.status).toBe(200);
            expect(applyRes.applies).toHaveLength(1);
            expect(applyRes.applies[0].shift_id).toBe(shiftId);
            const applyId = applyRes.applies[0].apply_id;
            expect(applyId.length).toBeGreaterThan(0);

            // Deactivate order via CRM -> backend transitions order to 'cancelled' and triggers session_apply_status hook
            const deactivated = await ordersApi.changeOrderStatusAsCrm(order.id, 'deactivated', true);
            expect(deactivated.status).toBe('cancelled');

            // Verify contractor shift status transitioned cleanly after order deactivation
            const shiftAfter = await shiftsApi.getContractorShiftDetail(contractorToken, applyId);
            expect(['refused', 'refused_auto', 'rejected', 'withdrawn']).toContain(shiftAfter.status);
        });
    }
);
