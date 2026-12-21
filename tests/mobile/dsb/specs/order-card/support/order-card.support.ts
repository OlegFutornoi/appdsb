import assert from 'node:assert/strict';
import { requireMobileEnv } from '@config/env.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { acquireSlotLease } from '@shared/helpers/slotLease.js';
import { prepareDsbOrderCard } from '@shared/helpers/dsbOrderCardSetup.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { DsbCampaignScreen } from '@dsb/screens/DsbCampaignScreen.js';
import { DsbHomeScreen } from '@dsb/screens/DsbHomeScreen.js';
import { DsbOrderCardScreen } from '@dsb/screens/DsbOrderCardScreen.js';
import { DsbProfileScreen } from '@dsb/screens/DsbProfileScreen.js';
import { readOrder } from '@tests/api/dsb/order-card/support/order-card.api.support.js';

async function resetApp() {
    const { DSB_BUNDLE_ID, TEST_ENV } = requireMobileEnv();
    assert.ok(DSB_BUNDLE_ID && TEST_ENV !== 'prod', 'Expected a DSB DEV or staging app');
    await relaunchApp(DSB_BUNDLE_ID);
}

async function createCase(cleanup: CleanupRegistry) {
    const fixture = await prepareDsbOrderCard(cleanup);
    const seeded = await fixture.createOrder();
    const card = await readOrder(fixture, seeded.order.id);
    const slots = [...(seeded.order.shifts ?? [])].sort((a, b) => a.date_start.localeCompare(b.date_start));
    assert.equal(slots.length, 4);
    const campaign = new DsbCampaignScreen();
    const screen = new DsbOrderCardScreen();

    async function listedApplications() {
        return fixture.shifts.listMyShiftsForOrder(fixture.actor.token, seeded.order.id);
    }

    async function awaitApplied(expectedSlotIds: string[]) {
        const expected = [...expectedSlotIds].sort();
        return pollUntil(
            async () => {
                const active = (await listedApplications()).filter(({ status }) => status === 'applied');
                const ids = active.map(({ shift }) => (typeof shift === 'string' ? shift : shift?.id)).sort();
                return ids.length === expected.length && ids.every((id, index) => id === expected[index])
                    ? active
                    : null;
            },
            { timeoutMs: 12000, intervalMs: 750, description: 'Active backend applications match selected iOS slots' }
        );
    }

    return {
        fixture,
        seeded,
        card,
        slots,
        screen,
        campaign,
        listedApplications,
        awaitApplied,
        async ensureLoggedIn() {
            await resetApp();
            await campaign.authenticate(fixture.env.contractorPhone, fixture.env.contractorOtp, fixture.tenantName);
        },
        openFeed: () => campaign.openFeed(fixture.category.name),
        openDetails: () => screen.openSeededOrder(seeded.testId),
    };
}

export async function startOrderCardCase() {
    const cleanup = new CleanupRegistry();
    const lease = await acquireSlotLease('dsb-contractor-1', 'task-23703-mobile');
    async function teardown() {
        try {
            await cleanup.runAll();
        } finally {
            await lease.release();
        }
    }
    try {
        return { ...(await createCase(cleanup)), teardown };
    } catch (error) {
        await teardown();
        throw error;
    }
}

export type OrderCardCase = Awaited<ReturnType<typeof startOrderCardCase>>;

export async function signOutOrderCardActor() {
    await resetApp();
    const home = new DsbHomeScreen();
    if (await home.isAuthenticated()) {
        await home.openProfileTab();
        await new DsbProfileScreen().logout();
    }
}
