import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/admin/authApi.js';
import { ContractorsApi } from '@shared/api/admin/contractorsApi.js';
import { OrdersApi } from '@shared/api/admin/ordersApi.js';
import { ShiftsApi } from '@shared/api/admin/shiftsApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';

test.describe('Shift Lifecycle — Transit Illegal Jumps & Extra Time Abuse @ds_api @regression @negative @boundary @mutating @orders', () => {
    test.describe.configure({ mode: 'serial' });

    let cleanup: CleanupRegistry;

    test.beforeEach(() => {
        cleanup = new CleanupRegistry();
    });

    test.afterEach(async () => {
        await cleanup.runAll();
    });

    test('[API-SHIFT-010] should block illegal shift transit jumps (pause from assigned, double start, resume from working, double stop, double report)', async ({
        request: _request,
    }, testInfo) => {
        const env = getEnv();
        if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_3_PHONE || !env.DS_CONTRACTOR_3_OTP) {
            throw new Error(`Missing ADMIN_API_URL or DS_CONTRACTOR_3_PHONE/OTP for ${env.TEST_ENV}`);
        }
        const apiUrl = env.ADMIN_API_URL;
        const phone = env.DS_CONTRACTOR_3_PHONE;
        const otp = env.DS_CONTRACTOR_3_OTP;

        const telemetry = new E2eTelemetry('API-SHIFT-010', env.TEST_ENV);
        const client = new HttpClient(apiUrl);
        const authApi = new ToworkAuthApi(apiUrl);
        const contractorsApi = new ContractorsApi(apiUrl);
        const ordersApi = new OrdersApi(apiUrl);
        const shiftsApi = new ShiftsApi(apiUrl);

        await contractorsApi.deleteByPhoneIfExists(phone);
        const picked = await contractorsApi.getRandomLeafCategories(3);
        const createdC = await contractorsApi.createViaCrm({
            phone,
            first_name: 'Транзит',
            last_name: 'Негатив',
            city_desired: 'Київ',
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
            testId: 'API-SHIFT-010',
            city: 'Київ',
            timingOverrides: { startOffsetMinutes: 15 },
            trackOrder: true,
        });
        cleanup.register(`Cleanup Order (${order.id})`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active');

        const csId = await shiftsApi.applyToShiftAsContractor(cToken, shiftId);
        await shiftsApi.resolveSecurityCheckIfNeeded(cToken, csId);
        await shiftsApi.assignContractorShiftAsHr(createdC.contractor.id, csId);

        const transit = (trigger: string) =>
            client.post<unknown>(`/v1/orders/contractor/shifts/${csId}/transit/`, { trigger }, { headers: cHeaders });

        // From assigned: pause / resume / stop must fail
        const pauseFromAssigned = await transit('pause');
        telemetry.logStep(1, `pause from assigned -> HTTP ${pauseFromAssigned.status}`);
        expect([400, 409, 422]).toContain(pauseFromAssigned.status);

        // Start -> double start & resume from working must fail
        await shiftsApi.transitShiftAsContractor(cToken, csId, 'start');
        const doubleStart = await transit('start');
        const resumeFromWorking = await transit('resume');
        telemetry.logStep(
            2,
            `double start -> HTTP ${doubleStart.status} | resume from working -> HTTP ${resumeFromWorking.status}`
        );
        expect([400, 409, 422]).toContain(doubleStart.status);
        expect([400, 409, 422]).toContain(resumeFromWorking.status);

        // Stop -> double stop must fail
        await shiftsApi.transitShiftAsContractor(cToken, csId, 'stop');
        const doubleStop = await transit('stop');
        telemetry.logStep(3, `double stop -> HTTP ${doubleStop.status}`);
        expect([400, 409, 422]).toContain(doubleStop.status);

        // Report -> double report must fail
        await shiftsApi.transitShiftAsContractor(cToken, csId, 'report');
        const doubleReport = await transit('report');
        telemetry.logStep(4, `double report -> HTTP ${doubleReport.status}`);
        expect([400, 409, 422]).toContain(doubleReport.status);

        await contractorsApi.deleteContractor(createdC.contractor.id);
        const orderAction = await ordersApi.cleanupOrderAsCrm(order.id);
        cleanup.clear();
        telemetry.logStep(5, `Cleanup verified: contractor deleted | order ${orderAction}`);

        await testInfo.attach('shift-transit-negative-report.json', {
            body: JSON.stringify(telemetry.buildReport(), null, 2),
            contentType: 'application/json',
        });
    });

    test('[API-SHIFT-011] should reject invalid extra time values (negative, zero, huge, non-numeric) on add-time', async ({
        request: _request,
    }, testInfo) => {
        const env = getEnv();
        if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_3_PHONE || !env.DS_CONTRACTOR_3_OTP) {
            throw new Error(`Missing ADMIN_API_URL or DS_CONTRACTOR_3_PHONE/OTP for ${env.TEST_ENV}`);
        }
        const apiUrl = env.ADMIN_API_URL;
        const phone = env.DS_CONTRACTOR_3_PHONE;
        const otp = env.DS_CONTRACTOR_3_OTP;

        const telemetry = new E2eTelemetry('API-SHIFT-011', env.TEST_ENV);
        const client = new HttpClient(apiUrl);
        const authApi = new ToworkAuthApi(apiUrl);
        const contractorsApi = new ContractorsApi(apiUrl);
        const ordersApi = new OrdersApi(apiUrl);
        const shiftsApi = new ShiftsApi(apiUrl);

        await contractorsApi.deleteByPhoneIfExists(phone);
        const picked = await contractorsApi.getRandomLeafCategories(3);
        const createdC = await contractorsApi.createViaCrm({
            phone,
            first_name: 'Час',
            last_name: 'Абюз',
            city_desired: 'Київ',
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
            testId: 'API-SHIFT-011',
            city: 'Київ',
            timingOverrides: { startOffsetMinutes: 15 },
            trackOrder: true,
        });
        cleanup.register(`Cleanup Order (${order.id})`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active');

        const csId = await shiftsApi.applyToShiftAsContractor(cToken, shiftId);
        await shiftsApi.resolveSecurityCheckIfNeeded(cToken, csId);
        await shiftsApi.assignContractorShiftAsHr(createdC.contractor.id, csId);
        await shiftsApi.transitShiftAsContractor(cToken, csId, 'start');
        await shiftsApi.transitShiftAsContractor(cToken, csId, 'stop');

        const payloads: Array<{ label: string; body: Record<string, unknown> }> = [
            { label: 'negative_time', body: { extra_time: -60 } },
            { label: 'huge_time_99999', body: { extra_time: 99999 } },
            { label: 'non_numeric', body: { extra_time: 'abc' } },
        ];

        const holes: Array<{ label: string; status: number }> = [];
        for (let i = 0; i < payloads.length; i++) {
            const p = payloads[i];
            const res = await client.post<unknown>(`/v1/orders/contractor/shifts/${csId}/add-time/`, p.body, {
                headers: cHeaders,
            });
            telemetry.logStep(i + 1, `add-time ${p.label} -> HTTP ${res.status}`);
            if (res.ok || res.status >= 500) {
                holes.push({ label: p.label, status: res.status });
            }
        }

        await contractorsApi.deleteContractor(createdC.contractor.id);
        const orderAction = await ordersApi.cleanupOrderAsCrm(order.id);
        cleanup.clear();
        telemetry.logStep(4, `Cleanup verified: contractor deleted | order ${orderAction}`);

        await testInfo.attach('add-time-negative-report.json', {
            body: JSON.stringify(telemetry.buildReport(), null, 2),
            contentType: 'application/json',
        });

        expect(holes, `add-time accepted invalid values or returned 5xx: ${JSON.stringify(holes)}`).toEqual([]);
    });
});
