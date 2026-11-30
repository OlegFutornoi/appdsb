import allure from '@wdio/allure-reporter';
import { $$, driver } from '@wdio/globals';
import { pollUntil } from '@shared/helpers/polling.js';

export interface IosPushNotification {
    title: string;
    body: string;
    rawText: string;
}

export interface WaitForIosPushOptions {
    titleContains?: string;
    bodyContains?: string;
    anyOfKeywords?: readonly string[];
    appNameHint?: string;
    bundleId?: string;
    preExistingRawTexts?: ReadonlySet<string>;
    timeoutMs?: number;
    intervalMs?: number;
    openNotificationCenter?: boolean;
}

const SPRINGBOARD_BUNDLE_ID = 'com.apple.springboard';

/**
 * Switches WDA's active inspection context to SpringBoard so iOS Notification Center
 * and system push banners (`NotificationCell` / `XCUIElementTypeNotification`) are accessible.
 */
export async function activateSpringBoard(): Promise<void> {
    await driver.execute('mobile: activateApp', { bundleId: SPRINGBOARD_BUNDLE_ID });
}

/**
 * Returns WDA focus back to the app under test.
 */
export async function returnToApp(bundleId: string): Promise<void> {
    await driver.execute('mobile: activateApp', { bundleId });
}

/**
 * Opens iOS Notification Center by activating SpringBoard (optional) and swiping down
 * from the top-left status bar (clock) area to avoid Dynamic Island / notch interference.
 */
export async function openIosNotificationCenter(useSpringBoard = true): Promise<void> {
    if (useSpringBoard) {
        try {
            await activateSpringBoard();
        } catch {
            // Fall back to direct swipe if SpringBoard activation is unavailable
        }
    }
    const rect = await driver.getWindowRect();
    await driver.execute('mobile: dragFromToForDuration', {
        duration: 0.35,
        fromX: Math.round(rect.width * 0.15),
        fromY: 1,
        toX: Math.round(rect.width * 0.15),
        toY: Math.round(rect.height * 0.8),
    });
}

/**
 * Closes iOS Notification Center by swiping up from the bottom edge and optionally
 * returning focus to `returnBundleId`.
 */
export async function closeIosNotificationCenter(returnBundleId?: string): Promise<void> {
    const rect = await driver.getWindowRect();
    await driver.execute('mobile: dragFromToForDuration', {
        duration: 0.25,
        fromX: Math.round(rect.width * 0.5),
        fromY: Math.round(rect.height - 20),
        toX: Math.round(rect.width * 0.5),
        toY: Math.round(rect.height * 0.15),
    });
    if (returnBundleId) {
        try {
            await returnToApp(returnBundleId);
        } catch {
            // ignore return errors
        }
    }
}

/**
 * Reads all currently visible iOS notification banners and Notification Center cards.
 * Supports both live foreground banners (`XCUIElementTypeNotification`) and SpringBoard
 * Notification Center cells (`NotificationCell` / `NotificationShortLookView`).
 */
export async function readVisibleIosPushNotifications(inNotificationCenter = true): Promise<IosPushNotification[]> {
    const clauses = [
        'type == "XCUIElementTypeNotification"',
        'name == "NotificationCell"',
        'name CONTAINS "NotificationShortLookView"',
    ];
    // Only use generic XCUIElementTypeCell matching inside SpringBoard Notification Center to avoid foreground DS banners
    if (inNotificationCenter) {
        clauses.push(
            '(type == "XCUIElementTypeCell" AND (label CONTAINS "До Справи" OR label CONTAINS "ДоСправи" OR label CONTAINS "towork"))'
        );
    }
    const predicate = clauses.join(' OR ');

    const elements = await $$(`-ios predicate string:${predicate}`);
    const results: IosPushNotification[] = [];
    const seen = new Set<string>();

    for (const el of elements) {
        try {
            const label = (await el.getAttribute('label')) || '';
            const value = (await el.getAttribute('value')) || '';
            const rawText = [label, value].filter(Boolean).join('\n').trim();
            if (!rawText || seen.has(rawText)) continue;
            seen.add(rawText);

            // iOS NotificationCell labels are often comma-separated ("До Справи, Title, Body, now") or newline-separated
            const parts = rawText
                .split(/\r?\n/)
                .map((l) => l.trim())
                .filter(Boolean);
            const title = parts[0] || '';
            const body = parts.slice(1).join(' ').trim();
            results.push({ title, body, rawText });
        } catch {
            // Skip stale elements if a transient iOS banner auto-dismissed mid-read
        }
    }

    return results;
}

