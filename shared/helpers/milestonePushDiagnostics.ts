import fs from 'node:fs';
import path from 'node:path';
import allure from '@wdio/allure-reporter';
import { driver } from '@wdio/globals';
import type { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import type { WsNotification } from '@shared/api/common/schemas/notification.schema.js';
import type { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';
import {
    closeIosNotificationCenter,
    openIosNotificationCenter,
    readVisibleIosPushNotifications,
    type IosPushNotification,
} from '@shared/helpers/iosPushHelper.js';
import { pollUntil } from '@shared/helpers/polling.js';

export const FIFTH_SHIFT_MILESTONE_KEYWORDS = [
    'надійний',
    'виконавець',
    '5 завдань',
    'бездоганно',
    'рейтинг зростає',
    'так тримати',
    '🏆',
    'fifth_finished_shift',
    'notify_completed_shift',
] as const;

const PUSH_SYSLOG_REGEX =
    /apsd|springboard|usernotifications|unnotification|firebase|messaging|fcm|remote.?notification|push|towork|fifth_finished_shift|notify_completed_shift|надійний|виконавець|5 завдань/i;

const MILESTONE_SYSLOG_REGEX =
    /fifth_finished_shift|notify_completed_shift|надійний|5 завдань|бездоганно|рейтинг зростає|так тримати|🏆/i;

const NEW_JOB_CONTROL_KEYWORDS = [
    'нову роботу',
    'нова робота',
    'знайшли',
    'пропозиц',
    'ваканс',
    'нове завдання',
] as const;

export interface ControlPushCheckResult {
    orderId: string;
    orderName: string;
    newIosPushes: IosPushNotification[];
    matchedControlPush: IosPushNotification | null;
    matchedKeywords: string[];
    toworkRemoteNotifSyslogLines: string[];
    receivedOnDevice: boolean;
}

export interface DeviceTokenCheckResult {
    status: number;
    registered: boolean;
    deviceCount: number;
    devices: unknown[];
}

export interface PushSyslogCaptureResult {
    totalLines: number;
    pushRelatedLines: string[];
    milestoneMatchedLines: string[];
    error?: string;
}

export type MilestonePushVerdictStatus = 'DELIVERED' | 'DISPATCHED_SYSLOG_ONLY' | 'NOT_RECEIVED_BUG';

export interface MilestonePushEvidence {
    deviceToken: DeviceTokenCheckResult;
    foregroundPushes: IosPushNotification[];
    notificationCenterNewPushes: IosPushNotification[];
    allNewIosPushes: IosPushNotification[];
    matchedMilestonePush: IosPushNotification | null;
    matchedKeywords: string[];
    wsContractorNotifications: WsNotification[];
    syslog: PushSyslogCaptureResult;
    verdict: MilestonePushVerdictStatus;
}

/**
 * Checks if a push notification matches the FIFTH_FINISHED_SHIFT milestone copy
 * (exact or fuzzy Ukrainian/key match).
 */
export function matchMilestoneKeywords(text: string): string[] {
    const lower = text.toLowerCase();
    return FIFTH_SHIFT_MILESTONE_KEYWORDS.filter((kw) => lower.includes(kw.toLowerCase()));
}

/**
 * Checks if a push notification matches the "new job / offer found" control push
 * sent immediately after CRM approves a vacancy (`change-status -> active`).
 */
export function matchNewJobControlKeywords(text: string): string[] {
    const lower = text.toLowerCase();
    return NEW_JOB_CONTROL_KEYWORDS.filter((kw) => lower.includes(kw.toLowerCase()));
}

/**
 * Non-blocking canary check: right after HR creates a vacancy and CRM approves it (`active`),
 * verifies whether the "we found a new job for you" push arrives on this iPhone
 * (via foreground banner, iOS Notification Center screenshot/read, and iOS APNs syslog for `com.towork`).
 */
export async function verifyControlPushAfterModeration(params: {
    orderId: string;
    orderName: string;
    bundleId?: string;
    preModerationSnapshot: Set<string>;
    telemetry: E2eTelemetry;
    pollTimeoutMs?: number;
}): Promise<ControlPushCheckResult> {
    const { orderId, orderName, bundleId, preModerationSnapshot, telemetry, pollTimeoutMs = 15_000 } = params;

    return allure.step('Canary Push Check: New Job / Offer Push after CRM Moderation Approval', async () => {
        const collected = new Map<string, IosPushNotification>();
        const seen = new Set<string>(preModerationSnapshot);

        try {
            for (const p of await readVisibleIosPushNotifications()) {
                if (!seen.has(p.rawText)) {
                    seen.add(p.rawText);
                    collected.set(p.rawText, p);
                }
            }
        } catch (err) {
            console.warn('[pushDiag] Foreground read failed:', err instanceof Error ? err.message : String(err));
        }

        try {
            await openIosNotificationCenter();
            try {
                await pollUntil(
                    async () => {
                        const visible = await readVisibleIosPushNotifications();
                        for (const p of visible) {
                            if (!seen.has(p.rawText)) {
                                seen.add(p.rawText);
                                collected.set(p.rawText, p);
                            }
                        }
                        const all = [...collected.values()];
                        const uniqueOrderToken = orderName.trim().slice(-12).toLowerCase();
                        const match = all.find(
                            (p) =>
                                matchNewJobControlKeywords(p.rawText).length > 0 ||
                                (uniqueOrderToken.length >= 6 && p.rawText.toLowerCase().includes(uniqueOrderToken))
                        );
                        return match ?? null;
                    },
                    {
                        timeoutMs: pollTimeoutMs,
                        intervalMs: 2000,
                        description: 'Control push ("new job found") in iOS Notification Center',
                    }
                );
            } catch {
                for (const p of await readVisibleIosPushNotifications()) {
                    if (!seen.has(p.rawText)) {
                        seen.add(p.rawText);
                        collected.set(p.rawText, p);
                    }
                }
            }

            const ncPng = await driver.takeScreenshot();
            await allure.addAttachment(
                '02-control-push-after-moderation.png',
                Buffer.from(ncPng, 'base64'),
                'image/png'
            );
        } finally {
            try {
                await closeIosNotificationCenter(bundleId);
            } catch (err) {
                console.warn(
                    '[pushDiag] Failed to close Notification Center:',
                    err instanceof Error ? err.message : String(err)
                );
            }
        }

        const newIosPushes = [...collected.values()];
        let matchedControlPush: IosPushNotification | null = null;
        let matchedKeywords: string[] = [];
        const uniqueOrderToken = orderName.trim().slice(-12).toLowerCase();
        for (const p of newIosPushes) {
            const kws = matchNewJobControlKeywords(p.rawText);
            if (
                kws.length > 0 ||
                (uniqueOrderToken.length >= 6 && p.rawText.toLowerCase().includes(uniqueOrderToken))
            ) {
                matchedControlPush = p;
                matchedKeywords = kws;
                break;
            }
        }

        // Check syslog for ANY remote APNs notification delivered to com.towork (diagnostic evidence only)
        let toworkRemoteNotifSyslogLines: string[];
        try {
            const rawEntries = (await driver.getLogs('syslog')) as Array<
                { message?: string; timestamp?: number } | string
            >;
            const lines = rawEntries.map((entry) =>
                typeof entry === 'string' ? entry : `${entry.timestamp ?? ''} ${entry.message ?? ''}`.trim()
            );
            toworkRemoteNotifSyslogLines = lines
                .filter((l) => /received remote notification|usernotificationscore/i.test(l) && /towork/i.test(l))
                .map((l) =>
                    l.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer ***').replace(/\+380\d{5}(\d{4})/g, '+380*****$1')
                );
        } catch {
            toworkRemoteNotifSyslogLines = [];
        }

        // Require an actual visible iOS push notification — never pass solely on generic syslog lines.
        const receivedOnDevice = matchedControlPush !== null;
        const result: ControlPushCheckResult = {
            orderId,
            orderName,
            newIosPushes,
            matchedControlPush,
            matchedKeywords,
            toworkRemoteNotifSyslogLines,
            receivedOnDevice,
        };

        telemetry.setEntity('controlPushAfterModeration', result);
        telemetry.logStep(
            50,
            `Control Push (after CRM moderation) -> receivedOnDevice=${receivedOnDevice} | newIosPushes=${newIosPushes.length} | toworkSyslogNotifs=${toworkRemoteNotifSyslogLines.length}${matchedControlPush ? ` | title="${matchedControlPush.title}"` : ''}`
        );
        await allure.addAttachment(
            'control-push-after-moderation.json',
            JSON.stringify(result, null, 2),
            'application/json'
        );
        return result;
    });
}

/**
 * Polls `GET /v1/notifications/uids/` after iOS login to verify that the iPhone
 * registered its APNs/FCM push token with the backend before Shift #5 is confirmed.
 */
export async function verifyDevicePushTokenRegistered(
    notificationsApi: NotificationsApi,
    contractorToken: string,
    telemetry: E2eTelemetry,
    timeoutMs = 10_000
): Promise<DeviceTokenCheckResult> {
    return allure.step('Verify iOS push device token registration (GET /v1/notifications/uids/)', async () => {
        let lastResult: DeviceTokenCheckResult = { status: 0, registered: false, deviceCount: 0, devices: [] };
        try {
            lastResult = await pollUntil(
                async () => {
                    const res = await notificationsApi.listDeviceUids(contractorToken);
                    lastResult = {
                        status: res.status,
                        registered: res.devices.length > 0,
                        deviceCount: res.devices.length,
                        devices: res.devices,
                    };
                    return lastResult.registered ? lastResult : null;
                },
                {
                    timeoutMs,
                    intervalMs: 1000,
                    description: 'contractor push device UID registration',
                }
            );
        } catch (err) {
            console.warn(
                '[pushDiag] Device token poll timed out (keeping lastResult for forensic diagnosis):',
                err instanceof Error ? err.message : String(err)
            );
        }

        telemetry.setEntity('devicePushTokenCheck', {
            status: lastResult.status,
            registered: lastResult.registered,
            deviceCount: lastResult.deviceCount,
        });
        if (!lastResult.registered) {
            telemetry.recordAnomaly(
                'warning',
                'IOS_DEVICE_PUSH_TOKEN_NOT_REGISTERED',
                `GET /v1/notifications/uids/ returned status=${lastResult.status}, count=0 after iOS login`
            );
        }
        await allure.addAttachment(
            'device-push-token-check.json',
            JSON.stringify(lastResult, null, 2),
            'application/json'
        );
        return lastResult;
    });
}

/**
 * Snapshots currently visible iOS Notification Center banners so post-event
 * verification only inspects newly arrived pushes, then returns focus to `returnBundleId`.
 */
export async function snapshotExistingIosPushes(returnBundleId?: string): Promise<Set<string>> {
    const seen = new Set<string>();
    try {
        await openIosNotificationCenter(true);
        const visible = await readVisibleIosPushNotifications();
        for (const p of visible) {
            seen.add(p.rawText);
        }
    } catch (err) {
        console.warn('[pushDiag] Non-blocking snapshot failed:', err instanceof Error ? err.message : String(err));
    } finally {
        try {
            await closeIosNotificationCenter(returnBundleId);
        } catch (err) {
            console.warn(
                '[pushDiag] Failed to close Notification Center:',
                err instanceof Error ? err.message : String(err)
            );
        }
    }
    return seen;
}

/**
 * Captures iOS device syslog focused on APNs (`apsd`), SpringBoard, UNUserNotificationCenter,
 * FCM/Firebase, and `FIFTH_FINISHED_SHIFT` keywords; persists to `logs/` and attaches to Allure.
 */
export async function captureIosPushSyslog(testId: string): Promise<PushSyslogCaptureResult> {
    try {
        const rawEntries = (await driver.getLogs('syslog')) as Array<{ message?: string; timestamp?: number } | string>;
        const lines = rawEntries.map((entry) =>
            typeof entry === 'string' ? entry : `${entry.timestamp ?? ''} ${entry.message ?? ''}`.trim()
        );
        const pushRelatedLines = lines.filter((l) => PUSH_SYSLOG_REGEX.test(l));
        const milestoneMatchedLines = lines.filter((l) => MILESTONE_SYSLOG_REGEX.test(l));

        const summary = [
            `=== iOS Push Forensic Syslog (${testId}) ===`,
            `Total raw syslog lines: ${lines.length}`,
            `Push / APNs / FCM / Towork matched lines: ${pushRelatedLines.length}`,
            `FIFTH_FINISHED_SHIFT keyword matched lines: ${milestoneMatchedLines.length}`,
            '',
            '--- Milestone Keyword Lines ---',
            ...(milestoneMatchedLines.length > 0 ? milestoneMatchedLines.slice(-100) : ['(NONE FOUND)']),
            '',
            '--- Push / APNs / FCM / Towork Lines (last 150) ---',
            ...(pushRelatedLines.length > 0 ? pushRelatedLines.slice(-150) : ['(NONE FOUND)']),
        ].join('\n');

        await allure.addAttachment(`${testId.toLowerCase()}-ios-push-syslog.txt`, summary, 'text/plain');
        const logsDir = path.resolve(process.cwd(), 'logs');
        fs.mkdirSync(logsDir, { recursive: true });
        fs.writeFileSync(path.join(logsDir, `${testId.toLowerCase()}-ios-push-syslog.txt`), summary, 'utf8');

        return { totalLines: lines.length, pushRelatedLines, milestoneMatchedLines };
    } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        await allure.addAttachment(
            `${testId.toLowerCase()}-ios-push-syslog.txt`,
            `Failed to capture iOS push syslog: ${errorMsg}`,
            'text/plain'
        );
        return { totalLines: 0, pushRelatedLines: [], milestoneMatchedLines: [], error: errorMsg };
    }
}

/**
 * Executes the full 5-layer forensic verification for the FIFTH_FINISHED_SHIFT push:
 * 1. Device token check result (passed in)
 * 2. Foreground iOS banner check
 * 3. iOS Notification Center swipe-down + screenshot + polling for new pushes
 * 4. Contractor WS notifications (`GET /v1/ws/notifications/`)
 * 5. iOS syslog (`apsd` / `FCM` / `UNNotification`)
 */
export async function collectMilestonePushEvidence(params: {
    testId: string;
    bundleId?: string;
    deviceToken: DeviceTokenCheckResult;
    preConfirmPushSnapshot: Set<string>;
    notificationsApi: NotificationsApi;
    contractorToken: string;
    telemetry: E2eTelemetry;
    pollTimeoutMs?: number;
}): Promise<MilestonePushEvidence> {
    const {
        testId,
        bundleId,
        deviceToken,
        preConfirmPushSnapshot,
        notificationsApi,
        contractorToken,
        telemetry,
        pollTimeoutMs = 20_000,
    } = params;

    return allure.step('5-Layer Forensic Push Verification (FIFTH_FINISHED_SHIFT)', async () => {
        // Layer 2: Foreground banners
        let foregroundPushes: IosPushNotification[];
        try {
            const visibleFg = await readVisibleIosPushNotifications();
            foregroundPushes = visibleFg.filter((p) => !preConfirmPushSnapshot.has(p.rawText));
        } catch {
            foregroundPushes = [];
        }

        // Layer 3: iOS Notification Center poll + screenshot
        const notificationCenterNewPushes: IosPushNotification[] = [];
        const seenNc = new Set<string>(preConfirmPushSnapshot);
        try {
            await openIosNotificationCenter();
            try {
                await pollUntil(
                    async () => {
                        const visible = await readVisibleIosPushNotifications();
                        for (const p of visible) {
                            if (!seenNc.has(p.rawText)) {
                                seenNc.add(p.rawText);
                                notificationCenterNewPushes.push(p);
                            }
                        }
                        const matched = notificationCenterNewPushes.find(
                            (p) => matchMilestoneKeywords(p.rawText).length > 0
                        );
                        return matched ?? null;
                    },
                    {
                        timeoutMs: pollTimeoutMs,
                        intervalMs: 2000,
                        description: 'FIFTH_FINISHED_SHIFT push in iOS Notification Center',
                    }
                );
            } catch {
                // Capture whatever pushes arrived even if milestone push never matched
                const finalVisible = await readVisibleIosPushNotifications();
                for (const p of finalVisible) {
                    if (!seenNc.has(p.rawText)) {
                        seenNc.add(p.rawText);
                        notificationCenterNewPushes.push(p);
                    }
                }
            }

            const ncPng = await driver.takeScreenshot();
            await allure.addAttachment('04-ios-notification-center.png', Buffer.from(ncPng, 'base64'), 'image/png');
        } finally {
            try {
                await closeIosNotificationCenter(bundleId);
            } catch (err) {
                console.warn(
                    '[pushDiag] Failed to close Notification Center:',
                    err instanceof Error ? err.message : String(err)
                );
            }
        }

        // Deduplicate all new iOS pushes across foreground + Notification Center
        const allNewMap = new Map<string, IosPushNotification>();
        for (const p of [...foregroundPushes, ...notificationCenterNewPushes]) {
            allNewMap.set(p.rawText, p);
        }
        const allNewIosPushes = [...allNewMap.values()];

        let matchedMilestonePush: IosPushNotification | null = null;
        let matchedKeywords: string[] = [];
        for (const p of allNewIosPushes) {
            const kws = matchMilestoneKeywords(p.rawText);
            if (kws.length > 0) {
                matchedMilestonePush = p;
                matchedKeywords = kws;
                break;
            }
        }

        // Layer 4: Contractor WS notifications check
        const wsRes = await notificationsApi.listRecent('contractor', { limit: 20, contractorToken });
        const wsContractorNotifications = wsRes.items;

        // Layer 5: iOS push syslog capture
        const syslog = await captureIosPushSyslog(testId);

        let verdict: MilestonePushVerdictStatus = 'NOT_RECEIVED_BUG';
        if (matchedMilestonePush) {
            verdict = 'DELIVERED';
        } else if (syslog.milestoneMatchedLines.length > 0) {
            verdict = 'DISPATCHED_SYSLOG_ONLY';
        }

        const evidence: MilestonePushEvidence = {
            deviceToken,
            foregroundPushes,
            notificationCenterNewPushes,
            allNewIosPushes,
            matchedMilestonePush,
            matchedKeywords,
            wsContractorNotifications,
            syslog,
            verdict,
        };

        telemetry.setEntity('milestonePushEvidence', {
            verdict,
            deviceTokenRegistered: deviceToken.registered,
            deviceCount: deviceToken.deviceCount,
            newIosPushesCount: allNewIosPushes.length,
            newIosPushes: allNewIosPushes,
            matchedMilestonePush,
            matchedKeywords,
            wsContractorNotificationsCount: wsContractorNotifications.length,
            syslogPushLinesCount: syslog.pushRelatedLines.length,
            syslogMilestoneLinesCount: syslog.milestoneMatchedLines.length,
        });

        if (verdict !== 'DELIVERED') {
            telemetry.recordAnomaly(
                'bug',
                'FIFTH_FINISHED_SHIFT_PUSH_NOT_DELIVERED',
                `Verdict=${verdict} | deviceTokenRegistered=${deviceToken.registered} | newIosPushes=${allNewIosPushes.length} | syslogMilestoneLines=${syslog.milestoneMatchedLines.length}`
            );
        }

        const evidenceJson = JSON.stringify(evidence, null, 2);
        await allure.addAttachment(`${testId.toLowerCase()}-push-evidence.json`, evidenceJson, 'application/json');
        const logsDir = path.resolve(process.cwd(), 'logs');
        fs.mkdirSync(logsDir, { recursive: true });
        fs.writeFileSync(path.join(logsDir, `${testId.toLowerCase()}-push-evidence.json`), evidenceJson, 'utf8');

        return evidence;
    });
}

export interface BeatAlignedSchedule {
    dateStr: string;
    startTime: string;
    endTime: string;
    nextBeatTickIso: string;
    nextBeatTickMs: number;
    waitUntilBeatMs: number;
}

/**
 * Computes a short shift schedule aligned precisely to the next Celery Beat 5-minute tick
 * (`:00, :05, :10, ...`) so time-based Beat notifications (e.g. `REMINDER_END` at `date_end - 5m`)
 * trigger in ~1–5 minutes instead of waiting 4 hours.
 */
export function computeNextBeatAlignedSchedule(options?: {
    minLeadSeconds?: number;
    endOffsetMinutesAfterBeat?: number;
}): BeatAlignedSchedule {
    const minLeadSeconds = options?.minLeadSeconds ?? 90;
    const endOffsetMinutesAfterBeat = options?.endOffsetMinutesAfterBeat ?? 5;
    const fiveMinMs = 5 * 60_000;

    const now = new Date();
    const earliestBeatMs = now.getTime() + minLeadSeconds * 1000;
    const nextBeatTickMs = Math.ceil(earliestBeatMs / fiveMinMs) * fiveMinMs;

    const startDate = new Date(now.getTime() + 60_000);
    const endDate = new Date(nextBeatTickMs + endOffsetMinutesAfterBeat * 60_000);

    const fmtDate = (d: Date): string => d.toLocaleDateString('en-CA', { timeZone: 'Europe/Kyiv' });
    const fmtTime = (d: Date): string =>
        d
            .toLocaleTimeString('en-GB', {
                timeZone: 'Europe/Kyiv',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
            })
            .replace(/^24:/, '00:');

    const startDateStr = fmtDate(startDate);
    const endDateStr = fmtDate(endDate);
    if (endDateStr !== startDateStr) {
        throw new Error(
            `Beat-aligned short shift crosses Kyiv midnight (${startDateStr} ${fmtTime(startDate)} -> ${endDateStr} ${fmtTime(endDate)}). Re-run after 00:00 Europe/Kyiv.`
        );
    }

    return {
        dateStr: startDateStr,
        startTime: fmtTime(startDate),
        endTime: fmtTime(endDate),
        nextBeatTickIso: new Date(nextBeatTickMs).toISOString(),
        nextBeatTickMs,
        waitUntilBeatMs: Math.max(0, nextBeatTickMs - Date.now()),
    };
}

export interface WaitForAppPushResult {
    delivered: boolean;
    matchedPush: IosPushNotification | null;
    matchedKeywords: string[];
    allNewIosPushes: IosPushNotification[];
    toworkRemoteNotifSyslogLines: string[];
    waitDurationMs: number;
}

/**
 * Reusable binary PASS/FAIL iOS push waiter for any DS push notification test.
 * Activates SpringBoard, opens Notification Center once, polls for a new push matching
 * `expectedKeywords`, captures screenshot + iOS APNs syslog, and returns focus to `bundleId`.
 */
export async function waitForAppPush(params: {
    testId: string;
    pushName: string;
    bundleId: string;
    expectedKeywords: readonly string[];
    preEventSnapshot: ReadonlySet<string>;
    telemetry: E2eTelemetry;
    timeoutMs: number;
    intervalMs?: number;
    screenshotName?: string;
}): Promise<WaitForAppPushResult> {
    const {
        testId,
        pushName,
        bundleId,
        expectedKeywords,
        preEventSnapshot,
        telemetry,
        timeoutMs,
        intervalMs = 4000,
        screenshotName = 'ios-push-notification-center.png',
    } = params;

    return allure.step(`Wait for iOS Push "${pushName}" (timeout ${Math.round(timeoutMs / 1000)}s)`, async () => {
        const startedAt = Date.now();
        const collected = new Map<string, IosPushNotification>();
        const seen = new Set<string>(preEventSnapshot);

        const matchKeywords = (text: string): string[] => {
            const lower = text.toLowerCase();
            return expectedKeywords.filter((kw) => lower.includes(kw.toLowerCase()));
        };

        try {
            await openIosNotificationCenter(true);
            try {
                await pollUntil(
                    async () => {
                        const visible = await readVisibleIosPushNotifications();
                        for (const p of visible) {
                            if (!seen.has(p.rawText)) {
                                seen.add(p.rawText);
                                collected.set(p.rawText, p);
                            }
                        }
                        const match = [...collected.values()].find((p) => matchKeywords(p.rawText).length > 0);
                        return match ?? null;
                    },
                    {
                        timeoutMs,
                        intervalMs,
                        description: `iOS push "${pushName}" matching [${expectedKeywords.join(', ')}]`,
                    }
                );
            } catch {
                for (const p of await readVisibleIosPushNotifications()) {
                    if (!seen.has(p.rawText)) {
                        seen.add(p.rawText);
                        collected.set(p.rawText, p);
                    }
                }
            }

            const png = await driver.takeScreenshot();
            await allure.addAttachment(screenshotName, Buffer.from(png, 'base64'), 'image/png');
        } finally {
            try {
                await closeIosNotificationCenter(bundleId);
            } catch (err) {
                console.warn(
                    '[pushDiag] Failed to close Notification Center:',
                    err instanceof Error ? err.message : String(err)
                );
            }
        }

        const allNewIosPushes = [...collected.values()];
        let matchedPush: IosPushNotification | null = null;
        let matchedKeywords: string[] = [];
        for (const p of allNewIosPushes) {
            const kws = matchKeywords(p.rawText);
            if (kws.length > 0) {
                matchedPush = p;
                matchedKeywords = kws;
                break;
            }
        }

        let toworkRemoteNotifSyslogLines: string[];
        try {
            const rawEntries = (await driver.getLogs('syslog')) as Array<
                { message?: string; timestamp?: number } | string
            >;
            const lines = rawEntries.map((entry) =>
                typeof entry === 'string' ? entry : `${entry.timestamp ?? ''} ${entry.message ?? ''}`.trim()
            );
            toworkRemoteNotifSyslogLines = lines.filter(
                (l) => /received remote notification|usernotificationscore/i.test(l) && /towork/i.test(l)
            );
        } catch {
            toworkRemoteNotifSyslogLines = [];
        }

        const waitDurationMs = Date.now() - startedAt;
        const delivered = matchedPush !== null;
        const result: WaitForAppPushResult = {
            delivered,
            matchedPush,
            matchedKeywords,
            allNewIosPushes,
            toworkRemoteNotifSyslogLines,
            waitDurationMs,
        };

        telemetry.setEntity(`pushCheck_${pushName}`, {
            delivered,
            matchedPush,
            matchedKeywords,
            newIosPushesCount: allNewIosPushes.length,
            toworkSyslogLinesCount: toworkRemoteNotifSyslogLines.length,
            waitDurationMs,
        });
        telemetry.logStep(
            60,
            `Push "${pushName}" -> delivered=${delivered} (${Math.round(waitDurationMs / 1000)}s) | newIosPushes=${allNewIosPushes.length} | toworkSyslogNotifs=${toworkRemoteNotifSyslogLines.length}${matchedPush ? ` | text="${matchedPush.rawText}"` : ''}`
        );

        const json = JSON.stringify(result, null, 2);
        await allure.addAttachment(
            `${testId.toLowerCase()}-${pushName.toLowerCase()}-push.json`,
            json,
            'application/json'
        );
        const logsDir = path.resolve(process.cwd(), 'logs');
        fs.mkdirSync(logsDir, { recursive: true });
        fs.writeFileSync(
            path.join(logsDir, `${testId.toLowerCase()}-${pushName.toLowerCase()}-push.json`),
            json,
            'utf8'
        );

        return result;
    });
}

export interface SoundPushSyslogResult {
    totalLines: number;
    soundRelatedLines: string[];
    orderInviteCafLines: string[];
    apsdToworkLines: string[];
    error?: string;
}

const SOUND_PUSH_SYSLOG_REGEX =
    /order_invite|\.caf\b|aps\.sound|hasSound|soundName|sound\b|tone|TLAlert|ToneLibrary|BulletinBoard|usernotifications|UNNotification|apsd|com\.towork|FirebaseMessaging|didReceiveRemoteNotification|AudioServices|SystemSound/i;

const ORDER_INVITE_CAF_REGEX = /order_invite\.caf|order_invite/i;

function sanitizeSyslogLine(line: string): string {
    return line
        .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [MASKED]')
        .replace(/\+380\d{9}\b/g, '+380[MASKED]')
        .replace(/(sessionid|csrfmiddlewaretoken|access_token|refresh_token)=[^;\s&]+/gi, '$1=[MASKED]')
        .replace(/\b[A-Za-z0-9_-]{20,}:[A-Za-z0-9_-]{40,}\b/g, '[FCM_TOKEN_MASKED]')
        .replace(/\b[0-9a-f]{64}\b/gi, '[APNS_TOKEN_MASKED]');
}

/**
 * Captures sanitized iOS syslog lines related to APNs payload sound (`order_invite.caf`, `TLAlert`,
 * `usernotifications`, `apsd`, `com.towork`) and persists a forensic dump in `logs/`.
 */
export async function captureIosSoundPushSyslog(testId: string, label: string): Promise<SoundPushSyslogResult> {
    try {
        const rawEntries = (await driver.getLogs('syslog')) as Array<{ message?: string; timestamp?: number } | string>;
        const lines = rawEntries.map((entry) =>
            sanitizeSyslogLine(
                typeof entry === 'string' ? entry : `${entry.timestamp ?? ''} ${entry.message ?? ''}`.trim()
            )
        );
        const soundRelatedLines = lines.filter((l) => SOUND_PUSH_SYSLOG_REGEX.test(l));
        const orderInviteCafLines = lines.filter((l) => /com\.towork/i.test(l) && ORDER_INVITE_CAF_REGEX.test(l));
        const apsdToworkLines = lines.filter(
            (l) => /com\.towork/i.test(l) && /apsd|notif|push|sound|alert|tone|user|bulletin|deliver|receiv/i.test(l)
        );

        const report = [
            `=== iOS Push Sound Forensic Syslog (${testId} / ${label}) ===`,
            `Total raw syslog lines: ${lines.length}`,
            `com.towork order_invite / .caf matched lines: ${orderInviteCafLines.length}`,
            `com.towork APNs / UNServer / sound / alert lines: ${apsdToworkLines.length}`,
            `All sound/push related lines: ${soundRelatedLines.length}`,
            '',
            '--- com.towork order_invite / .caf Lines ---',
            ...(orderInviteCafLines.length > 0 ? orderInviteCafLines.slice(-100) : ['(NONE FOUND)']),
            '',
            '--- com.towork APNs / UNServer / Sound / Alert Lines (last 200) ---',
            ...(apsdToworkLines.length > 0 ? apsdToworkLines.slice(-200) : ['(NONE FOUND)']),
            '',
            '--- Sound / UNNotification / apsd Lines (last 200) ---',
            ...(soundRelatedLines.length > 0 ? soundRelatedLines.slice(-200) : ['(NONE FOUND)']),
        ].join('\n');

        const fileName = `${testId.toLowerCase()}-${label.toLowerCase()}-sound-syslog.txt`;
        await allure.addAttachment(fileName, report, 'text/plain');
        const logsDir = path.resolve(process.cwd(), 'logs');
        fs.mkdirSync(logsDir, { recursive: true });
        fs.writeFileSync(path.join(logsDir, fileName), report, 'utf8');

        return {
            totalLines: lines.length,
            soundRelatedLines,
            orderInviteCafLines,
            apsdToworkLines,
        };
    } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        return { totalLines: 0, soundRelatedLines: [], orderInviteCafLines: [], apsdToworkLines: [], error: errorMsg };
    }
}
