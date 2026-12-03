import { expect, test } from '@shared/fixtures/apiTest.js';
import { getEnv } from '@config/env.js';
import { getShiftTestConfig } from '@config/shiftTestConfig.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { holdActiveShift } from '@shared/helpers/shiftHold.js';

function requireShiftApiEnv(): { apiUrl: string; phone: string; otp: string; envName: string } {
    const env = getEnv();
    if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_2_PHONE || !env.DS_CONTRACTOR_2_OTP) {
        throw new Error(`Missing ADMIN_API_URL, DS_CONTRACTOR_2_PHONE, or DS_CONTRACTOR_2_OTP for ${env.TEST_ENV}`);
    }
    return {
        apiUrl: env.ADMIN_API_URL,
        phone: env.DS_CONTRACTOR_2_PHONE,
        otp: env.DS_CONTRACTOR_2_OTP,
        envName: env.TEST_ENV,
    };
}

test.describe(
    'Shift Lifecycle — Full Cross-System API Flow',
    {
        tag: [
            '@ds_api', // product
            '@prod', // env
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-SHIFT-001] should complete full HR -> CRM -> Contractor -> HR shift lifecycle, verify notifications, audit data, and clean up contractor + order', async ({
            cleanup,
            leaseSlot,
        }, testInfo) => {
            await leaseSlot('ds-contractor-2');
            const { apiUrl, phone, otp, envName } = requireShiftApiEnv();
            const shiftCfg = getShiftTestConfig();
            test.setTimeout(Math.max(150_000, shiftCfg.workHoldSeconds * 1000 + 120_000));
            const telemetry = new E2eTelemetry('API-SHIFT-001', envName);
            const authApi = new ToworkAuthApi(apiUrl);
            const contractorsApi = new ContractorsApi(apiUrl);
            const ordersApi = new OrdersApi(apiUrl);
            const shiftsApi = new ShiftsApi(apiUrl);
            const notificationsApi = new NotificationsApi(apiUrl);

            // 0. Pre-cleanup + Register fresh Contractor 2 with 3 real specializations + OTP login
            await contractorsApi.deleteByPhoneIfExists(phone);
            const pickedCategories = await contractorsApi.getRandomLeafCategories(3);
            const category = pickedCategories[0];
            const generated = generateContractorData({ cityDesired: 'Київ' });
            const [firstName, ...restName] = generated.fullName.split(' ');
            const lastName = restName.join(' ') || 'Автотест';

            const created = await telemetry.measure(
                '0.create_contractor',
                () =>
                    contractorsApi.createViaCrm({
                        phone,
                        first_name: firstName,
                        last_name: lastName,
                        city_desired: generated.cityDesired,
                        categories: pickedCategories.map((c) => c.id),
                        gender: 'any',
                    }),
                (r) => ({ status: String(r.status), notes: { contractorId: r.contractor.id } })
            );
            const contractorId = created.contractor.id;
            telemetry.setEntity('contractorId', contractorId);
            telemetry.setEntity('categories', pickedCategories);
            telemetry.setEntity('shiftTimingConfig', shiftCfg);

            cleanup.registerIf(shiftCfg.cleanupAfterTest, `Delete Contractor 2 (${phone})`, async () => {
                await contractorsApi.deleteByPhoneIfExists(phone);
            });

            const contractorAuth = await telemetry.measure('0.contractor_otp_login', () =>
                new ContractorsApi().ensureContractorSession(phone, otp, cleanup)
            );
            const contractorToken = contractorAuth.token;
            const profileBefore = await authApi.getContractorProfile(contractorToken);

            // Baseline snapshot of existing notifications so we capture only deltas for this run
            const [hrInit, crmInit, contractorInit] = await Promise.all([
                notificationsApi.listRecent('hr'),
                notificationsApi.listRecent('crm'),
                notificationsApi.listRecent('contractor', { contractorToken }),
            ]);
            const hrSeen = new Set(hrInit.items.map((n) => n.id));
            const crmSeen = new Set(crmInit.items.map((n) => n.id));
            const contractorSeen = new Set(contractorInit.items.map((n) => n.id));
            const notifTimeline: Array<{ step: string; actor: string; types: string[]; payloads: unknown[] }> = [];

            telemetry.logStep(
                1,
                `Contractor created & logged in: id=${contractorId} | categories=[${pickedCategories.map((c) => c.name).join(', ')}] | ws_status(hr=${hrInit.status}, crm=${crmInit.status}, contractor=${contractorInit.status})`
            );

            // 1. HR creates vacancy for today starting in SHIFT_START_OFFSET_MINUTES
            const { order, shiftId, schedule } = await telemetry.measure(
                '1.hr_create_vacancy',
                () =>
                    ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: 'API-SHIFT-001',
                        city: generated.cityDesired,
                        hourlyRate: '200',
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

            cleanup.registerIf(shiftCfg.cleanupAfterTest, `Cleanup Order (${order.id})`, async () => {
                await ordersApi.cleanupOrderAsCrm(order.id);
            });

            const crmNotifOnCreate = await notificationsApi.collectNewNotifications('crm', crmSeen, {
                orderId: order.id,
                timeoutMs: 4000,
            });
            notifTimeline.push({
                step: 'hr_create_vacancy',
                actor: 'crm',
                types: crmNotifOnCreate.map((n) => n.notification_type),
                payloads: crmNotifOnCreate,
            });
            telemetry.logStep(
                2,
                `HR vacancy created: id=${order.id} | name="${order.name}" | shift=${schedule.startTime}-${schedule.endTime} | status=${order.status} | CRM notif=[${crmNotifOnCreate.map((n) => n.notification_type).join(', ') || 'none'}]`
            );

            // 2. CRM Agent approves moderation -> active
            const moderated = await telemetry.measure(
                '2.crm_approve_moderation',
                () => ordersApi.changeOrderStatusAsCrm(order.id, 'active'),
                (r) => ({ status: r.status })
            );
            expect(moderated.status).toBe('active');

            const visibleInFeed = await telemetry.measure('2b.poll_open_feed_visibility', () =>
                pollUntil(
                    async () => {
                        const visible = await shiftsApi.isOrderVisibleInOpenFeed(contractorToken, order.id);
                        return visible ? true : null;
                    },
                    { timeoutMs: 20_000, intervalMs: 1500, description: `Order ${order.id} visible in open feed` }
                )
            );
            expect(visibleInFeed).toBe(true);

            const hrNotifOnMod = await notificationsApi.collectNewNotifications('hr', hrSeen, {
                orderId: order.id,
                timeoutMs: 4000,
            });
            notifTimeline.push({
                step: 'crm_approve_moderation',
                actor: 'hr',
                types: hrNotifOnMod.map((n) => n.notification_type),
                payloads: hrNotifOnMod,
            });
            telemetry.logStep(
                3,
                `CRM moderation approved: order=${order.id} | status=active | visibleInFeed=true | HR notif=[${hrNotifOnMod.map((n) => n.notification_type).join(', ') || 'none'}]`
            );

            // 3. Contractor applies to the shift + resolve security_check if needed
            const contractorShiftId = await telemetry.measure(
                '3.contractor_apply_shift',
                () => shiftsApi.applyToShiftAsContractor(contractorToken, shiftId),
                (id) => ({ notes: { contractorShiftId: id } })
            );
            telemetry.setEntity('contractorShiftId', contractorShiftId);

            const secResolution = await telemetry.measure(
                '3b.resolve_security_check_if_needed',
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
                4,
                `Contractor applied: shift=${contractorShiftId} | security_check=${secResolution.requiredSecurityCheck} -> status=applied | HR notif=[${hrNotifOnApply.map((n) => n.notification_type).join(', ')}]`
            );

            // 4. HR confirms contractor application -> assigned
            await telemetry.measure('4.hr_confirm_application', () =>
                shiftsApi.assignContractorShiftAsHr(contractorId, contractorShiftId)
            );
            const afterAssign = await shiftsApi.getContractorShiftDetail(contractorToken, contractorShiftId);
            expect(afterAssign.status).toBe('assigned');

            const [hrNotifOnAssign, contractorNotifOnAssign] = await Promise.all([
                notificationsApi.collectNewNotifications('hr', hrSeen, { orderId: order.id, timeoutMs: 5000 }),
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
                5,
                `HR confirmed apply: status=assigned | HR notif=[${hrNotifOnAssign.map((n) => n.notification_type).join(', ') || 'none'}] | Contractor notif=[${contractorNotifOnAssign.map((n) => n.notification_type).join(', ') || 'none'}]`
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
                6,
                `Shift worked (${shiftCfg.workHoldSeconds}s): working -> completed -> reported | HR notif=[${hrNotifOnReport.map((n) => n.notification_type).join(', ')}]`
            );

            // 6. HR confirms shift -> agreed
            const agreed = await telemetry.measure(
                '6.hr_confirm_shift_agreed',
                () => shiftsApi.confirmShiftAsHr(contractorShiftId, 'agreed'),
                (r) => ({
                    status: r.status,
                    notes: {
                        work_time: r.work_time,
                        paid_time: r.paid_time,
                        to_pay: r.to_pay,
                        confirmation_by: r.confirmation_by,
                    },
                })
            );
            expect(agreed.status).toBe('agreed');
            expect(agreed.is_started).toBe(true);
            expect(agreed.is_ended).toBe(true);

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

            // 7. Data Integrity Audit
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
                `HR confirmed shift: status=agreed | work_time=${String(agreed.work_time)} | to_pay=${String(agreed.to_pay)} | counters: completed=+${completedDelta}, accepted=+${acceptedDelta} | HR notif=[${hrNotifOnAgree.map((n) => n.notification_type).join(', ') || 'none'}]`
            );

            // 8. Optional Cleanup (controlled by --cleanup / CLEANUP_AFTER_TEST, default false so HR shift stays visible)
            const cleanupSummary = await telemetry.measure('8.cleanup_if_enabled', async () => {
                if (!shiftCfg.cleanupAfterTest) {
                    return 'skipped (default keep; pass --cleanup to auto-delete contractor + order)';
                }
                const delStatus = await contractorsApi.deleteContractor(contractorId);
                const afterDel = await contractorsApi.checkPhone(phone);
                if (![200, 204].includes(delStatus) || afterDel.exists) {
                    throw new Error(`Contractor cleanup failed (status=${delStatus}, stillExists=${afterDel.exists})`);
                }
                const orderAction = await ordersApi.cleanupOrderAsCrm(order.id);
                cleanup.clear();
                return `contractor deleted (${delStatus}, check-phone=false) | order ${orderAction} (${order.id})`;
            });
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
    }
);
