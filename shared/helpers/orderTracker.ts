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

export function recordTrackedOrder(entry: TrackedTestOrder, filePath = DEFAULT_TRACKER_PATH): void {
    const existing = loadTrackedOrders(filePath);
    const idx = existing.findIndex((o) => o.orderId === entry.orderId);
    if (idx >= 0) {
        existing[idx] = entry;
    } else {
        existing.push(entry);
    }
    saveTrackedOrders(existing, filePath);
}

export function removeTrackedOrders(orderIds: string[], filePath = DEFAULT_TRACKER_PATH): void {
    const idSet = new Set(orderIds);
    const remaining = loadTrackedOrders(filePath).filter((o) => !idSet.has(o.orderId));
    saveTrackedOrders(remaining, filePath);
}
