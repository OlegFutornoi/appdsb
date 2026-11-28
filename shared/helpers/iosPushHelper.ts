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
    timeoutMs?: number;
    intervalMs?: number;
    openNotificationCenter?: boolean;
}

/**
 * Opens iOS Notification Center by swiping down from the top-left/center status bar area.
 */
export async function openIosNotificationCenter(): Promise<void> {
    const rect = await driver.getWindowRect();
    await driver.execute('mobile: dragFromToForDuration', {
        duration: 0.3,
        fromX: Math.round(rect.width * 0.35),
        fromY: 5,
        toX: Math.round(rect.width * 0.35),
        toY: Math.round(rect.height * 0.75),
    });
}

/**
 * Closes iOS Notification Center by swiping up from the bottom edge.
 */
export async function closeIosNotificationCenter(): Promise<void> {
    const rect = await driver.getWindowRect();
    await driver.execute('mobile: dragFromToForDuration', {
        duration: 0.25,
        fromX: Math.round(rect.width * 0.5),
        fromY: Math.round(rect.height - 20),
        toX: Math.round(rect.width * 0.5),
        toY: Math.round(rect.height * 0.15),
    });
}

/**
 * Reads all currently visible iOS system notification banners (`XCUIElementTypeNotification`).
 * Splits label/value into `title` and `body` (iOS concatenates them with newlines or commas).
 */
export async function readVisibleIosPushNotifications(): Promise<IosPushNotification[]> {
    const elements = await $$('-ios predicate string:type == "XCUIElementTypeNotification"');
    const results: IosPushNotification[] = [];

    for (const el of elements) {
        const label = (await el.getAttribute('label')) || '';
        const value = (await el.getAttribute('value')) || '';
        const rawText = [label, value].filter(Boolean).join('\n').trim();
        if (!rawText) continue;

        const lines = rawText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
        const title = lines[0] || '';
        const body = lines.slice(1).join(' ').trim();
        results.push({ title, body, rawText });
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
                        const visible = await readVisibleIosPushNotifications();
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
                    await closeIosNotificationCenter();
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

    async capture(step: string, options: { openNotificationCenter?: boolean } = {}): Promise<CollectedIosPush[]> {
        const { openNotificationCenter = false } = options;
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
                    await closeIosNotificationCenter();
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
