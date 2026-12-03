import allure from '@wdio/allure-reporter';
import { driver, expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { getShiftTestConfig } from '@config/shiftTestConfig.js';
import { ActiveShiftScreen } from '@ds/screens/ActiveShiftScreen.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { MyShiftsScreen } from '@ds/screens/MyShiftsScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';
import { VacancyDetailsScreen } from '@ds/screens/VacancyDetailsScreen.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { ensureDsLoggedOutInUi } from '@shared/helpers/appRatingFlow.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';
import { IosPushCollector } from '@shared/helpers/iosPushHelper.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { holdActiveShift } from '@shared/helpers/shiftHold.js';

describe(
    [
        'E2E Shift Lifecycle — HR API + CRM API + DS iOS App',
        '@e2e', // layer
        '@ds', // product
        '@prod', // env
        '@mutating', // safety
        '@regression', // level
        '@positive', // type
        '@orders', // feature
    ].join(' '),
    () => {
        const homeScreen = new HomeScreen();
        const loginModal = new LoginModalScreen();
        const profileScreen = new ProfileScreen();
        const vacancyDetailsScreen = new VacancyDetailsScreen();
        const myShiftsScreen = new MyShiftsScreen();
        const activeShiftScreen = new ActiveShiftScreen();
        let cleanup: CleanupRegistry;

        beforeEach(async () => {
            cleanup = new CleanupRegistry();
            const env = requireMobileEnv();
            if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL || !env.DS_CONTRACTOR_2_PHONE || !env.DS_CONTRACTOR_2_OTP) {
                throw new Error(
                    'Missing DS_BUNDLE_ID, ADMIN_API_URL, DS_CONTRACTOR_2_PHONE, or DS_CONTRACTOR_2_OTP in .env'
                );
            }

            await relaunchApp(env.DS_BUNDLE_ID);
            await homeScreen.dismissOnboardingIfPresent();
            await homeScreen.waitForLoaded();

            if (!(await homeScreen.isGuest())) {
                await homeScreen.openProfileTab();
                await profileScreen.logout();
            }
        });

        afterEach(async () => {
            const bundleId = requireMobileEnv().DS_BUNDLE_ID;
            if (bundleId) {
                await ensureDsLoggedOutInUi(bundleId);
            }
            await cleanup.runAll();
        });

        it('[E2E-SHIFT-001] should complete full HR -> CRM -> DS iOS UI -> HR shift lifecycle, verify notifications, audit data, and clean up contractor + order', async () => {
            await allure.addFeature('Shift Lifecycle E2E');
            await allure.addSeverity('blocker');

            const env = requireMobileEnv();
            const bundleId = env.DS_BUNDLE_ID!;
            const apiUrl = env.ADMIN_API_URL!;
            const phone = env.DS_CONTRACTOR_2_PHONE!;
            const otp = env.DS_CONTRACTOR_2_OTP!;

            const shiftCfg = getShiftTestConfig();
            const telemetry = new E2eTelemetry('E2E-SHIFT-001', env.TEST_ENV);
            const pushCollector = new IosPushCollector();
            const authApi = new ToworkAuthApi(apiUrl);
            const contractorsApi = new ContractorsApi(apiUrl);
            const ordersApi = new OrdersApi(apiUrl);
            const shiftsApi = new ShiftsApi(apiUrl);
            const notificationsApi = new NotificationsApi(apiUrl);

            // 0. Pre-cleanup + create Contractor 2 with 3 real specializations + register guaranteed teardown
            await contractorsApi.deleteByPhoneIfExists(phone);
            const pickedCategories = await contractorsApi.getRandomLeafCategories(3);
            const category = pickedCategories[0];
            const generated = generateContractorData({ cityDesired: 'Київ' });
            const [firstName, ...restName] = generated.fullName.split(' ');
            const lastName = restName.join(' ') || 'Автотест';

            const created = await telemetry.measure('0.create_contractor', () =>
                contractorsApi.createViaCrm({
                    phone,
                    first_name: firstName,
                    last_name: lastName,
                    city_desired: generated.cityDesired,
                    categories: pickedCategories.map((c) => c.id),
                    gender: 'any',
                })
            );
            const contractorId = created.contractor.id;
            telemetry.setEntity('contractorId', contractorId);
            telemetry.setEntity('shiftTimingConfig', shiftCfg);

            cleanup.registerIf(shiftCfg.cleanupAfterTest, `Delete Contractor 2 (${phone})`, async () => {
                await contractorsApi.deleteByPhoneIfExists(phone);
            });

            const { token: contractorToken } = await authApi.loginContractorWithOtp(phone, otp);
            const profileBefore = await authApi.getContractorProfile(contractorToken);

            const hrInit = await notificationsApi.listRecent('hr');
            const hrSeen = new Set(hrInit.items.map((n) => n.id));

            telemetry.logStep(
                1,
                `Contractor created: id=${contractorId} | categories=[${pickedCategories.map((c) => c.name).join(', ')}]`
            );

            // 1. HR creates vacancy for today (now + SHIFT_START_OFFSET_MINUTES)
            const { order, schedule } = await telemetry.measure(
                '1.hr_create_vacancy',
                () =>
                    ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: 'E2E-SHIFT-001',
                        city: generated.cityDesired,
                        hourlyRate: '200',
                        timingOverrides: shiftCfg,
                        trackOrder: true,
                    }),
                (r) => ({ status: r.order.status, notes: { orderId: r.order.id, shiftId: r.shiftId } })
            );
            telemetry.setEntity('orderId', order.id);
            telemetry.setEntity('orderName', order.name);

            cleanup.registerIf(shiftCfg.cleanupAfterTest, `Cleanup Order (${order.id})`, async () => {
                await ordersApi.cleanupOrderAsCrm(order.id);
            });

            telemetry.logStep(
                2,
                `HR vacancy created: id=${order.id} | name="${order.name}" | shift=${schedule.startTime}-${schedule.endTime} | status=${order.status}`
            );

            // 2. CRM Agent approves moderation -> active
            const moderated = await telemetry.measure(
                '2.crm_approve_moderation',
                () => ordersApi.changeOrderStatusAsCrm(order.id, 'active'),
                (r) => ({ status: r.status })
            );
            expect(moderated.status).toBe('active');
            telemetry.logStep(3, `CRM moderation approved: order=${order.id} | status=active`);

            // 3. Contractor logs in on real iPhone, opens vacancy, verifies details, and applies via iOS UI
            await telemetry.measure('3a.ios_contractor_login', async () => {
                await homeScreen.openLoginModal();
                await loginModal.enterPhoneAndContinue(phone);
                await loginModal.enterOtpAndComplete(otp, bundleId);
                await homeScreen.waitForLoaded();
                expect(await homeScreen.isAuthenticated()).toBe(true);
            });

            await telemetry.measure('3b.ios_open_and_apply_vacancy', async () => {
                await homeScreen.openVacancyByTitleFragment(order.name);
                await vacancyDetailsScreen.waitForLoaded();
                expect(await vacancyDetailsScreen.hasTextDisplayed('200')).toBe(true);
                await vacancyDetailsScreen.selectFirstDayAndShiftAndApply();
            });

            const appliedShift = await telemetry.measure('3c.verify_apply_in_backend', () =>
                pollUntil(() => shiftsApi.findContractorShiftForOrder(contractorToken, order.id), {
                    timeoutMs: 15_000,
                    intervalMs: 1500,
                    description: `Contractor shift for order ${order.id} after iOS UI apply`,
                })
            );
            const contractorShiftId = appliedShift.id;
            telemetry.setEntity('contractorShiftId', contractorShiftId);

            const secRes = await telemetry.measure('3d.resolve_security_check', () =>
                shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, contractorShiftId)
            );
            expect(secRes.detail.status).toBe('applied');

            const hrNotifOnApply = await notificationsApi.collectNewNotifications('hr', hrSeen, {
                expectedTypes: ['contractor_shift_applied'],
                orderId: order.id,
                timeoutMs: 8000,
            });
            expect(hrNotifOnApply.map((n) => n.notification_type)).toContain('contractor_shift_applied');
            telemetry.logStep(
                4,
                `iOS applied: shift=${contractorShiftId} | security_check=${secRes.requiredSecurityCheck} -> applied | HR notif=[${hrNotifOnApply.map((n) => n.notification_type).join(', ')}]`
            );

            // 4. HR confirms contractor application -> assigned
            await telemetry.measure('4.hr_confirm_application', () =>
                shiftsApi.assignContractorShiftAsHr(contractorId, contractorShiftId)
            );
            await pushCollector.capture('4.hr_confirm_application', {
                openNotificationCenter: true,
                returnBundleId: bundleId,
            });

            await relaunchApp(bundleId);
            await homeScreen.waitForLoaded();

            await telemetry.measure('4b.ios_verify_assigned_in_tasks_tab', async () => {
                await homeScreen.openTasksTab();
                await myShiftsScreen.waitForLoaded();
                expect(await myShiftsScreen.hasShiftCardDisplayed(order.name)).toBe(true);
            });
            const hrNotifOnAssign = await notificationsApi.collectNewNotifications('hr', hrSeen, {
                orderId: order.id,
                timeoutMs: 4000,
            });
            telemetry.logStep(
                5,
                `HR confirmed apply: status=assigned | visible in iOS "Завдання" | HR notif=[${hrNotifOnAssign.map((n) => n.notification_type).join(', ') || 'none'}]`
            );

            // 5. Contractor starts shift on iOS -> holds SHIFT_WORK_HOLD_SECONDS -> stops -> sends for review
            await telemetry.measure('5a.ios_start_shift', async () => {
                await homeScreen.openShiftTab();
                await activeShiftScreen.waitForStartReady();
                await activeShiftScreen.tapStartShift();
                await activeShiftScreen.waitForWorkingState();
            });

            const backendWorking = await pollUntil(
                async () => {
                    const detail = await shiftsApi.getContractorShiftDetail(contractorToken, contractorShiftId);
                    return detail.status === 'working' ? detail : null;
                },
                { timeoutMs: 15_000, intervalMs: 1000, description: 'Backend status == working after iOS Start tap' }
            );
            expect(backendWorking.status).toBe('working');

            await telemetry.measure(`5b.hold_active_shift_${shiftCfg.workHoldSeconds}s`, () =>
                holdActiveShift(shiftCfg.workHoldSeconds, {
                    onHeartbeat: async () => {
                        await driver.getWindowRect();
                    },
                })
            );

            await telemetry.measure('5c.ios_stop_shift', async () => {
                await activeShiftScreen.tapStopShift();
                await activeShiftScreen.waitForCompletedSummary();
            });

            await telemetry.measure('5d.ios_send_for_review', async () => {
                const tappedInUi = await activeShiftScreen.tapSendForReview();
                if (!tappedInUi) {
                    telemetry.recordAnomaly(
                        'bug',
                        'IOS_REPORT_BUTTON_MISSING',
                        'Could not locate "Відправити на перевірку" button on iOS summary screen'
                    );
                    throw new Error(
                        'Failed to locate/tap "Відправити на перевірку" on iOS summary screen (silent API fallback forbidden)'
                    );
                }
                await activeShiftScreen.tapCloseSummary();
            });

            const backendReported = await pollUntil(
                async () => {
                    const detail = await shiftsApi.getContractorShiftDetail(contractorToken, contractorShiftId);
                    return detail.status === 'reported' ? detail : null;
                },
                {
                    timeoutMs: 15_000,
                    intervalMs: 1000,
                    description: 'Backend status == reported after iOS review submit',
                }
            );
            expect(backendReported.status).toBe('reported');

            const hrNotifOnReport = await notificationsApi.collectNewNotifications('hr', hrSeen, {
                expectedTypes: ['shift_needs_approval'],
                orderId: order.id,
                timeoutMs: 8000,
            });
            expect(hrNotifOnReport.map((n) => n.notification_type)).toContain('shift_needs_approval');
            telemetry.logStep(
                6,
                `iOS shift worked (${shiftCfg.workHoldSeconds}s): working -> completed -> reported | HR notif=[${hrNotifOnReport.map((n) => n.notification_type).join(', ')}]`
            );

            // 6. HR confirms shift -> agreed
            const agreed = await telemetry.measure(
                '6.hr_confirm_shift_agreed',
                () => shiftsApi.confirmShiftAsHr(contractorShiftId, 'agreed'),
                (r) => ({ status: r.status, notes: { work_time: r.work_time, to_pay: r.to_pay } })
            );
            expect(agreed.status).toBe('agreed');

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
                `HR confirmed shift: status=agreed | work_time=${String(agreed.work_time)} | to_pay=${String(agreed.to_pay)} | counters: completed=+${completedDelta}, accepted=+${acceptedDelta}`
            );

            // 8. Optional Cleanup (controlled by --cleanup / CLEANUP_AFTER_TEST, default false so HR shift stays visible)
            const cleanupSummary = await telemetry.measure('8.cleanup_if_enabled', async () => {
                if (!shiftCfg.cleanupAfterTest) {
                    return 'skipped (default keep; pass --cleanup to auto-delete contractor + order)';
                }
                // Under appium:noReset: true, ALWAYS log out in UI BEFORE deleting contractor on backend
                await ensureDsLoggedOutInUi(bundleId);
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

            await pushCollector.attachReport();
            const report = telemetry.buildReport();
            await allure.addAttachment(
                'e2e-telemetry-report.json',
                JSON.stringify(report, null, 2),
                'application/json'
            );
            expect(report.anomalies.filter((a) => a.severity === 'bug')).toEqual([]);
        });
    }
);
