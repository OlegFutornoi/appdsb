import { expect, test } from '@shared/fixtures/apiTest.js';
import { faker } from '@faker-js/faker';
import { requireDsbPartnerBarcodeApiEnv } from '@config/env.js';
import { getShiftTestConfig } from '@config/shiftTestConfig.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/admin/authApi.js';
import { OrdersApi } from '@shared/api/admin/ordersApi.js';
import { PartnerPermitsApi } from '@shared/api/admin/partnerPermitsApi.js';
import { ShiftsApi } from '@shared/api/admin/shiftsApi.js';
import { TenantsApi } from '@shared/api/admin/tenantsApi.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { holdActiveShift } from '@shared/helpers/shiftHold.js';

const ALLOWED_EXTERNAL_VACANCIES = ['Приймальник товарів', 'Вантажник (денна / нічна зміна)', 'Двірник'];

/** Use the permit clock anchor when it is >30 min away from now, otherwise the current time. */
function pickEccStartedAt(deltaMin: number, anchorIso: string, now: Date): string {
    return deltaMin > 30 ? anchorIso : now.toISOString();
}

test.describe('DSB External Store Shift Lifecycle — Location Work Permit & Partner ECC Barcode Scan @dsb_api @regression @positive @mutating @orders', () => {
    test('[DSB-SHIFT-002] should complete non-home store shift via Location Work Permit barcode confirm and Partner ECC start/complete events', async ({
        cleanup,
        leaseSlot,
    }, testInfo) => {
        const dsbEnv = requireDsbPartnerBarcodeApiEnv();
        await leaseSlot(`dsb-contractor-${dsbEnv.slot}`);
        const shiftCfg = getShiftTestConfig({
            durationHours: process.env.SHIFT_DURATION_HOURS ? undefined : 5,
        });
        test.setTimeout(Math.max(150_000, shiftCfg.workHoldSeconds * 1000 + 120_000));

        const authOverrides: ApiAuthOverrides = {
            hr: { phone: dsbEnv.hrPhone, otp: dsbEnv.hrOtp },
            agent: { email: dsbEnv.agentEmail, password: dsbEnv.agentPassword },
        };

        const telemetry = new E2eTelemetry('DSB-SHIFT-002', dsbEnv.envName);
        const authApi = new ToworkAuthApi(dsbEnv.apiUrl);
        const tenantsApi = new TenantsApi(dsbEnv.apiUrl, undefined, authOverrides);
        const ordersApi = new OrdersApi(dsbEnv.apiUrl, undefined, authOverrides);
        const shiftsApi = new ShiftsApi(dsbEnv.apiUrl, undefined, authOverrides);
        const partnerApi = new PartnerPermitsApi(dsbEnv.apiUrl, dsbEnv.partnerApiKey);

        // 1. Authenticate Contractor 3 or 4 + verify non-home destination store & allowed vacancies
        const contractorAuth = await telemetry.measure('1a.contractor_otp_login', () =>
            authApi.loginContractorWithOtp(dsbEnv.contractorPhone, dsbEnv.contractorOtp)
        );
        const contractorToken = contractorAuth.token;

        const [hrTenants, contractorTenants, hrProfile, contractorCrm, profileBefore] = await telemetry.measure(
            '1b.verify_tenant_non_home_store_and_specialties',
            () =>
                Promise.all([
                    tenantsApi.listHrTenants(),
                    tenantsApi.listTenantsForToken(contractorToken),
                    ordersApi.getHrProfile(),
                    tenantsApi.getContractorByPhoneAsAgent(dsbEnv.contractorPhone),
                    authApi.getContractorProfile(contractorToken),
                ])
        );

        const hrCurrentTenant = hrTenants.find((t) => t.is_current);
        const contractorCurrentTenant = contractorTenants.find((t) => t.is_current);
        expect(hrCurrentTenant, 'HR must have an active current tenant').toBeTruthy();
        expect(contractorCurrentTenant?.id).toBe(hrCurrentTenant?.id);

        // Destination store must be non-home for contractor and have external_shift_control enabled
        expect(hrProfile.company.external_shift_control).toBe(true);
        expect(hrProfile.company.hr_moderation).toBe(false);
        expect(hrProfile.company.auto_publish).toBe(true);
        expect(contractorCrm.location?.id, 'Contractor must have a home store').toBeTruthy();
        expect(
            contractorCrm.location?.id,
            'Destination store MUST differ from contractor home store to trigger Location Work Permit'
        ).not.toBe(hrProfile.company.id);

        const matchedCategories = await telemetry.measure(
            '1c.resolve_allowed_external_vacancies',
            () =>
                tenantsApi.resolveStoreMatchingCategories(
                    contractorCrm.categories,
                    hrProfile.company.id,
                    '200',
                    ALLOWED_EXTERNAL_VACANCIES
                ),
            (cats) => ({ notes: { matched: cats.map((c) => c.name) } })
        );
        const pickedCategory = faker.helpers.arrayElement(matchedCategories);
        const contractorId = contractorCrm.id;

        telemetry.setEntity('tenant', hrCurrentTenant);
        telemetry.setEntity('destinationStore', hrProfile.company);
        telemetry.setEntity('contractorHomeStore', contractorCrm.location);
        telemetry.setEntity('contractorId', contractorId);
        telemetry.setEntity('pickedCategory', pickedCategory);
        telemetry.setEntity('shiftTimingConfig', shiftCfg);

        telemetry.logStep(
            1,
            `Tenant="${hrCurrentTenant?.name}" | Home="${contractorCrm.location?.name}" -> Dest="${hrProfile.company.name}" (ext_control=true) | Contractor[slot=${dsbEnv.slot}]=${contractorId} (${dsbEnv.contractorPhone}) | Vacancy="${pickedCategory.name}" (rate=${pickedCategory.hourlyRate})`
        );

        // 2. Destination store HR creates order (auto-published active, external_shift_control=true)
        const { order, shiftId, schedule } = await telemetry.measure(
            '2.hr_create_external_store_order',
            () =>
                ordersApi.createVacancyAsHr({
                    categoryId: pickedCategory.id,
                    categoryName: pickedCategory.name,
                    testId: 'DSB-SHIFT-002',
                    hourlyRate: pickedCategory.hourlyRate,
                    omitAddresses: true,
                    timingOverrides: shiftCfg,
                    trackOrder: true,
                }),
            (r) => ({
                status: r.order.status,
                notes: { orderId: r.order.id, shiftId: r.shiftId, schedule: r.schedule },
            })
        );
        telemetry.setEntity('orderId', order.id);
        telemetry.setEntity('orderShiftId', shiftId);
        expect(order.status).toBe('active');

        cleanup.registerIf(shiftCfg.cleanupAfterTest, `Cleanup DSB External Order (${order.id})`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });

        const visibleInFeed = await telemetry.measure('2b.poll_open_feed_visibility', () =>
            pollUntil(
                async () => ((await shiftsApi.isOrderVisibleInOpenFeed(contractorToken, order.id)) ? true : null),
                { timeoutMs: 20_000, intervalMs: 1500, description: `DSB external order ${order.id} visible in feed` }
            )
        );
        expect(visibleInFeed).toBe(true);
        telemetry.logStep(
            2,
            `Destination order auto-published: id=${order.id} | name="${order.name}" | shift=${schedule.startTime}-${schedule.endTime} | visibleInFeed=true`
        );

        // 3. Contractor applies & destination HR assigns -> triggers LocationWorkPermit (status: "new")
        const contractorShiftId = await telemetry.measure(
            '3a.contractor_apply_shift',
            () => shiftsApi.applyToShiftAsContractor(contractorToken, shiftId, order.id),
            (id) => ({ notes: { contractorShiftId: id } })
        );
        telemetry.setEntity('contractorShiftId', contractorShiftId);

        const secResolution = await shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, contractorShiftId);
        expect(secResolution.detail.status).toBe('applied');

        await telemetry.measure('3b.hr_assign_contractor_shift', () =>
            shiftsApi.assignContractorShiftAsHr(contractorId, contractorShiftId)
        );
        const afterAssign = await shiftsApi.getContractorShiftDetail(contractorToken, contractorShiftId);
        expect(afterAssign.status).toBe('assigned');
        telemetry.logStep(3, `Contractor applied & HR assigned: contractorShiftId=${contractorShiftId} -> assigned`);

        // 4. Partner ECC discovers LocationWorkPermit -> claim (pending) -> confirm with 13-digit barcode
        const openPermit = await telemetry.measure(
            '4a.partner_wait_for_permit',
            () =>
                partnerApi.waitForPermit({
                    contractorId,
                    contractorPhone: dsbEnv.contractorPhone,
                    orderId: order.id,
                    contractorShiftId,
                    destinationClientId: hrProfile.company.id,
                }),
            (p) => ({ status: p.status, notes: { permitId: p.id } })
        );
        telemetry.setEntity('permitId', openPermit.id);

        const claimedPermit = await telemetry.measure(
            '4b.partner_claim_permit',
            () => partnerApi.claimPermit(openPermit.id),
            (p) => ({ status: p.status })
        );
        expect(claimedPermit.status).toBe('pending');

        const barcode = faker.string.numeric(13);
        const confirmedPermit = await telemetry.measure(
            '4c.partner_confirm_permit_with_barcode',
            () => partnerApi.confirmPermit(openPermit.id, barcode),
            (p) => ({ status: p.status, notes: { transferCode: p.transfer_code } })
        );
        expect(confirmedPermit.status).toBe('confirmed');
        expect(confirmedPermit.transfer_code).toBe(barcode);
        telemetry.setEntity('transferCode', barcode);

        // Load exact shift clock (date_start / date_end) from permit or order
        const permitDetail = await partnerApi.getPermit(confirmedPermit.id);
        const shiftClockStart = permitDetail.shifts?.[0]?.date_start ?? order.shifts?.[0]?.date_start;
        const shiftClockEnd = permitDetail.shifts?.[0]?.date_end ?? order.shifts?.[0]?.date_end;
        expect(shiftClockStart, 'Shift date_start must be available for ECC shift-events').toBeTruthy();
        expect(shiftClockEnd, 'Shift date_end must be available for ECC shift-events').toBeTruthy();

        telemetry.logStep(
            4,
            `Partner ECC permit confirmed: permitId=${confirmedPermit.id} | barcode=${barcode} | clock=${shiftClockStart} -> ${shiftClockEnd}`
        );

        // 5. Partner ECC barcode scan START (in_progress -> working) & COMPLETE (completed -> reported)
        // Follow exact Partner ECC Postman 05.1 / 05.4 clock rules so is_started=true & is_ended=true immediately
        const externalShiftId = `ECC-AQA-${Date.now()}`;
        telemetry.setEntity('externalShiftId', externalShiftId);

        const startNow = new Date();
        const anchorMs = Date.parse(shiftClockStart as string);
        const deltaMin = Math.abs(startNow.getTime() - anchorMs) / 60_000;
        const eccStartedAt = pickEccStartedAt(deltaMin, shiftClockStart as string, startNow);

        const startEventRes = await telemetry.measure(
            '5a.partner_ecc_start_shift',
            () =>
                partnerApi.sendShiftEvent({
                    permit_id: confirmedPermit.id,
                    external_shift_id: externalShiftId,
                    status: 'in_progress',
                    started_at: eccStartedAt,
                    ended_at: null,
                    breaks: [],
                    worked_hours: null,
                    updated_at: startNow.toISOString(),
                }),
            (r) => ({ status: r.status, notes: r })
        );
        expect(startEventRes.result).toBe('applied');
        expect(startEventRes.status).toBe('working');

        const afterEccStart = await shiftsApi.getContractorShiftDetail(contractorToken, contractorShiftId);
        expect(afterEccStart.status).toBe('working');

        // Brief hold so ECC complete event has strictly newer ended_at & updated_at
        const eccHoldSeconds = Math.min(shiftCfg.workHoldSeconds, 3);
        await telemetry.measure(`5b.ecc_hold_${eccHoldSeconds}s`, () => holdActiveShift(eccHoldSeconds));

        // Guarantee ended_at > started_at even when eccStartedAt was anchored to a future shiftClockStart
        const completeMs = Math.max(Date.now(), Date.parse(eccStartedAt) + eccHoldSeconds * 1000);
        const completeNowIso = new Date(completeMs).toISOString();
        const completeEventRes = await telemetry.measure(
            '5c.partner_ecc_complete_shift',
            () =>
                partnerApi.sendShiftEvent({
                    permit_id: confirmedPermit.id,
                    external_shift_id: externalShiftId,
                    status: 'completed',
                    started_at: eccStartedAt,
                    ended_at: completeNowIso,
                    breaks: [],
                    worked_hours: null,
                    updated_at: completeNowIso,
                }),
            (r) => ({ status: r.status, notes: r })
        );
        expect(completeEventRes.result).toBe('applied');
        expect(completeEventRes.status).toBe('reported');

        const afterEccComplete = await shiftsApi.getContractorShiftDetail(contractorToken, contractorShiftId);
        expect(afterEccComplete.status).toBe('reported');
        telemetry.logStep(
            5,
            `Partner ECC barcode events applied: external_shift_id=${externalShiftId} | started_at=${eccStartedAt} -> ended_at=${completeNowIso} | working -> reported`
        );

        // 6. Destination HR rates shift randomly (1..5) and confirms agreed with full planned duration
        const randomRating = faker.number.int({ min: 1, max: 5 });
        const ratingComment = `AQATEST DSB-SHIFT-002 random rating ${randomRating}/5`;
        const rated = await telemetry.measure(
            '6.hr_rate_shift',
            () => shiftsApi.rateShiftAsHr(contractorShiftId, randomRating, ratingComment),
            (r) => ({ status: r.status, notes: { control_rating: r.control_rating } })
        );
        expect(rated.control_rating).toBe(randomRating);
        expect(rated.control_comment).toBe(ratingComment);

        const expectedPaidSeconds = Math.max(
            60,
            Math.round((Date.parse(shiftClockEnd as string) - Date.parse(shiftClockStart as string)) / 1000)
        );
        const h = Math.floor(expectedPaidSeconds / 3600);
        const m = Math.floor((expectedPaidSeconds % 3600) / 60);
        const s = expectedPaidSeconds % 60;
        const plannedNewTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        const agreed = await telemetry.measure(
            '7.hr_confirm_shift_agreed',
            () => shiftsApi.confirmShiftAsHr(contractorShiftId, 'agreed', plannedNewTime),
            (r) => ({
                status: r.status,
                notes: {
                    new_time: plannedNewTime,
                    paid_time: r.paid_time,
                    to_pay: r.to_pay,
                    control_rating: r.control_rating,
                },
            })
        );
        expect(agreed.status).toBe('agreed');
        expect(agreed.is_started).toBe(true);
        expect(agreed.is_ended).toBe(true);
        expect(agreed.control_rating).toBe(randomRating);
        expect(Number(agreed.paid_time)).toBe(expectedPaidSeconds);
        expect(agreed.to_pay).not.toBeNull();
        expect(String(agreed.to_pay).trim()).not.toBe('');
        expect(Number(agreed.to_pay)).toBeGreaterThanOrEqual(0);
        telemetry.auditFinalShift(agreed, eccHoldSeconds);

        // 7. Data integrity audit (existing contractor is preserved — never deleted)
        const profileAfter = await authApi.getContractorProfile(contractorToken);
        const completedDelta =
            Number(profileAfter.completed_shifts_count ?? 0) - Number(profileBefore.completed_shifts_count ?? 0);
        const acceptedDelta =
            Number(profileAfter.accepted_offers_count ?? 0) - Number(profileBefore.accepted_offers_count ?? 0);
        expect(completedDelta).toBe(1);
        expect(acceptedDelta).toBe(1);

        telemetry.logStep(
            6,
            `HR rated (${randomRating}/5) & confirmed: status=agreed | paid_time=${String(agreed.paid_time)}s (${shiftCfg.durationHours}h) | to_pay=${String(agreed.to_pay)} | counters: completed=+${completedDelta}, accepted=+${acceptedDelta}`
        );

        // 8. Optional Order Cleanup (controlled by --cleanup; contractor is NEVER deleted)
        const cleanupSummary = await telemetry.measure('8.cleanup_order_if_enabled', () =>
            ordersApi.cleanupOrderIfEnabled(order.id, shiftCfg.cleanupAfterTest, () => cleanup.clear())
        );
        expect(cleanupSummary).toBeTruthy();
        telemetry.logStep(7, `Cleanup: ${cleanupSummary}`);

        const report = telemetry.buildReport();
        await testInfo.attach('e2e-telemetry-report.json', {
            body: JSON.stringify(report, null, 2),
            contentType: 'application/json',
        });
        expect(report.anomalies.filter((a) => a.severity === 'bug')).toEqual([]);
    });
});
