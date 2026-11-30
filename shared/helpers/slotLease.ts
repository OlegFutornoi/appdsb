import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/**
 * Cross-process lease for scarce test resources (e.g. fixed OTP contractor phones).
 * Atomic via `mkdir`; stale leases (dead PID or older than `staleMs`) are reclaimed automatically.
 * Lets Playwright run with workers > 1 without two specs deleting/re-registering the same contractor.
 */
export interface SlotLeaseOptions {
    /** Max time to wait for the lease. Default 5 min. */
    timeoutMs?: number;
    /** A lease older than this is considered abandoned. Default 15 min. */
    staleMs?: number;
    /** Poll interval. Default 250 ms. */
    pollMs?: number;
    /** Override lock root (tests). Default `<repo>/.locks/slots`. */
    rootDir?: string;
}

export interface SlotLease {
    readonly name: string;
    release(): Promise<void>;
}

interface LeaseOwner {
    leaseId: string;
    pid: number;
    owner: string;
    acquiredAt: number;
}

const DEFAULT_ROOT = path.resolve(process.cwd(), '.locks', 'slots');

function isPidAlive(pid: number): boolean {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return (error as NodeJS.ErrnoException).code === 'EPERM';
    }
}

async function readOwner(dir: string): Promise<LeaseOwner | null> {
    try {
        return JSON.parse(await fs.readFile(path.join(dir, 'owner.json'), 'utf8')) as LeaseOwner;
    } catch {
        return null;
    }
}

async function isStale(dir: string, staleMs: number): Promise<boolean> {
    const owner = await readOwner(dir);
    if (!owner) {
        // owner.json not written yet (race) or corrupt — judge by directory age
        const stat = await fs.stat(dir).catch(() => null);
        return stat ? Date.now() - stat.mtimeMs > 10_000 : false;
    }
    return !isPidAlive(owner.pid) || Date.now() - owner.acquiredAt > staleMs;
}

export async function acquireSlotLease(
    name: string,
    owner = 'test',
    options: SlotLeaseOptions = {}
): Promise<SlotLease> {
    const { timeoutMs = 300_000, staleMs = 900_000, pollMs = 250, rootDir = DEFAULT_ROOT } = options;
    const safeName = name.replace(/[^a-zA-Z0-9_.-]/g, '_');
    const dir = path.join(rootDir, `${safeName}.lock`);
    await fs.mkdir(rootDir, { recursive: true });

    const deadline = Date.now() + timeoutMs;
    for (;;) {
        try {
            await fs.mkdir(dir);
            const leaseId = crypto.randomUUID();
            const payload: LeaseOwner = { leaseId, pid: process.pid, owner, acquiredAt: Date.now() };
            const ownerFile = path.join(dir, 'owner.json');
            const tmpOwner = `${ownerFile}.${process.pid}.${leaseId}.tmp`;
            await fs.writeFile(tmpOwner, JSON.stringify(payload));
            await fs.rename(tmpOwner, ownerFile);
            let released = false;
            return {
                name,
                async release() {
                    if (released) return;
                    released = true;
                    const current = await readOwner(dir);
                    if (current && current.leaseId !== leaseId) {
                        return;
                    }
                    await fs.rm(dir, { recursive: true, force: true });
                },
            };
        } catch (error) {
            const code = (error as NodeJS.ErrnoException).code;
            if (code !== 'EEXIST')
                throw new Error(`Slot lease "${name}" failed: ${code ?? String(error)}`, { cause: error });
            if (await isStale(dir, staleMs)) {
                // Atomic rename ensures we never delete a fresh lock acquired by another worker.
                const reclaimDir = `${dir}.reclaim.${process.pid}.${crypto.randomUUID()}`;
                try {
                    await fs.rename(dir, reclaimDir);
                    await fs.rm(reclaimDir, { recursive: true, force: true });
                } catch {
                    // Another worker reclaimed or released it first.
                }
                continue;
            }
            const remaining = deadline - Date.now();
            if (remaining <= 0) {
                const current = await readOwner(dir);
                throw new Error(
                    `Timed out after ${timeoutMs}ms waiting for slot lease "${name}" (held by ${current?.owner ?? 'unknown'}, pid=${current?.pid ?? '?'})`,
                    { cause: error }
                );
            }
            await new Promise((resolve) => setTimeout(resolve, Math.min(pollMs, remaining)));
        }
    }
}

/** Helper for scripts: stable owner label. */
export function defaultLeaseOwner(testTitle?: string): string {
    return `${os.hostname()}:${process.pid}${testTitle ? `:${testTitle}` : ''}`;
}
