import fs from 'node:fs';
import path from 'node:path';
import allure from '@wdio/allure-reporter';
import { driver, expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { getShiftTestConfig, type ShiftTimingConfig } from '@config/shiftTestConfig.js';
import { ActiveShiftScreen } from '@ds/screens/ActiveShiftScreen.js';
import { AppRatingSheetScreen } from '@ds/screens/AppRatingSheetScreen.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { MyShiftsScreen } from '@ds/screens/MyShiftsScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';
import { VacancyDetailsScreen } from '@ds/screens/VacancyDetailsScreen.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { startIosScreenRecording } from '@shared/helpers/iosScreenRecorder.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { holdActiveShift } from '@shared/helpers/shiftHold.js';

export type RatingContractorSlot = 2 | 3;

export interface AppRatingTestContext {
    testId: string;
    bundleId: string;
    phone: string;
    otp: string;
    contractorId: string;
    contractorToken: string;
    categories: Array<{ id: string; name: string }>;
    baseHourlyRate: number;
    city: string;
    lastUiShiftOrderName?: string;
    shiftCfg: ShiftTimingConfig;
    telemetry: E2eTelemetry;
    cleanup: CleanupRegistry;
    authApi: ToworkAuthApi;
    contractorsApi: ContractorsApi;
    ordersApi: OrdersApi;
    shiftsApi: ShiftsApi;
    homeScreen: HomeScreen;
    loginModal: LoginModalScreen;
    profileScreen: ProfileScreen;
    vacancyDetailsScreen: VacancyDetailsScreen;
    myShiftsScreen: MyShiftsScreen;
    activeShiftScreen: ActiveShiftScreen;
    ratingSheet: AppRatingSheetScreen;
}

/**
 * Best-effort UI logout before deleting a contractor on the backend under `appium:noReset: true`.
 * Prevents the iOS app from being stranded with a revoked JWT token.
 */
export async function ensureDsLoggedOutInUi(bundleId: string): Promise<void> {
    const homeScreen = new HomeScreen();
    const profileScreen = new ProfileScreen();
    try {
        await relaunchApp(bundleId);
        await homeScreen.dismissOnboardingIfPresent();
        await homeScreen.waitForLoaded(12_000);
        if (!(await homeScreen.isGuest())) {
            await homeScreen.openProfileTab();
            await profileScreen.logout();
        }
    } catch (err) {
        console.warn('[appRatingFlow] Best-effort UI reset failed:', err instanceof Error ? err.message : String(err));
    }
}

/**
 * Registers a brand-new contractor via CRM API (fast setup, 0 completed shifts).
 * Uses Contractor 2 (`DS_CONTRACTOR_2_PHONE`) for positive branch and Contractor 3 (`DS_CONTRACTOR_3_PHONE`)
 * for negative branch so both accounts retain their test data side-by-side.
 */
export async function createFreshContractorViaApi(
    testId: string,
    contractorSlot: RatingContractorSlot,
    cleanup: CleanupRegistry
): Promise<AppRatingTestContext> {
    const env = requireMobileEnv();
    const phone = contractorSlot === 2 ? env.DS_CONTRACTOR_2_PHONE : env.DS_CONTRACTOR_3_PHONE;
    const otp = contractorSlot === 2 ? env.DS_CONTRACTOR_2_OTP : env.DS_CONTRACTOR_3_OTP;
    const slotLabel = `Contractor ${contractorSlot}`;

    if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL || !phone || !otp) {
        throw new Error(
            `Missing DS_BUNDLE_ID, ADMIN_API_URL, DS_CONTRACTOR_${contractorSlot}_PHONE, or DS_CONTRACTOR_${contractorSlot}_OTP in .env / .env.<env>`
        );
    }

    const bundleId = env.DS_BUNDLE_ID;
    const apiUrl = env.ADMIN_API_URL;
    const shiftCfg = getShiftTestConfig();
    const telemetry = new E2eTelemetry(testId, env.TEST_ENV);
    const authApi = new ToworkAuthApi(apiUrl);
    const contractorsApi = new ContractorsApi(apiUrl);
    const ordersApi = new OrdersApi(apiUrl);
    const shiftsApi = new ShiftsApi(apiUrl);

    const homeScreen = new HomeScreen();
    const loginModal = new LoginModalScreen();
    const profileScreen = new ProfileScreen();
    const vacancyDetailsScreen = new VacancyDetailsScreen();
    const myShiftsScreen = new MyShiftsScreen();
    const activeShiftScreen = new ActiveShiftScreen();
    const ratingSheet = new AppRatingSheetScreen();

    // Pre-cleanup: log out in iOS UI first (noReset: true), then ensure test slot starts unregistered
    await ensureDsLoggedOutInUi(bundleId);
    await contractorsApi.deleteByPhoneIfExists(phone);
    cleanup.registerIf(
        shiftCfg.cleanupAfterTest,
        `Delete ${slotLabel} (***${phone.replace(/\D/g, '').slice(-4)})`,
        async () => {
            await ensureDsLoggedOutInUi(bundleId);
            await contractorsApi.deleteByPhoneIfExists(phone);
        }
    );

    const pickedCategories = await contractorsApi.getRandomLeafCategories(3);
    const baseHourlyRate = 210 + (Math.floor(Date.now() / 1000) % 70);
    const generated = generateContractorData({ cityDesired: 'Київ' });
    const [firstName, ...restName] = generated.fullName.split(' ');
    const lastName = restName.join(' ') || 'Автотест';

    const created = await telemetry.measure('0.api_create_contractor', () =>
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
    const { token: contractorToken } = await authApi.loginContractorWithOtp(phone, otp);

    telemetry.setEntity('contractorId', contractorId);
    telemetry.logStep(
        1,
        `Registered fresh ${slotLabel} via API: id=${contractorId} | categories=[${pickedCategories.map((c) => c.name).join(', ')}]`
    );

    return {
        testId,
        bundleId,
        phone,
        otp,
        contractorId,
        contractorToken,
        categories: pickedCategories.map((c) => ({ id: c.id, name: c.name })),
        baseHourlyRate,
        city: generated.cityDesired,
        shiftCfg,
        telemetry,
        cleanup,
        authApi,
        contractorsApi,
        ordersApi,
        shiftsApi,
        homeScreen,
        loginModal,
        profileScreen,
        vacancyDetailsScreen,
        myShiftsScreen,
        activeShiftScreen,
        ratingSheet,
    };
}

export interface ShiftCycleOptions {
    rateBeforeConfirm?: {
        rating: number;
        comment?: string;
    };
    afterModerationHook?: (order: { id: string; name: string }) => Promise<void>;
    beforeConfirmHook?: () => Promise<void>;
}

/**
 * Executes a full shift lifecycle purely via API (fast seeding for Shifts #1..#N):
 * HR creates vacancy -> CRM approves -> Contractor applies -> HR assigns ->
 * Contractor start -> stop -> report -> [optional HR rate] -> HR confirms agreed.
 */
export async function executeShiftCycleViaApi(
    ctx: AppRatingTestContext,
    shiftNumber: number,
    options?: ShiftCycleOptions
): Promise<void> {
    await allure.step(
        `Shift #${shiftNumber} (API): Create -> Apply -> Assign -> Work -> Report -> Confirm`,
        async () => {
            const category = ctx.categories[(shiftNumber - 1) % ctx.categories.length];
            const hourlyRate = String(ctx.baseHourlyRate + shiftNumber);

            const { order, shiftId, schedule } = await ctx.telemetry.measure(
                `s${shiftNumber}.api_hr_create_vacancy`,
                () =>
                    ctx.ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: `${ctx.testId}-S${shiftNumber}`,
                        city: ctx.city,
                        hourlyRate,
                        timingOverrides: ctx.shiftCfg,
                        trackOrder: true,
                    })
            );

            ctx.cleanup.registerIf(
                ctx.shiftCfg.cleanupAfterTest,
                `Cleanup Order S${shiftNumber} (${order.id})`,
                async () => {
                    await ctx.ordersApi.cleanupOrderAsCrm(order.id);
                }
            );

            const moderated = await ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active');
            expect(moderated.status).toBe('active');

            await ctx.shiftsApi.applyToShiftAsContractor(ctx.contractorToken, shiftId);
            const appliedShift = await pollUntil(
                () => ctx.shiftsApi.findContractorShiftForOrder(ctx.contractorToken, order.id),
                {
                    timeoutMs: 15_000,
                    intervalMs: 1000,
                    description: `Shift #${shiftNumber} (API) contractor_shift for order ${order.id}`,
                }
            );
            const contractorShiftId = appliedShift.id;

            const secRes = await ctx.shiftsApi.resolveSecurityCheckIfNeeded(ctx.contractorToken, contractorShiftId);
            expect(secRes.detail.status).toBe('applied');

            await ctx.shiftsApi.assignContractorShiftAsHr(ctx.contractorId, contractorShiftId);
            await ctx.shiftsApi.transitShiftAsContractor(ctx.contractorToken, contractorShiftId, 'start');
            await holdActiveShift(3);
            await ctx.shiftsApi.transitShiftAsContractor(ctx.contractorToken, contractorShiftId, 'stop');
            await ctx.shiftsApi.transitShiftAsContractor(ctx.contractorToken, contractorShiftId, 'report');

            if (options?.rateBeforeConfirm) {
                const { rating, comment = '' } = options.rateBeforeConfirm;
                const rated = await ctx.telemetry.measure(`s${shiftNumber}.api_hr_rate_shift`, () =>
                    ctx.shiftsApi.rateShiftAsHr(contractorShiftId, rating, comment)
                );
                expect(rated.control_rating).toBe(rating);
            }

            if (options?.beforeConfirmHook) {
                await options.beforeConfirmHook();
            }

            const agreed = await ctx.shiftsApi.confirmShiftAsHr(contractorShiftId, 'agreed');
            expect(agreed.status).toBe('agreed');

            const profile = await ctx.authApi.getContractorProfile(ctx.contractorToken);
            expect(Number(profile.completed_shifts_count ?? 0)).toBe(shiftNumber);
            ctx.telemetry.logStep(
                shiftNumber + 1,
                `Shift #${shiftNumber} (API) confirmed (agreed)${options?.rateBeforeConfirm ? ` | hr_rating=${options.rateBeforeConfirm.rating}` : ''} | order=${order.id} (${schedule.startTime}-${schedule.endTime}) | completed_shifts_count=${String(profile.completed_shifts_count)}`
            );
        }
    );
}

