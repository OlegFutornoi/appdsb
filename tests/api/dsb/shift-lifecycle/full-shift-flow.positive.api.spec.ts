import { expect, test } from '@shared/fixtures/apiTest.js';
import { faker } from '@faker-js/faker';
import { requireDsbShiftApiEnv } from '@config/env.js';
import { getShiftTestConfig } from '@config/shiftTestConfig.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { holdActiveShift } from '@shared/helpers/shiftHold.js';

test.describe('DSB Shift Lifecycle — Tenant Store HR -> Contractor -> HR API Flow @dsb_api @regression @positive @mutating @orders', () => {
    test('[DSB-SHIFT-001] should create auto-published store order by contractor specialty, complete full shift lifecycle without moderation, and verify audit data', async ({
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

        const telemetry = new E2eTelemetry('DSB-SHIFT-001', dsbEnv.envName);
        const authApi = new ToworkAuthApi(dsbEnv.apiUrl);
        const tenantsApi = new TenantsApi(dsbEnv.apiUrl, undefined, authOverrides);
        const ordersApi = new OrdersApi(dsbEnv.apiUrl, undefined, authOverrides);
        const shiftsApi = new ShiftsApi(dsbEnv.apiUrl, undefined, authOverrides);
        const notificationsApi = new NotificationsApi(dsbEnv.apiUrl, undefined, authOverrides);

        // 0. Authenticate existing pre-configured store contractor + verify tenant & store alignment
        const contractorAuth = await telemetry.measure('0a.contractor_otp_login', () =>
            authApi.loginContractorWithOtp(dsbEnv.contractorPhone, dsbEnv.contractorOtp)
        );
        const contractorToken = contractorAuth.token;

        const [hrTenants, contractorTenants, hrProfile, contractorCrm, profileBefore] = await telemetry.measure(
            '0b.verify_tenant_store_and_specialties',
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
        expect(contractorCurrentTenant, 'Contractor must have an active current tenant').toBeTruthy();
        expect(hrCurrentTenant?.is_active).toBe(true);
        expect(contractorCurrentTenant?.id).toBe(hrCurrentTenant?.id);

        // Verify store does not require moderation and auto-publishes orders
        expect(hrProfile.company.hr_moderation).toBe(false);
        expect(hrProfile.company.auto_publish).toBe(true);

        // Verify contractor is attached to HR's store and already has specialties
        expect(contractorCrm.location?.id).toBe(hrProfile.company.id);
        expect(contractorCrm.categories.length).toBeGreaterThan(0);

        const matchedCategories = await telemetry.measure(
            '0c.resolve_store_matching_specialties',
            () => tenantsApi.resolveStoreMatchingCategories(contractorCrm.categories, hrProfile.company.id),
            (cats) => ({ notes: { matchedCount: cats.length, categories: cats.map((c) => c.name) } })
        );
        const pickedCategory = matchedCategories[0];
        const contractorId = contractorCrm.id;

        telemetry.setEntity('tenant', hrCurrentTenant);
        telemetry.setEntity('store', hrProfile.company);
        telemetry.setEntity('contractorId', contractorId);
        telemetry.setEntity('contractorCategories', contractorCrm.categories);
        telemetry.setEntity('pickedCategory', pickedCategory);
        telemetry.setEntity('shiftTimingConfig', shiftCfg);

        // Baseline notifications snapshot
        const [hrInit, contractorInit] = await Promise.all([
            notificationsApi.listRecent('hr'),
            notificationsApi.listRecent('contractor', { contractorToken }),
        ]);
        const hrSeen = new Set(hrInit.items.map((n) => n.id));
        const contractorSeen = new Set(contractorInit.items.map((n) => n.id));
        const notifTimeline: Array<{ step: string; actor: string; types: string[]; payloads: unknown[] }> = [];

        telemetry.logStep(
            1,
            `Tenant="${hrCurrentTenant?.name}" | Store="${hrProfile.company.name}" (auto_publish=true, hr_moderation=false) | Contractor[slot=${dsbEnv.slot}]=${contractorId} (${dsbEnv.contractorPhone}) | Picked specialty="${pickedCategory.name}" (rate=${pickedCategory.hourlyRate})`
        );

        // 1. HR creates order for contractor's specialty (auto-published directly to active — NO moderation)
        const { order, shiftId, schedule } = await telemetry.measure(
            '1.hr_create_store_order',
            () =>
                ordersApi.createVacancyAsHr({
                    categoryId: pickedCategory.id,
                    categoryName: pickedCategory.name,
                    testId: 'DSB-SHIFT-001',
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
        telemetry.setEntity('orderName', order.name);
        telemetry.setEntity('orderShiftId', shiftId);
        expect(order.id).toBeTruthy();
        expect(order.status).toBe('active');

        cleanup.registerIf(shiftCfg.cleanupAfterTest, `Cleanup DSB Order (${order.id})`, async () => {
            await ordersApi.cleanupOrderAsCrm(order.id);
        });

        // 2. Poll contractor open feed until auto-published order appears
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
        telemetry.logStep(
            2,
            `HR order auto-published (no moderation): id=${order.id} | name="${order.name}" | shift=${schedule.startTime}-${schedule.endTime} | status=${order.status} | visibleInFeed=true`
        );

        // 3. Contractor applies to the shift
        const contractorShiftId = await telemetry.measure(
            '3a.contractor_apply_shift',
            () => shiftsApi.applyToShiftAsContractor(contractorToken, shiftId, order.id),
            (id) => ({ notes: { contractorShiftId: id } })
        );
        telemetry.setEntity('contractorShiftId', contractorShiftId);

        const secResolution = await telemetry.measure(
            '3b.verify_applied_status',
            () => shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, contractorShiftId),
            (r) => ({
                status: r.detail.status,
                notes: { requiredSecurityCheck: r.requiredSecurityCheck },
            })
        );
        expect(secResolution.detail.status).toBe('applied');

        const hrNotifOnApply = await notificationsApi.collectNewNotifications('hr', hrSeen, {
            expectedTypes: ['contractor_shift_applied'],
            orderId: order.id,
            timeoutMs: 8000,
        });
        notifTimeline.push({
            step: 'contractor_apply',
            actor: 'hr',
            types: hrNotifOnApply.map((n) => n.notification_type),
            payloads: hrNotifOnApply,
        });
        expect(hrNotifOnApply.map((n) => n.notification_type)).toContain('contractor_shift_applied');
        telemetry.logStep(
            3,
            `Contractor applied: shift=${contractorShiftId} | status=${secResolution.detail.status} | HR notif=[${hrNotifOnApply.map((n) => n.notification_type).join(', ')}]`
        );

        // 4. HR confirms contractor application -> assigned
        await telemetry.measure('4.hr_confirm_application', () =>
            shiftsApi.assignContractorShiftAsHr(contractorId, contractorShiftId)
        );
        const afterAssign = await shiftsApi.getContractorShiftDetail(contractorToken, contractorShiftId);
        expect(afterAssign.status).toBe('assigned');

        const [hrNotifOnAssign, contractorNotifOnAssign] = await Promise.all([
            notificationsApi.collectNewNotifications('hr', hrSeen, { orderId: order.id, timeoutMs: 4000 }),
            notificationsApi.collectNewNotifications('contractor', contractorSeen, {
                orderId: order.id,
                timeoutMs: 3000,
                contractorToken,
            }),
        ]);
        notifTimeline.push(
            {
                step: 'hr_assign',
                actor: 'hr',
                types: hrNotifOnAssign.map((n) => n.notification_type),
                payloads: hrNotifOnAssign,
            },
            {
                step: 'hr_assign',
                actor: 'contractor',
                types: contractorNotifOnAssign.map((n) => n.notification_type),
                payloads: contractorNotifOnAssign,
            }
        );
        telemetry.logStep(
            4,
            `HR confirmed application: status=assigned | HR notif=[${hrNotifOnAssign.map((n) => n.notification_type).join(', ') || 'none'}] | Contractor notif=[${contractorNotifOnAssign.map((n) => n.notification_type).join(', ') || 'none'}]`
        );

        // 5. Contractor starts shift -> holds SHIFT_WORK_HOLD_SECONDS -> stops -> sends for review
        const startRes = await telemetry.measure(
            '5a.contractor_start_shift',
            () => shiftsApi.transitShiftAsContractor(contractorToken, contractorShiftId, 'start'),
            (r) => ({ status: r.status })
        );
        expect(startRes.status).toBe('working');

        const holdResult = await telemetry.measure(
            `5b.hold_active_shift_${shiftCfg.workHoldSeconds}s`,
            () => holdActiveShift(shiftCfg.workHoldSeconds),
            (r) => ({ notes: r })
        );
        expect(holdResult.actualElapsedMs).toBeGreaterThanOrEqual((shiftCfg.workHoldSeconds - 1) * 1000);

        const stopRes = await telemetry.measure(
            '5c.contractor_stop_shift',
            () => shiftsApi.transitShiftAsContractor(contractorToken, contractorShiftId, 'stop'),
            (r) => ({ status: r.status })
        );
        expect(stopRes.status).toBe('completed');

        const reportRes = await telemetry.measure(
            '5d.contractor_report_shift',
            () => shiftsApi.transitShiftAsContractor(contractorToken, contractorShiftId, 'report'),
            (r) => ({ status: r.status })
        );
        expect(reportRes.status).toBe('reported');

        const hrNotifOnReport = await notificationsApi.collectNewNotifications('hr', hrSeen, {
            expectedTypes: ['shift_needs_approval'],
            orderId: order.id,
            timeoutMs: 8000,
        });
        notifTimeline.push({
            step: 'contractor_stop_and_report',
            actor: 'hr',
            types: hrNotifOnReport.map((n) => n.notification_type),
            payloads: hrNotifOnReport,
        });
        expect(hrNotifOnReport.map((n) => n.notification_type)).toContain('shift_needs_approval');
        telemetry.logStep(
            5,
            `Shift worked (${shiftCfg.workHoldSeconds}s): working -> completed -> reported | HR notif=[${hrNotifOnReport.map((n) => n.notification_type).join(', ')}]`
        );

        // 6. HR rates contractor shift with random rating (1..5) before confirmation
        const randomRating = faker.number.int({ min: 1, max: 5 });
        const ratingComment = `AQATEST DSB-SHIFT-001 random rating ${randomRating}/5`;
        const rated = await telemetry.measure(
            '6.hr_rate_shift',
            () => shiftsApi.rateShiftAsHr(contractorShiftId, randomRating, ratingComment),
            (r) => ({
                status: r.status,
                notes: {
                    control_rating: r.control_rating,
                    control_comment: r.control_comment,
                },
            })
        );
        expect(rated.control_rating).toBe(randomRating);
        expect(rated.control_comment).toBe(ratingComment);
        telemetry.setEntity('shiftRating', { rating: randomRating, comment: ratingComment });
        telemetry.logStep(6, `HR rated shift: control_rating=${randomRating}/5 | comment="${ratingComment}"`);

        // 7. HR confirms shift -> agreed with actual planned shift duration (stays within ±20% rule even after 20:00 clamp)
        const expectedPaidSeconds = Math.max(
            60,
            Math.round((schedule.plannedEndUtc.getTime() - schedule.plannedStartUtc.getTime()) / 1000)
        );
        const h = Math.floor(expectedPaidSeconds / 3600);
        const m = Math.floor((expectedPaidSeconds % 3600) / 60);
        const s = expectedPaidSeconds % 60;
        const plannedNewTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        const expectedToPay = Number(((expectedPaidSeconds / 3600) * Number(pickedCategory.hourlyRate)).toFixed(2));
        const agreed = await telemetry.measure(
            '7.hr_confirm_shift_agreed',
            () => shiftsApi.confirmShiftAsHr(contractorShiftId, 'agreed', plannedNewTime),
            (r) => ({
                status: r.status,
                notes: {
                    new_time: plannedNewTime,
                    work_time: r.work_time,
                    paid_time: r.paid_time,
                    extra_time: r.extra_time,
                    to_pay: r.to_pay,
                    control_rating: r.control_rating,
                    confirmation_by: r.confirmation_by,
                },
            })
        );
        expect(agreed.status).toBe('agreed');
        expect(agreed.is_started).toBe(true);
        expect(agreed.is_ended).toBe(true);
        expect(agreed.control_rating).toBe(randomRating);
        expect(Number(agreed.paid_time)).toBe(expectedPaidSeconds);
        expect(Number(agreed.to_pay)).toBeCloseTo(expectedToPay, 2);

        const [hrNotifOnAgree, contractorNotifOnAgree] = await Promise.all([
            notificationsApi.collectNewNotifications('hr', hrSeen, { orderId: order.id, timeoutMs: 4000 }),
            notificationsApi.collectNewNotifications('contractor', contractorSeen, {
                orderId: order.id,
                timeoutMs: 3000,
                contractorToken,
            }),
        ]);
        notifTimeline.push(
            {
                step: 'hr_confirm_agreed',
                actor: 'hr',
                types: hrNotifOnAgree.map((n) => n.notification_type),
                payloads: hrNotifOnAgree,
            },
            {
                step: 'hr_confirm_agreed',
                actor: 'contractor',
                types: contractorNotifOnAgree.map((n) => n.notification_type),
                payloads: contractorNotifOnAgree,
            }
        );

        // 7. Data Integrity Audit (existing contractor is preserved — never deleted)
        telemetry.auditFinalShift(agreed, shiftCfg.workHoldSeconds);
        const profileAfter = await authApi.getContractorProfile(contractorToken);
        const completedDelta =
            Number(profileAfter.completed_shifts_count ?? 0) - Number(profileBefore.completed_shifts_count ?? 0);
        const acceptedDelta =
            Number(profileAfter.accepted_offers_count ?? 0) - Number(profileBefore.accepted_offers_count ?? 0);
        expect(completedDelta).toBe(1);
        expect(acceptedDelta).toBe(1);

        telemetry.logStep(
            7,
            `HR confirmed shift: status=agreed | rating=${String(agreed.control_rating)}/5 | new_time=${plannedNewTime} | paid_time=${String(agreed.paid_time)}s (${shiftCfg.durationHours}h) | to_pay=${String(agreed.to_pay)} | counters: completed=+${completedDelta}, accepted=+${acceptedDelta}`
        );

        // 8. Optional Order Cleanup (controlled by --cleanup / CLEANUP_AFTER_TEST; contractor is NEVER deleted)
        const cleanupSummary = await telemetry.measure('8.cleanup_order_if_enabled', () =>
            ordersApi.cleanupOrderIfEnabled(order.id, shiftCfg.cleanupAfterTest, () => cleanup.clear())
        );
        expect(cleanupSummary).toBeTruthy();
        telemetry.logStep(8, `Cleanup: ${cleanupSummary}`);

        telemetry.setEntity('notificationsTimeline', notifTimeline);
        const report = telemetry.buildReport();
        await testInfo.attach('e2e-telemetry-report.json', {
            body: JSON.stringify(report, null, 2),
            contentType: 'application/json',
        });
        expect(report.anomalies.filter((a) => a.severity === 'bug')).toEqual([]);
    });
});
