import { test as base } from '@playwright/test';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { acquireSlotLease, defaultLeaseOwner, type SlotLease } from '@shared/helpers/slotLease.js';

interface ApiFixtures {
    /** Fresh per-test registry; `runAll()` is executed automatically on teardown (even after failures). */
    cleanup: CleanupRegistry;
    /** Acquire an exclusive cross-worker lease (e.g. `ds-contractor-3`); auto-released on teardown. */
    leaseSlot: (name: string) => Promise<SlotLease>;
}

export const test = base.extend<ApiFixtures>({
    // Depends on leaseSlot so leases are released only AFTER cleanup has run (teardown is reverse of setup).
    cleanup: async ({ leaseSlot }, use) => {
        void leaseSlot;
        const registry = new CleanupRegistry();
        try {
            await use(registry);
        } finally {
            await registry.runAll();
        }
    },
    leaseSlot: async ({ baseURL: _baseURL }, use, testInfo) => {
        const held: SlotLease[] = [];
        try {
            await use(async (name: string) => {
                const lease = await acquireSlotLease(name, defaultLeaseOwner(testInfo.title));
                held.push(lease);
                return lease;
            });
        } finally {
            await Promise.allSettled(held.reverse().map((lease) => lease.release()));
        }
    },
});

export { expect } from '@playwright/test';