/**
 * Logs the test contractor into the DS iOS app UI cleanly (logging out any previous session first).
 */
export async function loginContractorInUi(ctx: AppRatingTestContext): Promise<void> {
    if (process.env.SAVE_VIDEO_PATH) {
        try {
            await startIosScreenRecording(process.env.SAVE_VIDEO_PATH);
        } catch (err) {
            console.warn(
                '[video] Failed to start iOS screen recording:',
                err instanceof Error ? err.message : String(err)
            );
        }
    }
    await ctx.telemetry.measure('ios_login_contractor', async () => {
        await relaunchApp(ctx.bundleId);
        await ctx.homeScreen.dismissOnboardingIfPresent();
        await ctx.homeScreen.waitForLoaded();

        if (!(await ctx.homeScreen.isGuest())) {
            await ctx.homeScreen.openProfileTab();
            await ctx.profileScreen.logout();
        }

        await ctx.homeScreen.openLoginModal();
        await ctx.loginModal.enterPhoneAndContinue(ctx.phone);
        await ctx.loginModal.enterOtpAndComplete(ctx.otp, ctx.bundleId);
        await ctx.homeScreen.waitForLoaded();
        expect(await ctx.homeScreen.isAuthenticated()).toBe(true);
    });
}

/**
 * Executes Shift #3: creates vacancy, approves, applies, and assigns via API (fast & zero search-feed flake),
 * then opens DS iOS UI directly on the "Зміна" tab so the contractor visually starts, works, stops,
 * and sends Shift #3 for review, followed by HR confirmation to trigger the App Rating popup.
 */
