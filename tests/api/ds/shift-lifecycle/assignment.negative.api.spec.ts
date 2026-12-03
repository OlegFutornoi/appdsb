import { requireShiftApiEnv } from '@config/env.js';
import { expect, test } from '@shared/fixtures/apiTest.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

test.describe(
    'Shift Lifecycle — Assignment, Withdraw & Refuse FSM Negatives',
    {
        tag: [
            '@ds_api', // product
            '@prod', // env
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 90_000 });

        test('[API-SHIFT-009] should block withdraw after HR assign and block HR refuse after shift started working', async ({
            cleanup,
            leaseSlot,
        }, testInfo) => {
            const env = requireShiftApiEnv();
            const apiUrl = env.ADMIN_API_URL;
            const phone = env.DS_CONTRACTOR_2_PHONE;
            const otp = env.DS_CONTRACTOR_2_OTP;
            await leaseSlot('ds-contractor-3');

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
            const { token: cToken } = await new ContractorsApi().ensureContractorSession(phone, otp, cleanup);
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

            try {
                // 1. Negative: Contractor tries to withdraw AFTER HR already assigned
                const withdrawAfterAssign = await client.post<unknown>(
                    `/v1/orders/contractor/shifts/${csId}/withdraw/`,
                    { reason_id: 'AQA withdraw after assign probe' },
                    { headers: cHeaders }
                );
                const afterWithdrawAttempt = await shiftsApi.getContractorShiftDetail(cToken, csId);
                telemetry.logStep(
                    2,
                    `Withdraw after HR assign -> HTTP ${withdrawAfterAssign.status} | shift.status=${afterWithdrawAttempt.status}`
                );
                expect([400, 409, 422]).toContain(withdrawAfterAssign.status);
                assertNoServerInfoLeak(withdrawAfterAssign.data);
                expect(afterWithdrawAttempt.status).toBe('assigned');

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
                expect([200, 400, 409, 422]).toContain(refuseWhileWorking.status);
                assertNoServerInfoLeak(refuseWhileWorking.data);
                expect(afterRefuseAttempt.status).toBe('working');
            } finally {
                await testInfo.attach('assignment-negative-report.json', {
                    body: JSON.stringify(telemetry.buildReport(), null, 2),
                    contentType: 'application/json',
                });
            }
        });
    }
);
