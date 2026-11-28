import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/admin/authApi.js';
import { ContractorsApi } from '@shared/api/admin/contractorsApi.js';
import { OrdersApi } from '@shared/api/admin/ordersApi.js';
import { ShiftsApi } from '@shared/api/admin/shiftsApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';

test.describe('Shift Lifecycle — Concurrency Race, Capacity Overflow & Past Shift @ds_api @regression @negative @boundary @mutating @orders', () => {
    test.describe.configure({ mode: 'serial' });

    let cleanup: CleanupRegistry;

    test.beforeEach(() => {
        cleanup = new CleanupRegistry();
    });

    test.afterEach(async () => {
        await cleanup.runAll();
    });

    test('[API-SHIFT-006] should handle concurrent duplicate apply race (Promise.all) without creating duplicate shifts or 500', async ({
        request: _request,
    }, testInfo) => {
        const env = getEnv();
        if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_3_PHONE || !env.DS_CONTRACTOR_3_OTP) {
            throw new Error(`Missing ADMIN_API_URL or DS_CONTRACTOR_3_PHONE/OTP for ${env.TEST_ENV}`);
        }
        const apiUrl = env.ADMIN_API_URL;
        const phone = env.DS_CONTRACTOR_3_PHONE;
        const otp = env.DS_CONTRACTOR_3_OTP;

        const telemetry = new E2eTelemetry('API-SHIFT-006', env.TEST_ENV);
        const client = new HttpClient(apiUrl);
        const authApi = new ToworkAuthApi(apiUrl);
        const contractorsApi = new ContractorsApi(apiUrl);
        const ordersApi = new OrdersApi(apiUrl);

        await contractorsApi.deleteByPhoneIfExists(phone);
        const picked = await contractorsApi.getRandomLeafCategories(3);
        const gen = generateContractorData({ cityDesired: 'Київ' });
        const [firstName, ...rest] = gen.fullName.split(' ');
        const createdC = await contractorsApi.createViaCrm({
            phone,
            first_name: firstName,
            last_name: rest.join(' ') || 'Гонка',
            city_desired: gen.cityDesired,
            categories: picked.map((c) => c.id),
            gender: 'any',
        });
        cleanup.register(`Delete Contractor 3 (${phone})`, async () => {
            await contractorsApi.deleteByPhoneIfExists(phone);
        });
        const { token: cToken } = await authApi.loginContractorWithOtp(phone, otp);
        const cHeaders = { Authorization: `Bearer ${cToken}` };

        const { order, shiftId } = await ordersApi.createVacancyAsHr({
            categoryId: picked[0].id,
            categoryName: picked[0].name,
            testId: 'API-SHIFT-006',
            city: gen.cityDesired,
            timingOverrides: { startOffsetMinutes: 15 },
            trackOrder: true,
        });
        cleanup.register(`Cleanup Order (${order.id})`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active');

        // Fire 2 simultaneous apply requests for the exact same shift
        const [r1, r2] = await Promise.all([
            client.post<unknown>('/v1/orders/contractor/shifts/apply/', { shifts: [shiftId] }, { headers: cHeaders }),
            client.post<unknown>('/v1/orders/contractor/shifts/apply/', { shifts: [shiftId] }, { headers: cHeaders }),
        ]);

        // Verify contractor only has 1 ContractorShift for this order
        const myShiftsRes = await client.get<
            Array<{ order?: { id?: string } }> | { results?: Array<{ order?: { id?: string } }> }
        >('/v1/orders/contractor/shifts/my/', { headers: cHeaders });
        const list = Array.isArray(myShiftsRes.data) ? myShiftsRes.data : myShiftsRes.data?.results || [];
        const matchingCount = list.filter((s) => s.order?.id === order.id).length;

        telemetry.logStep(
            1,
            `Concurrent apply race -> statuses=[${r1.status}, ${r2.status}] | created ContractorShifts=${matchingCount}`
        );

        expect(r1.status).toBeLessThan(500);
        expect(r2.status).toBeLessThan(500);
        expect(matchingCount).toBe(1);

        await contractorsApi.deleteContractor(createdC.contractor.id);
        const orderAction = await ordersApi.cleanupOrderAsCrm(order.id);
        cleanup.clear();
        telemetry.logStep(2, `Cleanup verified: contractor deleted | order ${orderAction}`);

        await testInfo.attach('concurrency-race-report.json', {
            body: JSON.stringify(telemetry.buildReport(), null, 2),
            contentType: 'application/json',
        });
    });

    test('[API-SHIFT-007] should block capacity overflow when HR assigns 2nd contractor to a 1-slot shift', async ({
        request: _request,
    }, testInfo) => {
        const env = getEnv();
        if (
            !env.ADMIN_API_URL ||
            !env.DS_CONTRACTOR_2_PHONE ||
            !env.DS_CONTRACTOR_2_OTP ||
            !env.DS_CONTRACTOR_3_PHONE ||
            !env.DS_CONTRACTOR_3_OTP
        ) {
            throw new Error(`Missing ADMIN_API_URL or Contractor 2/3 credentials for ${env.TEST_ENV}`);
        }
        const apiUrl = env.ADMIN_API_URL;
        const telemetry = new E2eTelemetry('API-SHIFT-007', env.TEST_ENV);
        const client = new HttpClient(apiUrl);
        const authApi = new ToworkAuthApi(apiUrl);
        const contractorsApi = new ContractorsApi(apiUrl);
        const ordersApi = new OrdersApi(apiUrl);
        const shiftsApi = new ShiftsApi(apiUrl);
        const hrHeaders = await authApi.createHrAuthManager().getAuthHeader();

        const picked = await contractorsApi.getRandomLeafCategories(3);
        const categoryIds = picked.map((c) => c.id);

        // Create Contractor 2 and Contractor 3
        await contractorsApi.deleteByPhoneIfExists(env.DS_CONTRACTOR_2_PHONE);
        await contractorsApi.deleteByPhoneIfExists(env.DS_CONTRACTOR_3_PHONE);

        const c2 = await contractorsApi.createViaCrm({
            phone: env.DS_CONTRACTOR_2_PHONE,
            first_name: 'Перший',
            last_name: 'Кандидат',
            city_desired: 'Київ',
            categories: categoryIds,
            gender: 'any',
        });
        cleanup.register('Delete Contractor 2', async () => {
            await contractorsApi.deleteByPhoneIfExists(env.DS_CONTRACTOR_2_PHONE!);
        });

        const c3 = await contractorsApi.createViaCrm({
            phone: env.DS_CONTRACTOR_3_PHONE,
            first_name: 'Другий',
            last_name: 'Кандидат',
            city_desired: 'Київ',
            categories: categoryIds,
            gender: 'any',
        });
        cleanup.register('Delete Contractor 3', async () => {
            await contractorsApi.deleteByPhoneIfExists(env.DS_CONTRACTOR_3_PHONE!);
        });

        const { token: t2 } = await authApi.loginContractorWithOtp(env.DS_CONTRACTOR_2_PHONE, env.DS_CONTRACTOR_2_OTP);
        const { token: t3 } = await authApi.loginContractorWithOtp(env.DS_CONTRACTOR_3_PHONE, env.DS_CONTRACTOR_3_OTP);

        // Create 1-employee shift (amount: 1) and activate
        const { order, shiftId } = await ordersApi.createVacancyAsHr({
            categoryId: picked[0].id,
            categoryName: picked[0].name,
            testId: 'API-SHIFT-007',
            city: 'Київ',
            amount: 1,
            timingOverrides: { startOffsetMinutes: 15 },
            trackOrder: true,
        });
        cleanup.register(`Cleanup Order (${order.id})`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active');

        // Both contractors apply
        const cs2 = await shiftsApi.applyToShiftAsContractor(t2, shiftId);
        await shiftsApi.resolveSecurityCheckIfNeeded(t2, cs2);
        const cs3 = await shiftsApi.applyToShiftAsContractor(t3, shiftId);
        await shiftsApi.resolveSecurityCheckIfNeeded(t3, cs3);
        telemetry.logStep(1, `Both contractors applied to 1-slot shift: cs2=${cs2}, cs3=${cs3}`);

        // HR assigns Contractor 2 (fills the 1 available slot)
        await shiftsApi.assignContractorShiftAsHr(c2.contractor.id, cs2);
        telemetry.logStep(2, `HR assigned Contractor 2 -> slot filled (1/1)`);

        // Negative: HR tries to assign Contractor 3 to the already-full 1-slot shift
        const overflowRes = await client.patch<unknown>(
            `/v1/orders/open-shift/${c3.contractor.id}/open/`,
            { assign: [cs3], refuse: [] },
            { headers: hrHeaders }
        );
        const cs3Detail = await shiftsApi.getContractorShiftDetail(t3, cs3);
        telemetry.logStep(
            3,
            `HR assign 2nd contractor to 1-slot shift -> HTTP ${overflowRes.status} | cs3.status=${cs3Detail.status}`
        );

        expect(overflowRes.status).toBeLessThan(500);
        // Either backend rejects with 4xx OR auto-refuses cs3; cs3 MUST NOT become assigned!
        expect(cs3Detail.status).not.toBe('assigned');

        await contractorsApi.deleteContractor(c2.contractor.id);
        await contractorsApi.deleteContractor(c3.contractor.id);
        const orderAction = await ordersApi.cleanupOrderAsCrm(order.id);
        cleanup.clear();
        telemetry.logStep(4, `Cleanup verified: both contractors deleted | order ${orderAction}`);

        await testInfo.attach('capacity-overflow-report.json', {
            body: JSON.stringify(telemetry.buildReport(), null, 2),
            contentType: 'application/json',
        });
    });

    test('[API-SHIFT-008] should reject contractor apply on a shift whose start time is in the past', async ({
        request: _request,
    }, testInfo) => {
        const env = getEnv();
        if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_3_PHONE || !env.DS_CONTRACTOR_3_OTP) {
            throw new Error(`Missing ADMIN_API_URL or DS_CONTRACTOR_3_PHONE/OTP for ${env.TEST_ENV}`);
        }
        const apiUrl = env.ADMIN_API_URL;
        const phone = env.DS_CONTRACTOR_3_PHONE;
        const otp = env.DS_CONTRACTOR_3_OTP;

        const telemetry = new E2eTelemetry('API-SHIFT-008', env.TEST_ENV);
        const client = new HttpClient(apiUrl);
        const authApi = new ToworkAuthApi(apiUrl);
        const contractorsApi = new ContractorsApi(apiUrl);
        const ordersApi = new OrdersApi(apiUrl);

        await contractorsApi.deleteByPhoneIfExists(phone);
        const picked = await contractorsApi.getRandomLeafCategories(3);
        const createdC = await contractorsApi.createViaCrm({
            phone,
            first_name: 'Минула',
            last_name: 'Зміна',
            city_desired: 'Київ',
            categories: picked.map((c) => c.id),
            gender: 'any',
        });
        cleanup.register(`Delete Contractor 3 (${phone})`, async () => {
            await contractorsApi.deleteByPhoneIfExists(phone);
        });
        const { token: cToken } = await authApi.loginContractorWithOtp(phone, otp);
        const cHeaders = { Authorization: `Bearer ${cToken}` };

        // Create shift starting right now (offset 0 min -> already in the past by the time moderation finishes)
        const { order, shiftId } = await ordersApi.createVacancyAsHr({
            categoryId: picked[0].id,
            categoryName: picked[0].name,
            testId: 'API-SHIFT-008',
            city: 'Київ',
            timingOverrides: { startOffsetMinutes: 0 },
            trackOrder: true,
        });
        cleanup.register(`Cleanup Order (${order.id})`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active');

        const pastApply = await client.post<unknown>(
            '/v1/orders/contractor/shifts/apply/',
            { shifts: [shiftId] },
            { headers: cHeaders }
        );
        telemetry.logStep(1, `Apply to past/started shift (offset=0m) -> HTTP ${pastApply.status}`);
        expect([400, 409, 422]).toContain(pastApply.status);

        await contractorsApi.deleteContractor(createdC.contractor.id);
        const orderAction = await ordersApi.cleanupOrderAsCrm(order.id);
        cleanup.clear();
        telemetry.logStep(2, `Cleanup verified: contractor deleted | order ${orderAction}`);

        await testInfo.attach('past-shift-report.json', {
            body: JSON.stringify(telemetry.buildReport(), null, 2),
            contentType: 'application/json',
        });
    });
});
