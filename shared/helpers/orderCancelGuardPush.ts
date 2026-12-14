import {
    closeIosNotificationCenter,
    openIosNotificationCenter,
    readVisibleIosPushNotifications,
    type IosPushNotification,
} from '@shared/helpers/iosPushHelper.js';
import { pollUntil } from '@shared/helpers/polling.js';

export async function collectNewIosPushesSince(
    bundleId: string,
    baselineRawTexts: ReadonlySet<string>,
    timeoutMs: number
): Promise<IosPushNotification[]> {
    try {
        return await pollUntil(
            async () => {
                await openIosNotificationCenter(true);
                const visible = await readVisibleIosPushNotifications(true);
                const fresh = visible.filter((n) => !baselineRawTexts.has(n.rawText));
                return fresh.length > 0 ? fresh : null;
            },
            {
                timeoutMs,
                intervalMs: 2500,
                description: 'iOS cancel push notification in Notification Center',
            }
        );
    } catch {
        return [];
    } finally {
        await closeIosNotificationCenter(bundleId);
    }
}

/**
 * Waits a real stabilization window (`settleMs`) polling iOS Notification Center
 * to detect if any duplicate push arrives beyond `expectedCount` (`AP-012` / `AP-015`).
 * Returns all fresh pushes observed at the end of the settle window.
 */
export async function settleAndCountNewIosPushes(
    bundleId: string,
    baselineRawTexts: ReadonlySet<string>,
    expectedCount: number,
    settleMs = 6_000
): Promise<IosPushNotification[]> {
    let latestFresh: IosPushNotification[] = [];
    try {
        await pollUntil(
            async () => {
                await openIosNotificationCenter(true);
                const visible = await readVisibleIosPushNotifications(true);
                latestFresh = visible.filter((n) => !baselineRawTexts.has(n.rawText));
                return latestFresh.length > expectedCount ? latestFresh : null;
            },
            {
                timeoutMs: settleMs,
                intervalMs: 2000,
                description: `dedup settle window (expecting <= ${expectedCount} push)`,
            }
        );
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.includes('Timed out')) {
            throw err;
        }
    } finally {
        await closeIosNotificationCenter(bundleId);
    }
    return latestFresh;
}
