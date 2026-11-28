/**
 * Business-domain active shift hold helper.
 * Holds an active shift for the configured duration (e.g. SHIFT_WORK_HOLD_SECONDS)
 * using real wall-clock waiting with optional heartbeat callback — avoids driver.pause() / waitForTimeout().
 */
export async function holdActiveShift(
    seconds: number,
    options?: {
        heartbeatIntervalSec?: number;
        onHeartbeat?: (elapsedSec: number, remainingSec: number) => Promise<void> | void;
    }
): Promise<{ requestedSec: number; actualElapsedMs: number }> {
    const targetMs = Math.max(1, seconds) * 1000;
    const heartbeatMs = Math.max(1, options?.heartbeatIntervalSec ?? 5) * 1000;
    const startedAt = Date.now();

    while (true) {
        const elapsedMs = Date.now() - startedAt;
        const remainingMs = targetMs - elapsedMs;
        if (remainingMs <= 0) {
            break;
        }
        const chunkMs = Math.min(remainingMs, heartbeatMs);
        await new Promise<void>((resolve) => {
            setTimeout(resolve, chunkMs);
        });
        if (options?.onHeartbeat) {
            const nowElapsed = Math.round((Date.now() - startedAt) / 1000);
            const nowRemaining = Math.max(0, Math.round((targetMs - (Date.now() - startedAt)) / 1000));
            await options.onHeartbeat(nowElapsed, nowRemaining);
        }
    }

    return {
        requestedSec: seconds,
        actualElapsedMs: Date.now() - startedAt,
    };
}