export async function executeShiftCycleInUi(
    ctx: AppRatingTestContext,
    shiftNumber: number,
    options?: ShiftCycleOptions
): Promise<void> {
    await allure.step(`Shift #${shiftNumber} (API Assign -> iOS UI Work -> HR Confirm)`, async () => {
        const category = ctx.categories[(shiftNumber - 1) % ctx.categories.length];
        const hourlyRate = String(ctx.baseHourlyRate + shiftNumber);

        const { order, shiftId, schedule } = await ctx.telemetry.measure(`s${shiftNumber}.hr_create_vacancy`, () =>
            ctx.ordersApi.createVacancyAsHr({
                categoryId: category.id,
                categoryName: category.name,
                testId: `${ctx.testId}-S${shiftNumber}`,
                city: ctx.city,
                hourlyRate,
                timingOverrides: ctx.shiftCfg,
                trackOrder: true,
            })
        );
        ctx.lastUiShiftOrderName = order.name;

        ctx.cleanup.registerIf(
            ctx.shiftCfg.cleanupAfterTest,
            `Cleanup Order S${shiftNumber} (${order.id})`,
            async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(order.id);
            }
        );

        const moderated = await ctx.telemetry.measure(`s${shiftNumber}.crm_approve_moderation`, () =>
            ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active')
        );
        expect(moderated.status).toBe('active');

        if (options?.afterModerationHook) {
            await options.afterModerationHook({ id: order.id, name: order.name });
        }

        await ctx.shiftsApi.applyToShiftAsContractor(ctx.contractorToken, shiftId);
        const appliedShift = await pollUntil(
            () => ctx.shiftsApi.findContractorShiftForOrder(ctx.contractorToken, order.id),
            {
                timeoutMs: 15_000,
                intervalMs: 1000,
                description: `Shift #${shiftNumber} contractor_shift for order ${order.id}`,
            }
        );
        const contractorShiftId = appliedShift.id;

        const secRes = await ctx.shiftsApi.resolveSecurityCheckIfNeeded(ctx.contractorToken, contractorShiftId);
        expect(secRes.detail.status).toBe('applied');

        // HR assigns contractor via API
        await ctx.telemetry.measure(`s${shiftNumber}.hr_assign`, () =>
            ctx.shiftsApi.assignContractorShiftAsHr(ctx.contractorId, contractorShiftId)
        );

        // Relaunch DS iOS -> open "Зміна" tab -> start -> hold -> stop -> send for review in UI
        await relaunchApp(ctx.bundleId);
        await ctx.homeScreen.waitForLoaded();

        await ctx.telemetry.measure(`s${shiftNumber}.ios_start_shift`, async () => {
            await ctx.homeScreen.openShiftTab();
            await ctx.activeShiftScreen.waitForStartReady();
            await ctx.activeShiftScreen.tapStartShift();
            await ctx.activeShiftScreen.waitForWorkingState();
        });

        const working = await pollUntil(
            async () => {
                const detail = await ctx.shiftsApi.getContractorShiftDetail(ctx.contractorToken, contractorShiftId);
                return detail.status === 'working' ? detail : null;
            },
            { timeoutMs: 15_000, intervalMs: 1000, description: `Shift #${shiftNumber} status == working` }
        );
        expect(working.status).toBe('working');

        await ctx.telemetry.measure(`s${shiftNumber}.hold_active_${ctx.shiftCfg.workHoldSeconds}s`, () =>
            holdActiveShift(ctx.shiftCfg.workHoldSeconds, {
                onHeartbeat: async () => {
                    await driver.getWindowRect();
                },
            })
        );

        await ctx.telemetry.measure(`s${shiftNumber}.ios_stop_and_report`, async () => {
            await ctx.activeShiftScreen.tapStopShift();
            await ctx.activeShiftScreen.waitForCompletedSummary();
            const tappedInUi = await ctx.activeShiftScreen.tapSendForReview();
            if (!tappedInUi) {
                ctx.telemetry.recordAnomaly(
                    'bug',
                    `IOS_REPORT_BUTTON_MISSING_S${shiftNumber}`,
                    `Could not locate "Відправити на перевірку" button on Shift #${shiftNumber}`
                );
                throw new Error(
                    `Failed to locate/tap "Відправити на перевірку" in iOS UI on Shift #${shiftNumber} (silent API fallback forbidden)`
                );
            }
        });

        const reported = await pollUntil(
            async () => {
                const detail = await ctx.shiftsApi.getContractorShiftDetail(ctx.contractorToken, contractorShiftId);
                return detail.status === 'reported' ? detail : null;
            },
            { timeoutMs: 15_000, intervalMs: 1000, description: `Shift #${shiftNumber} status == reported` }
        );
        expect(reported.status).toBe('reported');

        // Optional HR rating submitted BEFORE confirmation (while shift is in reported state)
        if (options?.rateBeforeConfirm) {
            const { rating, comment = '' } = options.rateBeforeConfirm;
            const rated = await ctx.telemetry.measure(`s${shiftNumber}.hr_rate_shift`, () =>
                ctx.shiftsApi.rateShiftAsHr(contractorShiftId, rating, comment)
            );
            expect(rated.control_rating).toBe(rating);
        }

        // Optional pre-confirm hook (e.g. snapshot existing Notification Center items)
        if (options?.beforeConfirmHook) {
            await options.beforeConfirmHook();
        }

        // Drain iOS syslog right before HR confirms so we capture exact post-confirm push/Firebase activity
        await drainIosSyslog();

        // HR confirms shift -> agreed
        const agreed = await ctx.telemetry.measure(`s${shiftNumber}.hr_confirm_agreed`, () =>
            ctx.shiftsApi.confirmShiftAsHr(contractorShiftId, 'agreed')
        );
        expect(agreed.status).toBe('agreed');

        const profile = await ctx.authApi.getContractorProfile(ctx.contractorToken);
        ctx.telemetry.logStep(
            shiftNumber + 1,
            `Shift #${shiftNumber} (UI) confirmed (agreed)${options?.rateBeforeConfirm ? ` | hr_rating=${options.rateBeforeConfirm.rating}` : ''} | order=${order.id} (${schedule.startTime}-${schedule.endTime}) | completed_shifts_count=${String(profile.completed_shifts_count)}`
        );
    });
}

