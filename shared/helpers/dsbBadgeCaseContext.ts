import { assertPromoFields, campaignBadge, cardContainsBadge } from '@shared/helpers/dsbBadgeCases.js';
import { pollUntil } from '@shared/helpers/polling.js';
import assert from 'node:assert/strict';
import { requireMobileEnv } from '@config/env.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { createDsbBadgeSetup, type DsbBadgeSetup, type BadgeOrder } from '@shared/helpers/dsbBadgeSetup.js';
import { acquireSlotLease } from '@shared/helpers/slotLease.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { DsbCampaignScreen } from '@dsb/screens/DsbCampaignScreen.js';

export async function ensureLoggedIn(): Promise<void> {
    const { DSB_BUNDLE_ID, TEST_ENV } = requireMobileEnv();
    assert.notEqual(TEST_ENV, 'prod');
    assert.ok(DSB_BUNDLE_ID, 'Missing DSB bundle ID');
    const cleanup = new CleanupRegistry();
    const setup = await createDsbBadgeSetup(cleanup);
    await relaunchApp(DSB_BUNDLE_ID);
    await new DsbCampaignScreen().authenticate(
        setup.ctx.env.contractorPhone,
        setup.ctx.env.contractorOtp,
        setup.tenant.name
    );
}

export async function withDsbBadgeCase(
    testId: string,
    run: (setup: DsbBadgeSetup, screen: DsbCampaignScreen, cleanup: CleanupRegistry) => Promise<void>,
    otherContractor = false
): Promise<void> {
    const { DSB_BUNDLE_ID, TEST_ENV } = requireMobileEnv();
    assert.notEqual(TEST_ENV, 'prod');
    assert.ok(DSB_BUNDLE_ID, 'Missing DSB bundle ID');
    const cleanup = new CleanupRegistry();
    const primary = await acquireSlotLease('dsb-contractor-1', testId);
    try {
        const secondary = otherContractor ? await acquireSlotLease('dsb-contractor-2', testId) : null;
        try {
            const setup = await createDsbBadgeSetup(cleanup);
            const screen = new DsbCampaignScreen();
            await run(setup, screen, cleanup);
        } finally {
            try {
                await cleanup.runAll();
            } finally {
                await secondary?.release();
            }
        }
    } finally {
        await primary.release();
    }
}

export async function assertLengthOnOrderSurfaces(id: string, length: number): Promise<void> {
    await withDsbBadgeCase(id, async (setup, screen) => {
        const badge = campaignBadge(setup.token, length, length === 40);
        const campaign = await setup.campaign(badge);
        const order = await setup.order();
        const invite = await setup.invite(order);
        assertPromoFields(invite.order, { id: campaign.id, badge });
        await screen.refresh();
        await screen.openInvites();
        assert.ok(cardContainsBadge(await screen.cardLabel(order), badge));
        await screen.capture(`${length} characters on the invite`);
        await screen.openFeed(order.category);
        assert.ok(cardContainsBadge(await screen.cardLabel(order), badge));
        await screen.capture(`${length} characters in the feed`);
        await screen.openDetails(order);
        await screen.assertDetailBadge(badge);
        await screen.capture(`${length} characters in details`);
    });
}

export async function assertCurrentBadgeState(
    setup: DsbBadgeSetup,
    screen: DsbCampaignScreen,
    order: BadgeOrder,
    sentinel: BadgeOrder,
    inviteId: string,
    badge: string,
    sentinelBadge: string,
    campaignId: string,
    enabled: boolean
): Promise<void> {
    const { ctx } = setup;
    const expected = enabled ? { id: campaignId, badge } : null;
    const detail = await pollUntil(
        async () => {
            const result = await setup.getOrderPromo(order.id);
            return result.is_campaign_promo === enabled ? result : null;
        },
        { timeoutMs: 15000, intervalMs: 1000, description: 'Scheduled campaign toggle state' }
    );
    assertPromoFields(detail, expected);
    assertPromoFields((await ctx.invitesApi.getMobileInviteDetail(ctx.contractorToken, inviteId)).order, expected);
    await screen.refresh();
    await screen.openInvites();
    assert.ok(cardContainsBadge(await screen.cardLabel(sentinel), sentinelBadge));
    await screen.openInvites();
    assert.equal(cardContainsBadge(await screen.cardLabel(order), badge), enabled);
    await screen.openFeed(order.category);
    assert.ok(cardContainsBadge(await screen.cardLabel(sentinel), sentinelBadge));
    await screen.openFeed(order.category);
    assert.equal(cardContainsBadge(await screen.cardLabel(order), badge), enabled);
    await screen.openDetails(order);
    if (enabled) {
        await screen.assertDetailBadge(badge);
    } else {
        await screen.assertNoDetailBadge(badge);
    }
    await screen.capture(enabled ? 'Campaign badge enabled' : 'Campaign badge cleared after disable');
}
