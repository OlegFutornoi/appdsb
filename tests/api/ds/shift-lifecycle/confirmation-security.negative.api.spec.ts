import { expect, test } from '@shared/fixtures/apiTest.js';
import { requireDualContractorApiEnv, requireShiftApiEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

test.describe(
    'Shift Lifecycle — Confirmation Immutability, BOLA/IDOR & Rating BVA',
    {
        tag: [
            '@ds_api', // product
            '@prod', // env
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@boundary', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 90_000 });

        test('[API-SHIFT-012] should enforce post-confirmation immutability (double agreed, agreed -> compliance, invalid rating BVA)', async ({
            cleanup,
            leaseSlot,
        }, testInfo) => {
            await leaseSlot('ds-contractor-3');
            const env = requireShiftApiEnv();
            const apiUrl = env.ADMIN_API_URL;
            const phone = env.DS_CONTRACTOR_2_PHONE;
            const otp = env.DS_CONTRACTOR_2_OTP;

            const telemetry = new E2eTelemetry('API-SHIFT-012', env.TEST_ENV);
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
                first_name: 'Фінал',
                last_name: 'Імутабельність',
                city_desired: 'Київ',
                categories: picked.map((c) => c.id),
                gender: 'any',
            });
            cleanup.register(`Delete Contractor 3 (${phone})`, async () => {
                await contractorsApi.deleteByPhoneIfExists(phone);
            });
            const { token: cToken } = await new ContractorsApi().ensureContractorSession(phone, otp, cleanup);

            const { order, shiftId } = await ordersApi.createVacancyAsHr({
                categoryId: picked[0].id,
                categoryName: picked[0].name,
                testId: 'API-SHIFT-012',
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
            await shiftsApi.transitShiftAsContractor(cToken, csId, 'report');
            await shiftsApi.confirmShiftAsHr(csId, 'agreed');
            telemetry.logStep(1, `Shift reached agreed: csId=${csId}`);

            // 1. Negative: Double agreed
            const doubleAgreed = await client.post<unknown>(
                `/v1/users/contact-person/orders/contractor-shift/${csId}/status/`,
                { status: 'agreed' },
                { headers: hrHeaders }
            );
            telemetry.logStep(2, `Double agreed -> HTTP ${doubleAgreed.status}`);

            // 2. Negative: Switch agreed -> compliance
            const switchToCompliance = await client.post<unknown>(
                `/v1/users/contact-person/orders/contractor-shift/${csId}/status/`,
                { status: 'compliance' },
                { headers: hrHeaders }
            );
            telemetry.logStep(3, `agreed -> compliance -> HTTP ${switchToCompliance.status}`);

            // 3. Negative: Rating out-of-bounds (-1, 6, "abc") using real contract field `control_rating`
            const badRateLow = await client.post<unknown>(
                `/v1/users/contact-person/orders/contractor-shift/${csId}/rate/`,
                { control_rating: -1 },
                { headers: hrHeaders }
            );
            const badRateHigh = await client.post<unknown>(
                `/v1/users/contact-person/orders/contractor-shift/${csId}/rate/`,
                { control_rating: 6 },
                { headers: hrHeaders }
            );
            const badRateStr = await client.post<unknown>(
                `/v1/users/contact-person/orders/contractor-shift/${csId}/rate/`,
                { control_rating: 'abc' },
                { headers: hrHeaders }
            );
            telemetry.logStep(
                4,
                `Invalid ratings -> control_rating=-1: HTTP ${badRateLow.status} | control_rating=6: HTTP ${badRateHigh.status} | control_rating="abc": HTTP ${badRateStr.status}`
            );

            expect([400, 409, 422]).toContain(doubleAgreed.status);
            expect([400, 409, 422]).toContain(switchToCompliance.status);
            expect([400, 422]).toContain(badRateLow.status);
            expect([400, 422]).toContain(badRateHigh.status);
            expect([400, 422]).toContain(badRateStr.status);
            assertNoServerInfoLeak(badRateLow.data);
            assertNoServerInfoLeak(badRateHigh.data);
            assertNoServerInfoLeak(badRateStr.data);

            await contractorsApi.deleteContractor(createdC.contractor.id);
            const orderAction = await ordersApi.cleanupOrderAsCrm(order.id);
            cleanup.clear();
            telemetry.logStep(5, `Cleanup verified: contractor deleted | order ${orderAction}`);

            await testInfo.attach('confirmation-immutability-report.json', {
                body: JSON.stringify(telemetry.buildReport(), null, 2),
                contentType: 'application/json',
            });
        });

        test('[API-SHIFT-013] should block cross-contractor BOLA/IDOR (Contractor 3 cannot read, start, or withdraw Contractor 2 shift)', async ({
            cleanup,
            leaseSlot,
        }, testInfo) => {
            await leaseSlot('ds-contractor-2');
            await leaseSlot('ds-contractor-3');
            const env = requireDualContractorApiEnv();
            const apiUrl = env.ADMIN_API_URL;
            const telemetry = new E2eTelemetry('API-SHIFT-013', env.TEST_ENV);
            const client = new HttpClient(apiUrl);
            const authApi = new ToworkAuthApi(apiUrl);
            const contractorsApi = new ContractorsApi(apiUrl);
            const ordersApi = new OrdersApi(apiUrl);
            const shiftsApi = new ShiftsApi(apiUrl);

            const picked = await contractorsApi.getRandomLeafCategories(3);
            const categoryIds = picked.map((c) => c.id);

            await contractorsApi.deleteByPhoneIfExists(env.DS_CONTRACTOR_2_PHONE);
            await contractorsApi.deleteByPhoneIfExists(env.DS_CONTRACTOR_1_PHONE);

            const c2 = await contractorsApi.createViaCrm({
                phone: env.DS_CONTRACTOR_2_PHONE,
                first_name: 'Власник',
                last_name: 'Зміни',
                city_desired: 'Київ',
                categories: categoryIds,
                gender: 'any',
            });
            cleanup.register('Delete Contractor 2', async () => {
                await contractorsApi.deleteByPhoneIfExists(env.DS_CONTRACTOR_2_PHONE!);
            });

            const c3 = await contractorsApi.createViaCrm({
                phone: env.DS_CONTRACTOR_1_PHONE,
                first_name: 'Чужий',
                last_name: 'Контрактор',
                city_desired: 'Київ',
                categories: categoryIds,
                gender: 'any',
            });
            cleanup.register('Delete Contractor 3', async () => {
                await contractorsApi.deleteByPhoneIfExists(env.DS_CONTRACTOR_1_PHONE!);
            });

            const { token: t2 } = await authApi.loginContractorWithOtp(
                env.DS_CONTRACTOR_2_PHONE,
                env.DS_CONTRACTOR_2_OTP
            );
            const { token: t3 } = await authApi.loginContractorWithOtp(
                env.DS_CONTRACTOR_1_PHONE,
                env.DS_CONTRACTOR_1_OTP
            );
            const c3Headers = { Authorization: `Bearer ${t3}` };

            const { order, shiftId } = await ordersApi.createVacancyAsHr({
                categoryId: picked[0].id,
                categoryName: picked[0].name,
                testId: 'API-SHIFT-013',
                city: 'Київ',
                timingOverrides: { startOffsetMinutes: 15 },
                trackOrder: true,
            });
            cleanup.register(`Cleanup Order (${order.id})`, async () => {
                await ordersApi.cleanupOrderAsCrm(order.id);
            });
            await ordersApi.changeOrderStatusAsCrm(order.id, 'active');

            const c2ShiftId = await shiftsApi.applyToShiftAsContractor(t2, shiftId);
            await shiftsApi.resolveSecurityCheckIfNeeded(t2, c2ShiftId);
            await shiftsApi.assignContractorShiftAsHr(c2.contractor.id, c2ShiftId);
            telemetry.logStep(1, `Contractor 2 assigned shift=${c2ShiftId}`);

            // BOLA attacks from Contractor 3 against Contractor 2's shift
            const bolaGet = await client.get<unknown>(`/v1/orders/contractor/shifts/${c2ShiftId}/`, {
                headers: c3Headers,
            });
            const bolaStart = await client.post<unknown>(
                `/v1/orders/contractor/shifts/${c2ShiftId}/transit/`,
                { trigger: 'start' },
                { headers: c3Headers }
            );
            const bolaWithdraw = await client.post<unknown>(
                `/v1/orders/contractor/shifts/${c2ShiftId}/withdraw/`,
                { reason_id: '00000000-0000-0000-0000-000000000000' },
                { headers: c3Headers }
            );

            telemetry.logStep(
                2,
                `BOLA from Contractor 3 -> GET=${bolaGet.status} | transit:start=${bolaStart.status} | withdraw=${bolaWithdraw.status}`
            );

            expect([403, 404]).toContain(bolaGet.status);
            expect([403, 404]).toContain(bolaStart.status);
            expect([403, 404]).toContain(bolaWithdraw.status);
            assertNoServerInfoLeak(bolaGet.data);
            assertNoServerInfoLeak(bolaStart.data);
            assertNoServerInfoLeak(bolaWithdraw.data);

            await contractorsApi.deleteContractor(c2.contractor.id);
            await contractorsApi.deleteContractor(c3.contractor.id);
            const orderAction = await ordersApi.cleanupOrderAsCrm(order.id);
            cleanup.clear();
            telemetry.logStep(3, `Cleanup verified: both contractors deleted | order ${orderAction}`);

            await testInfo.attach('bola-security-report.json', {
                body: JSON.stringify(telemetry.buildReport(), null, 2),
                contentType: 'application/json',
            });
        });
    }
);