/**
 * Polls iOS Notification Center (or foreground banners) until a push notification matching
 * `titleContains` / `bodyContains` appears, returning its parsed `{ title, body, rawText }`.
 */
export async function waitForIosPushNotification(options: WaitForIosPushOptions): Promise<IosPushNotification> {
    const {
        titleContains,
        bodyContains,
        timeoutMs = 20_000,
        intervalMs = 2000,
        openNotificationCenter = true,
    } = options;

    return allure.step(
        `Wait for iOS push notification (title="${titleContains ?? '*'}", body="${bodyContains ?? '*'}")`,
        async () => {
            if (openNotificationCenter) {
                await openIosNotificationCenter();
            }

            try {
                const matched = await pollUntil(
                    async () => {
                        const visible = await readVisibleIosPushNotifications(openNotificationCenter);
                        return (
                            visible.find((n) => {
                                const titleOk =
                                    !titleContains ||
                                    n.title.toLowerCase().includes(titleContains.toLowerCase()) ||
                                    n.rawText.toLowerCase().includes(titleContains.toLowerCase());
                                const bodyOk =
                                    !bodyContains ||
                                    n.body.toLowerCase().includes(bodyContains.toLowerCase()) ||
                                    n.rawText.toLowerCase().includes(bodyContains.toLowerCase());
                                return titleOk && bodyOk;
                            }) ?? null
                        );
                    },
                    {
                        timeoutMs,
                        intervalMs,
                        description: `iOS push notification (title="${titleContains ?? '*'}", body="${bodyContains ?? '*'}")`,
                    }
                );

                await allure.addAttachment(
                    'Matched iOS Push Notification',
                    JSON.stringify(matched, null, 2),
                    'application/json'
                );
                return matched;
            } finally {
                if (openNotificationCenter) {
                    await closeIosNotificationCenter(options.bundleId);
                }
            }
        }
    );
}

export interface CollectedIosPush extends IosPushNotification {
    step: string;
    capturedAt: string;
}

/**
 * Non-blocking push collector for E2E tests.
 * Captures any visible iOS push notifications at key steps without failing the test if none arrive,
 * and produces a consolidated summary report at the end of the test.
 */
export class IosPushCollector {
    private readonly items: CollectedIosPush[] = [];
    private readonly seen = new Set<string>();

    async capture(
        step: string,
        options: { openNotificationCenter?: boolean; returnBundleId?: string } = {}
    ): Promise<CollectedIosPush[]> {
        const { openNotificationCenter = false, returnBundleId } = options;
        const newlyCaptured: CollectedIosPush[] = [];

        try {
            if (openNotificationCenter) {
                await openIosNotificationCenter();
            }
            const visible = await readVisibleIosPushNotifications();
            for (const n of visible) {
                if (!this.seen.has(n.rawText)) {
                    this.seen.add(n.rawText);
                    const entry: CollectedIosPush = {
                        step,
                        title: n.title,
                        body: n.body,
                        rawText: n.rawText,
                        capturedAt: new Date().toISOString(),
                    };
                    this.items.push(entry);
                    newlyCaptured.push(entry);
                }
            }
        } catch {
            // Non-blocking: never fail the test if Notification Center is unavailable
        } finally {
            if (openNotificationCenter) {
                try {
                    await closeIosNotificationCenter(returnBundleId);
                } catch {
                    // ignore close errors
                }
            }
        }

        return newlyCaptured;
    }

    getAll(): CollectedIosPush[] {
        return [...this.items];
    }

    async attachReport(): Promise<void> {
        const report = {
            totalCaptured: this.items.length,
            pushes: this.items,
        };
        await allure.addAttachment(
            'iOS Push Notifications Report',
            JSON.stringify(report, null, 2),
            'application/json'
        );
    }
}
