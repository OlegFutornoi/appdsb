import fs from 'node:fs';
import path from 'node:path';

export interface TrackedTestOrder {
    orderId: string;
    env: string;
    name: string;
    testId: string;
    createdAt: string;
    shiftStart: string;
    shiftEnd: string;
    status: string;
}

const DEFAULT_TRACKER_PATH = path.resolve(process.cwd(), 'logs', 'created-test-orders.json');

export function getOrderTrackerPath(): string {
    return DEFAULT_TRACKER_PATH;
}

export function loadTrackedOrders(filePath = DEFAULT_TRACKER_PATH): TrackedTestOrder[] {
    if (!fs.existsSync(filePath)) {
        return [];
    }
    try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as unknown;
        return Array.isArray(parsed) ? (parsed as TrackedTestOrder[]) : [];
    } catch {
        return [];
    }
}

export function saveTrackedOrders(orders: TrackedTestOrder[], filePath = DEFAULT_TRACKER_PATH): void {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(orders, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpPath, filePath);
}

/**
 * Synchronous cross-process mutex (mkdir is atomic) so concurrent Playwright workers
 * cannot lose updates in the read-modify-write cycle on the tracker file.
 */
function withTrackerLock<T>(filePath: string, fn: () => T): T {
    const lockDir = `${filePath}.lock`;
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const deadline = Date.now() + 10_000;
    for (;;) {
        try {
            fs.mkdirSync(lockDir);
            break;
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
            const stat = fs.statSync(lockDir, { throwIfNoEntry: false });
            const age = stat ? Date.now() - stat.mtimeMs : 0;
            if (age > 15_000) {
                // Atomic rename prevents deleting a live lock that another worker just acquired.
                const reclaimDir = `${lockDir}.reclaim.${process.pid}.${Date.now()}`;
                try {
                    fs.renameSync(lockDir, reclaimDir);
                    fs.rmSync(reclaimDir, { recursive: true, force: true });
                } catch {
                    // Another worker already reclaimed it; retry loop.
                }
                continue;
            }
            if (Date.now() > deadline) {
                throw new Error(`Timed out after 10000ms waiting for order tracker lock: ${lockDir}`, {
                    cause: error,
                });
            }
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
        }
    }
    try {
        return fn();
    } finally {
        fs.rmSync(lockDir, { recursive: true, force: true });
    }
}

export function recordTrackedOrder(entry: TrackedTestOrder, filePath = DEFAULT_TRACKER_PATH): void {
    withTrackerLock(filePath, () => {
        const existing = loadTrackedOrders(filePath);
        const idx = existing.findIndex((o) => o.orderId === entry.orderId);
        if (idx >= 0) {
            existing[idx] = entry;
        } else {
            existing.push(entry);
        }
        saveTrackedOrders(existing, filePath);
    });
}

export function removeTrackedOrders(orderIds: string[], filePath = DEFAULT_TRACKER_PATH): void {
    const idSet = new Set(orderIds);
    withTrackerLock(filePath, () => {
        const remaining = loadTrackedOrders(filePath).filter((o) => !idSet.has(o.orderId));
        saveTrackedOrders(remaining, filePath);
    });
}