export interface SyslogCaptureResult {
    totalLines: number;
    appLines: string[];
    firebaseOrReviewLines: string[];
    error?: string;
}

const APP_LOG_REGEX =
    /towork|flutter|runner|firebase|firestore|remoteconfig|remote_config|review|rate|rating|feedback|storekit/i;
const FIREBASE_REVIEW_REGEX =
    /firebase|firestore|remoteconfig|remote_config|in_app_review|skstorereview|storekit|rate_app|app_rating|rating_popup|feedback/i;

/**
 * Drains the iOS syslog buffer before Shift #3 confirmation so subsequent capture
 * contains only events around confirmation and the post-confirm wait window.
 */
export async function drainIosSyslog(): Promise<void> {
    try {
        await driver.getLogs('syslog');
    } catch (err) {
        console.warn(
            '[appRatingFlow] Syslog unavailable on this session:',
            err instanceof Error ? err.message : String(err)
        );
    }
}

/**
 * Captures iOS device syslog via Appium, filters app & Firebase/Review-related lines,
 * attaches them to Allure, and persists a local copy under `logs/` for bug reporting.
 */
export async function captureIosFirebaseSyslog(testId: string): Promise<SyslogCaptureResult> {
    try {
        const rawEntries = (await driver.getLogs('syslog')) as Array<{ message?: string; timestamp?: number } | string>;
        const lines = rawEntries.map((entry) =>
            typeof entry === 'string' ? entry : `${entry.timestamp ?? ''} ${entry.message ?? ''}`.trim()
        );
        const appLines = lines.filter((l) => APP_LOG_REGEX.test(l));
        const firebaseOrReviewLines = lines.filter((l) => FIREBASE_REVIEW_REGEX.test(l));

        const summary = [
            `=== iOS Syslog Capture (${testId}) ===`,
            `Total raw syslog lines: ${lines.length}`,
            `App / Flutter / Firebase matched lines: ${appLines.length}`,
            `Firebase / Firestore / RemoteConfig / InAppReview matched lines: ${firebaseOrReviewLines.length}`,
            '',
            '--- Firebase / Review / Feedback Lines ---',
            ...(firebaseOrReviewLines.length > 0 ? firebaseOrReviewLines.slice(-100) : ['(NONE FOUND)']),
            '',
            '--- Recent App / Flutter Lines (last 80) ---',
            ...(appLines.length > 0 ? appLines.slice(-80) : ['(NONE FOUND)']),
        ].join('\n');

        await allure.addAttachment(`${testId.toLowerCase()}-ios-firebase-syslog.txt`, summary, 'text/plain');

        const logsDir = path.resolve(process.cwd(), 'logs');
        fs.mkdirSync(logsDir, { recursive: true });
        fs.writeFileSync(path.join(logsDir, `${testId.toLowerCase()}-ios-firebase-syslog.txt`), summary, 'utf8');

        return { totalLines: lines.length, appLines, firebaseOrReviewLines };
    } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        await allure.addAttachment(
            `${testId.toLowerCase()}-ios-firebase-syslog.txt`,
            `Failed to capture iOS syslog: ${errorMsg}`,
            'text/plain'
        );
        return { totalLines: 0, appLines: [], firebaseOrReviewLines: [], error: errorMsg };
    }
}

