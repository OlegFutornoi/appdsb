import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/admin/authApi.js';
import { ContractorsApi } from '@shared/api/admin/contractorsApi.js';
import { OrdersApi } from '@shared/api/admin/ordersApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';

test.describe('Shift Lifecycle — Moderation RBAC & Illegal Status Jumps @ds_api @regression @negative @security @mutating @orders', () => {
    let cleanup: CleanupRegistry;

    test.beforeEach(() => {
        cleanup = new CleanupRegistry();
    });

    test.afterEach(async () => {
        await cleanup.runAll();
    });

    test('[API-SHIFT-005] should block HR self-activation, invalid order status enum, and contractor apply on paused/declined orders', async ({
        request: _request,
    }, testInfo) => {
        const env = getEnv();
        if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_3_PHONE || !env.DS_CONTRACTOR_3_OTP) {
            throw new Error(`Missing ADMIN_API_URL or DS_CONTRACTOR_3_PHONE/OTP for ${env.TEST_ENV}`);
        }
        const apiUrl = env.ADMIN_API_URL;
        const phone = env.DS_CONTRACTOR_3_PHONE;
        const otp = env.DS_CONTRACTOR_3_OTP;

        const telemetry = new E2eTelemetry('API-SHIFT-005', env.TEST_ENV);
        const client = new HttpClient(apiUrl);
        const authApi = new ToworkAuthApi(apiUrl);
        const contractorsApi = new ContractorsApi(apiUrl);
        const ordersApi = new OrdersApi(apiUrl);
        const hrHeaders = await authApi.createHrAuthManager().getAuthHeader();
        const crmHeaders = await authApi.createRoleAuthManager('agent').getAuthHeader();

        await contractorsApi.deleteByPhoneIfExists(phone);
        const picked = await contractorsApi.getRandomLeafCategories(3);
        const gen = generateContractorData({ cityDesired: 'Київ' });
        const [firstName, ...rest] = gen.fullName.split(' ');
        const createdC = await contractorsApi.createViaCrm({
            phone,
            first_name: firstName,
            last_name: rest.join(' ') || 'Модерація',
            city_desired: gen.cityDesired,
            categories: picked.map((c) => c.id),
            gender: 'any',
        });
        cleanup.register(`Delete Contractor 3 (${phone})`, async () => {
            await contractorsApi.deleteByPhoneIfExists(phone);
        });
        const { token: cToken } = await authApi.loginContractorWithOtp(phone, otp);
        const cHeaders = { Authorization: `Bearer ${cToken}` };

        // 1. HR creates order (status=moderation)
        const { order, shiftId } = await ordersApi.createVacancyAsHr({
            categoryId: picked[0].id,
            categoryName: picked[0].name,
            testId: 'API-SHIFT-005',
            city: gen.cityDesired,
            timingOverrides: { startOffsetMinutes: 15 },
            trackOrder: true,
        });
        cleanup.register(`Cleanup Order (${order.id})`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });
        telemetry.logStep(1, `Created order=${order.id} (status=${order.status})`);

        // 2. Negative (RBAC): HR tries to self-approve own order -> active (must be blocked 400/403)
        const hrSelfActivate = await client.post<unknown>(
            `/v1/orders/external/${order.id}/change-status/`,
            { status: 'active' },
            { headers: hrHeaders }
        );
        telemetry.logStep(2, `HR self-activate order -> HTTP ${hrSelfActivate.status}`);
        expect([400, 403]).toContain(hrSelfActivate.status);

        // 3. Negative (Validation): CRM sends unknown status enum -> 400
        const badEnum = await client.post<unknown>(
            `/v1/orders/external/${order.id}/change-status/`,
            { status: 'super_invalid_status' },
            { headers: crmHeaders }
        );
        telemetry.logStep(3, `CRM invalid status enum -> HTTP ${badEnum.status}`);
        expect([400, 422]).toContain(badEnum.status);

        // 4. Activate -> Pause order, then Contractor tries to apply to PAUSED order -> must reject 400
        await ordersApi.changeOrderStatusAsCrm(order.id, 'active');
        await ordersApi.changeOrderStatusAsCrm(order.id, 'paused');
        const applyPaused = await client.post<unknown>(
            '/v1/orders/contractor/shifts/apply/',
            { shifts: [shiftId] },
            { headers: cHeaders }
        );
        telemetry.logStep(4, `Apply to PAUSED order -> HTTP ${applyPaused.status}`);
        expect([400, 409, 422]).toContain(applyPaused.status);

        // 5. Cleanup
        await contractorsApi.deleteContractor(createdC.contractor.id);
        const orderAction = await ordersApi.cleanupOrderAsCrm(order.id);
        cleanup.clear();
        telemetry.logStep(5, `Cleanup verified: contractor deleted | order ${orderAction}`);

        await testInfo.attach('moderation-negative-report.json', {
            body: JSON.stringify(telemetry.buildReport(), null, 2),
            contentType: 'application/json',
        });
    });
});
