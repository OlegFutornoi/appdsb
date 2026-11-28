import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/admin/authApi.js';
import { ContractorsApi } from '@shared/api/admin/contractorsApi.js';
import { OrdersApi } from '@shared/api/admin/ordersApi.js';
import { ShiftsApi } from '@shared/api/admin/shiftsApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';

test.describe('Shift Lifecycle — Assignment, Withdraw & Refuse FSM Negatives @ds_api @regression @negative @mutating @orders', () => {
    let cleanup: CleanupRegistry;

    test.beforeEach(() => {
        cleanup = new CleanupRegistry();
    });

    test.afterEach(async () => {
        await cleanup.runAll();
    });

    test('[API-SHIFT-009] should block withdraw after HR assign and block HR refuse after shift started working', async ({
        request: _request,
    }, testInfo) => {
        const env = getEnv();
        if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_3_PHONE || !env.DS_CONTRACTOR_3_OTP) {
            throw new Error(`Missing ADMIN_API_URL or DS_CONTRACTOR_3_PHONE/OTP for ${env.TEST_ENV}`);
        }
        const apiUrl = env.ADMIN_API_URL;
        const phone = env.DS_CONTRACTOR_3_PHONE;
        const otp = env.DS_CONTRACTOR_3_OTP;

        const telemetry = new E2eTelemetry('API-SHIFT-009', env.TEST_ENV);
        const client = new HttpClient(apiUrl);
        const authApi = new ToworkAuthApi(apiUrl);
        const contractorsApi = new ContractorsApi(apiUrl);
        const ordersApi = new OrdersApi(apiUrl);
        const shiftsApi = new ShiftsApi(apiUrl);
        const hrHeaders = await authApi.createHrAuthManager().getAuthHeader();

        await contractorsApi.deleteByPhoneIfExists(phone);
        const picked = await contractorsApi.getRandomLeafCategories(3);
        const createdC = await contractorsApi.createViaCrm({
            phone,
            first_name: 'Відмова',
            last_name: 'Тест',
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
            testId: 'API-SHIFT-009',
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
        telemetry.logStep(1, `Assigned shift csId=${csId}`);

        // 1. Negative: Contractor tries to withdraw AFTER HR already assigned
        const withdrawAfterAssign = await client.post<unknown>(
            `/v1/orders/contractor/shifts/${csId}/withdraw/`,
            { reason_id: '00000000-0000-0000-0000-000000000000' },
            { headers: cHeaders }
        );
        telemetry.logStep(2, `Withdraw after HR assign -> HTTP ${withdrawAfterAssign.status}`);
        expect([400, 404, 409, 422]).toContain(withdrawAfterAssign.status);

        // 2. Start shift -> Negative: HR tries to refuse contractor AFTER shift already started working
        await shiftsApi.transitShiftAsContractor(cToken, csId, 'start');
        const refuseWhileWorking = await client.patch<unknown>(
            `/v1/orders/open-shift/${createdC.contractor.id}/open/`,
            { assign: [], refuse: [csId] },
            { headers: hrHeaders }
        );
        const afterRefuseAttempt = await shiftsApi.getContractorShiftDetail(cToken, csId);
        telemetry.logStep(
            3,
            `HR refuse while working -> HTTP ${refuseWhileWorking.status} | shift.status=${afterRefuseAttempt.status}`
        );
        expect(refuseWhileWorking.status).toBeLessThan(500);
        expect(afterRefuseAttempt.status).toBe('working');

        await contractorsApi.deleteContractor(createdC.contractor.id);
        const orderAction = await ordersApi.cleanupOrderAsCrm(order.id);
        cleanup.clear();
        telemetry.logStep(4, `Cleanup verified: contractor deleted | order ${orderAction}`);

        await testInfo.attach('assignment-negative-report.json', {
            body: JSON.stringify(telemetry.buildReport(), null, 2),
            contentType: 'application/json',
        });
    });
});
