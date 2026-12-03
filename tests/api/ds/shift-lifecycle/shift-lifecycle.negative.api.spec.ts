import { expect, test } from '@shared/fixtures/apiTest.js';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';

function requireEnvVars(): { apiUrl: string; phone: string; otp: string; envName: string } {
    const env = getEnv();
    // Dedicated Contractor 3 phone avoids parallel worker collision with [API-SHIFT-001] (Contractor 2)
    if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_1_PHONE || !env.DS_CONTRACTOR_1_OTP) {
        throw new Error(`Missing ADMIN_API_URL, DS_CONTRACTOR_1_PHONE, or DS_CONTRACTOR_1_OTP for ${env.TEST_ENV}`);
    }
    return {
        apiUrl: env.ADMIN_API_URL,
        phone: env.DS_CONTRACTOR_1_PHONE,
        otp: env.DS_CONTRACTOR_1_OTP,
        envName: env.TEST_ENV,
    };
}

test.describe(
    'Shift Lifecycle — Negative & FSM Guardrails',
    {
        tag: [
            '@ds_api', // product
            '@prod', // env
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-SHIFT-002] should block contractor apply on unmoderated order, duplicate apply, out-of-order FSM transitions, and unauthorized RBAC calls', async ({
            cleanup,
            leaseSlot,
        }, testInfo) => {
            await leaseSlot('ds-contractor-3');
            test.setTimeout(120_000);

            const { apiUrl, phone, otp, envName } = requireEnvVars();
            const telemetry = new E2eTelemetry('API-SHIFT-002', envName);
            const client = new HttpClient(apiUrl);
            const authApi = new ToworkAuthApi(apiUrl);
            const contractorsApi = new ContractorsApi(apiUrl);
            const ordersApi = new OrdersApi(apiUrl);
            const shiftsApi = new ShiftsApi(apiUrl);
            const hrAuth = authApi.createHrAuthManager();

            // Setup fresh Contractor 2 with 3 real specializations + always cleanup both contractor & order
            await contractorsApi.deleteByPhoneIfExists(phone);
            const pickedCategories = await contractorsApi.getRandomLeafCategories(3);
            const category = pickedCategories[0];
            const generated = generateContractorData({ cityDesired: 'Київ' });
            const [firstName, ...restName] = generated.fullName.split(' ');
            const lastName = restName.join(' ') || 'Негатив';

            const created = await contractorsApi.createViaCrm({
                phone,
                first_name: firstName,
                last_name: lastName,
                city_desired: generated.cityDesired,
                categories: pickedCategories.map((c) => c.id),
                gender: 'any',
            });
            const contractorId = created.contractor.id;
            cleanup.register(`Delete Contractor 2 (${phone})`, async () => {
                await contractorsApi.deleteByPhoneIfExists(phone);
            });

            const { token: contractorToken } = await new ContractorsApi().ensureContractorSession(phone, otp, cleanup);
            const contractorHeaders = { Authorization: `Bearer ${contractorToken}` };
            const hrHeaders = await hrAuth.getAuthHeader();

            // 1. Create unmoderated vacancy (status=moderation)
            const { order, shiftId } = await ordersApi.createVacancyAsHr({
                categoryId: category.id,
                categoryName: category.name,
                testId: 'API-SHIFT-NEG-001',
                city: generated.cityDesired,
                hourlyRate: '200',
                timingOverrides: { startOffsetMinutes: 10 },
                trackOrder: true,
            });
            cleanup.register(`Cleanup Order (${order.id})`, async () => {
                await ordersApi.cleanupOrderAsCrm(order.id);
            });
            telemetry.logStep(1, `Created unmoderated order=${order.id} (status=${order.status})`);

            // 2. Negative: Contractor tries to apply while order is still in moderation
            const applyUnmod = await client.post<unknown>(
                '/v1/orders/contractor/shifts/apply/',
                { shifts: [shiftId] },
                { headers: contractorHeaders }
            );
            telemetry.logStep(2, `Apply to unmoderated order -> HTTP ${applyUnmod.status}`);
            expect([400, 409, 422]).toContain(applyUnmod.status);

            // 3. Moderate order -> active, then apply legitimately
            await ordersApi.changeOrderStatusAsCrm(order.id, 'active');
            const contractorShiftId = await shiftsApi.applyToShiftAsContractor(contractorToken, shiftId);
            await shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, contractorShiftId);
            telemetry.logStep(3, `Moderated active & applied -> contractorShiftId=${contractorShiftId}`);

            // 4. Negative: Duplicate apply to the exact same shift must be rejected (400/409/422)
            const dupApply = await client.post<unknown>(
                '/v1/orders/contractor/shifts/apply/',
                { shifts: [shiftId] },
                { headers: contractorHeaders }
            );
            telemetry.logStep(4, `Duplicate apply -> HTTP ${dupApply.status}`);
            expect([400, 409, 422]).toContain(dupApply.status);

            // 5. Negative: Contractor tries to START shift before HR assigns it (state=applied)
            const startBeforeAssign = await client.post<unknown>(
                `/v1/orders/contractor/shifts/${contractorShiftId}/transit/`,
                { trigger: 'start' },
                { headers: contractorHeaders }
            );
            telemetry.logStep(5, `Start before HR assign -> HTTP ${startBeforeAssign.status}`);
            expect([400, 409, 422]).toContain(startBeforeAssign.status);

            // 6. Negative: HR tries to AGREE shift before contractor even started/reported it
            const agreeEarly = await client.post<unknown>(
                `/v1/users/contact-person/orders/contractor-shift/${contractorShiftId}/status/`,
                { status: 'agreed' },
                { headers: hrHeaders }
            );
            telemetry.logStep(6, `HR agree before report -> HTTP ${agreeEarly.status}`);
            expect([400, 409, 422]).toContain(agreeEarly.status);

            // 7. Assign & start shift, then Negative: Contractor tries to REPORT before STOP
            await shiftsApi.assignContractorShiftAsHr(contractorId, contractorShiftId);
            await shiftsApi.transitShiftAsContractor(contractorToken, contractorShiftId, 'start');
            const reportWhileWorking = await client.post<unknown>(
                `/v1/orders/contractor/shifts/${contractorShiftId}/transit/`,
                { trigger: 'report' },
                { headers: contractorHeaders }
            );
            telemetry.logStep(7, `Report while working (before stop) -> HTTP ${reportWhileWorking.status}`);
            expect([400, 409, 422]).toContain(reportWhileWorking.status);

            // 8. Negative (Security/RBAC): Contractor tries to approve own shift via HR endpoint -> 403
            const contractorCallsHrAgree = await client.post<unknown>(
                `/v1/users/contact-person/orders/contractor-shift/${contractorShiftId}/status/`,
                { status: 'agreed' },
                { headers: contractorHeaders }
            );
            telemetry.logStep(
                8,
                `Contractor calls HR agree endpoint (RBAC/IDOR) -> HTTP ${contractorCallsHrAgree.status}`
            );
            expect([401, 403]).toContain(contractorCallsHrAgree.status);

            // 9. Negative (Security/RBAC): Contractor tries to moderate order via CRM endpoint -> 403
            const contractorModerates = await client.post<unknown>(
                `/v1/orders/external/${order.id}/change-status/`,
                { status: 'archived' },
                { headers: contractorHeaders }
            );
            telemetry.logStep(
                9,
                `Contractor calls CRM moderation endpoint (RBAC) -> HTTP ${contractorModerates.status}`
            );
            expect([401, 403]).toContain(contractorModerates.status);

            // 10. Verified Cleanup (always clean in negative tests; clear registry to avoid double cleanup in afterEach)
            await contractorsApi.deleteContractor(contractorId);
            const orderAction = await ordersApi.cleanupOrderAsCrm(order.id);
            cleanup.clear();
            telemetry.logStep(10, `Cleanup verified: contractor deleted | order ${orderAction}`);

            const report = telemetry.buildReport();
            await testInfo.attach('negative-telemetry-report.json', {
                body: JSON.stringify(report, null, 2),
                contentType: 'application/json',
            });
        });
    }
);
