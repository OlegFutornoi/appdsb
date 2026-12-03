import { expect, test } from '@shared/fixtures/apiTest.js';
import { faker } from '@faker-js/faker';
import { requireDsbShiftApiEnv } from '@config/env.js';
import { getShiftTestConfig } from '@config/shiftTestConfig.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { holdActiveShift } from '@shared/helpers/shiftHold.js';

test.describe('DSB Shift Rating — Rate Agreed Shift Without Prior Rating — https://redmine.eco-n-tech.co.uk/issues/23575 @dsb_api @mutating @regression @positive @orders', () => {
    test('[DSB-SHIFT-003] should allow HR to rate an agreed contractor shift that was confirmed without prior rating', async ({
        cleanup,
        leaseSlot,
    }, testInfo) => {
        const dsbEnv = requireDsbShiftApiEnv();
        await leaseSlot(`dsb-contractor-${dsbEnv.slot}`);
        const shiftCfg = getShiftTestConfig();
        test.setTimeout(Math.max(150_000, shiftCfg.workHoldSeconds * 1000 + 120_000));

        const authOverrides: ApiAuthOverrides = {
            hr: { phone: dsbEnv.hrPhone, otp: dsbEnv.hrOtp },
            agent: { email: dsbEnv.agentEmail, password: dsbEnv.agentPassword },
        };

        const telemetry = new E2eTelemetry('DSB-SHIFT-003', dsbEnv.envName);
        const authApi = new ToworkAuthApi(dsbEnv.apiUrl);
        const tenantsApi = new TenantsApi(dsbEnv.apiUrl, undefined, authOverrides);
        const ordersApi = new OrdersApi(dsbEnv.apiUrl, undefined, authOverrides);
        const shiftsApi = new ShiftsApi(dsbEnv.apiUrl, undefined, authOverrides);

        // 0. Authenticate contractor and resolve matching store specialty
        const contractorAuth = await telemetry.measure('0a.contractor_otp_login', () =>
            authApi.loginContractorWithOtp(dsbEnv.contractorPhone, dsbEnv.contractorOtp)
        );
        const contractorToken = contractorAuth.token;

        const [hrProfile, contractorCrm] = await telemetry.measure('0b.verify_store_and_contractor', () =>
            Promise.all([ordersApi.getHrProfile(), tenantsApi.getContractorByPhoneAsAgent(dsbEnv.contractorPhone)])
        );
        expect(contractorCrm.location?.id).toBe(hrProfile.company.id);
        expect(contractorCrm.categories.length).toBeGreaterThan(0);

        const matchedCategories = await telemetry.measure('0c.resolve_store_matching_specialties', () =>
            tenantsApi.resolveStoreMatchingCategories(contractorCrm.categories, hrProfile.company.id)
        );
        const pickedCategory = matchedCategories[0];
        const contractorId = contractorCrm.id;

        // 1. HR creates auto-published store order
        const { order, shiftId, schedule } = await telemetry.measure('1.hr_create_store_order', () =>
            ordersApi.createVacancyAsHr({
                categoryId: pickedCategory.id,
                categoryName: pickedCategory.name,
                testId: 'DSB-SHIFT-003',
                hourlyRate: pickedCategory.hourlyRate,
                omitAddresses: true,
                timingOverrides: shiftCfg,
                trackOrder: true,
            })
        );
        telemetry.setEntity('orderId', order.id);
        telemetry.setEntity('orderShiftId', shiftId);
        expect(order.id).toBeTruthy();
        expect(order.status).toBe('active');

        cleanup.registerIf(shiftCfg.cleanupAfterTest, `Cleanup DSB Order (${order.id})`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });

        // 2. Wait for order in contractor open feed
        const visibleInFeed = await telemetry.measure('2.poll_open_feed_visibility', () =>
            pollUntil(
                async () => {
                    const visible = await shiftsApi.isOrderVisibleInOpenFeed(contractorToken, order.id);
                    return visible ? true : null;
                },
                { timeoutMs: 20_000, intervalMs: 1500, description: `DSB Order ${order.id} visible in open feed` }
            )
        );
        expect(visibleInFeed).toBe(true);

        // 3. Contractor applies -> HR assigns
        const contractorShiftId = await telemetry.measure('3a.contractor_apply_shift', () =>
            shiftsApi.applyToShiftAsContractor(contractorToken, shiftId, order.id)
        );
        telemetry.setEntity('contractorShiftId', contractorShiftId);

        const secResolution = await telemetry.measure('3b.verify_applied_status', () =>
            shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, contractorShiftId)
        );
        expect(secResolution.detail.status).toBe('applied');

        await telemetry.measure('4.hr_confirm_application', () =>
            shiftsApi.assignContractorShiftAsHr(contractorId, contractorShiftId)
        );

        // 4. Contractor starts -> holds -> stops -> reports
        const startRes = await telemetry.measure('5a.contractor_start_shift', () =>
            shiftsApi.transitShiftAsContractor(contractorToken, contractorShiftId, 'start')
        );
        expect(startRes.status).toBe('working');

        await telemetry.measure(`5b.hold_active_shift_${shiftCfg.workHoldSeconds}s`, () =>
            holdActiveShift(shiftCfg.workHoldSeconds)
        );

        const stopRes = await telemetry.measure('5c.contractor_stop_shift', () =>
            shiftsApi.transitShiftAsContractor(contractorToken, contractorShiftId, 'stop')
        );
        expect(stopRes.status).toBe('completed');

        const reportRes = await telemetry.measure('5d.contractor_report_shift', () =>
            shiftsApi.transitShiftAsContractor(contractorToken, contractorShiftId, 'report')
        );
        expect(reportRes.status).toBe('reported');

        // 5. HR confirms shift -> agreed WITHOUT rating it first
        const expectedPaidSeconds = Math.max(
            60,
            Math.round((schedule.plannedEndUtc.getTime() - schedule.plannedStartUtc.getTime()) / 1000)
        );
        const h = Math.floor(expectedPaidSeconds / 3600);
        const m = Math.floor((expectedPaidSeconds % 3600) / 60);
        const s = expectedPaidSeconds % 60;
        const plannedNewTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;

        const agreed = await telemetry.measure('6.hr_confirm_shift_agreed_without_rating', () =>
            shiftsApi.confirmShiftAsHr(contractorShiftId, 'agreed', plannedNewTime)
        );
        expect(agreed.status).toBe('agreed');
        expect(agreed.control_rating ?? null).toBeNull();
        telemetry.logStep(
            6,
            `Confirmed without rating: contractorShiftId=${contractorShiftId} | orderShiftId=${shiftId} | orderId=${order.id} | status=${agreed.status} | control_rating=null`
        );

        // 6. HR attempts to rate the already-agreed shift via /shift-rating/.../rate/ (Redmine #23575)
        const randomRating = faker.number.int({ min: 1, max: 5 });
        const ratingComment = `AQATEST DSB-SHIFT-003 post-agreed rating ${randomRating}/5`;

        try {
            const rated = await telemetry.measure('7.hr_rate_agreed_shift', () =>
                shiftsApi.rateShiftViaShiftRatingAsHr(contractorShiftId, randomRating, ratingComment)
            );
            expect(rated.status).toBe('agreed');
            expect(rated.control_rating).toBe(randomRating);
            expect(rated.control_comment).toBe(ratingComment);
        } finally {
            await ordersApi.cleanupOrderIfEnabled(order.id, shiftCfg.cleanupAfterTest, () => cleanup.clear());
            await testInfo.attach('e2e-telemetry-report.json', {
                body: JSON.stringify(telemetry.buildReport(), null, 2),
                contentType: 'application/json',
            });
        }
    });
});