/**
 * Records iOS syslog summary into telemetry, persists `logs/<testId>-telemetry.json`,
 * and attaches the JSON report to Allure (safe to call before assertions so failed runs still have full telemetry).
 */
export async function persistAndAttachRatingTelemetry(
    ctx: AppRatingTestContext,
    syslog?: SyslogCaptureResult
): Promise<void> {
    if (syslog) {
        ctx.telemetry.setEntity('iosSyslogSummary', {
            totalLines: syslog.totalLines,
            appLinesCount: syslog.appLines.length,
            firebaseOrReviewLinesCount: syslog.firebaseOrReviewLines.length,
            error: syslog.error ?? null,
        });
    }
    const report = ctx.telemetry.buildReport();
    const json = JSON.stringify(report, null, 2);
    const logsDir = path.resolve(process.cwd(), 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    fs.writeFileSync(path.join(logsDir, `${ctx.testId.toLowerCase()}-telemetry.json`), json, 'utf8');
    await allure.addAttachment(`${ctx.testId.toLowerCase()}-telemetry.json`, json, 'application/json');
}

/**
 * Checks for the "Як вам застосунок?" rating prompt after HR confirms Shift #3 (`agreed`):
 * 1. Waits briefly on the current screen in case it appears live.
 * 2. Closes the QR/"Відгук замовника" summary, navigates to "Завдання", and opens the confirmed
 *    Shift #3 card ("Зміну підтверджено") where the rating sheet is designed to trigger.
 */
export async function checkForRatingPromptAfterConfirm(ctx: AppRatingTestContext): Promise<boolean> {
    if (await ctx.ratingSheet.isRatingPromptVisible(4000)) {
        return true;
    }

    await allure.step(
        'Close QR summary and open confirmed Shift #3 in "Завдання" to trigger rating sheet',
        async () => {
            await ctx.activeShiftScreen.tapCloseSummary();
            await ctx.homeScreen.openTasksTab();
            await ctx.myShiftsScreen.waitForLoaded(10_000);
            if (ctx.lastUiShiftOrderName) {
                await ctx.myShiftsScreen.openShiftCard(ctx.lastUiShiftOrderName);
            }
        }
    );

    return ctx.ratingSheet.isRatingPromptVisible(10_000);
}
