import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { acquireSlotLease } from '@shared/helpers/slotLease.js';

test.describe('Infra — Slot Lease (cross-worker exclusivity) @ds_api @smoke @positive @prod_safe', () => {
    let rootDir: string;

    test.beforeEach(async () => {
        rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'slot-lease-'));
    });

    test.afterEach(async () => {
        await fs.rm(rootDir, { recursive: true, force: true });
    });

    test('[API-INFRA-001] should grant a lease exclusively and hand it over after release', async () => {
        const first = await acquireSlotLease('ds-contractor-3', 'a', { rootDir });
        await expect(acquireSlotLease('ds-contractor-3', 'b', { rootDir, timeoutMs: 400, pollMs: 50 })).rejects.toThrow(
            /Timed out/
        );
        await first.release();
        const second = await acquireSlotLease('ds-contractor-3', 'b', { rootDir, timeoutMs: 1000 });
        await second.release();
    });

    test('[API-INFRA-002] should reclaim a stale lease left by a dead process', async () => {
        const dir = path.join(rootDir, 'ds-contractor-2.lock');
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(
            path.join(dir, 'owner.json'),
            JSON.stringify({ pid: 2_147_483_646, owner: 'ghost', acquiredAt: Date.now() })
        );
        const lease = await acquireSlotLease('ds-contractor-2', 'live', { rootDir, timeoutMs: 1000 });
        expect(lease.name).toBe('ds-contractor-2');
        await lease.release();
    });

    test('[API-INFRA-003] should keep different slots independent', async () => {
        const a = await acquireSlotLease('ds-contractor-2', 'a', { rootDir });
        const b = await acquireSlotLease('ds-contractor-3', 'b', { rootDir, timeoutMs: 500 });
        expect([a.name, b.name]).toEqual(['ds-contractor-2', 'ds-contractor-3']);
        await Promise.all([a.release(), b.release()]);
    });
});
