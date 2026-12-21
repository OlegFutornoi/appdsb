import assert from 'node:assert/strict';
import { assertPromoFields, campaignBadge, cardContainsBadge } from '@shared/helpers/dsbBadgeCases.js';
import { assertCurrentBadgeState, ensureLoggedIn, withDsbBadgeCase } from '@shared/helpers/dsbBadgeCaseContext.js';

describe('DSB iOS promo eligibility — https://redmine.eco-n-tech.co.uk/issues/23671 · https://redmine.eco-n-tech.co.uk/issues/23656', () => {
    beforeEach(async () => {
        await ensureLoggedIn();
    });

    it('[DSB-BADGE-005] omits the badge on a visible out-of-window order and invitation @dsb @mutating @regression @negative', async () => {
        await withDsbBadgeCase('DSB-BADGE-005', async (setup, screen) => {
            const badge = campaignBadge(setup.token, 40);
            const campaign = await setup.campaign(badge);
            const promoted = await setup.order();
            const outside = await setup.order(setup.controlDate);
            const otherLocation = await setup.orderAtDifferentLocation();
            const promoInvite = await setup.invite(promoted);
            const plainInvite = await setup.invite(outside);
            assertPromoFields(promoInvite.order, { id: campaign.id, badge });
            assertPromoFields(plainInvite.order, null);
            assertPromoFields(await setup.getOrderPromo(outside.id), null);

            await screen.refresh();
            await screen.openInvites();
            assert.ok(cardContainsBadge(await screen.cardLabel(promoted), badge));
            assert.ok(!cardContainsBadge(await screen.cardLabel(outside), badge));
            await screen.capture('Out-of-window invitation');
            await screen.openFeed(outside.category);
            assert.ok(cardContainsBadge(await screen.cardLabel(promoted), badge));
            assert.ok(!cardContainsBadge(await screen.cardLabel(outside), badge));
            await screen.openDetails(outside);
            await screen.assertNoDetailBadge(badge);
            await screen.capture('Out-of-window order detail');
            assertPromoFields(await setup.getOrderPromo(otherLocation.id), null);
            await screen.refresh();
            await screen.openFeed(otherLocation.category);
            assert.ok(!cardContainsBadge(await screen.cardLabel(otherLocation), badge));
            await screen.capture('Same-day order outside the campaign location');
        });
    });

    it('[DSB-BADGE-006] removes and restores the badge when a scheduled campaign is toggled @dsb @mutating @regression @negative', async () => {
        await withDsbBadgeCase('DSB-BADGE-006', async (setup, screen) => {
            const { ctx } = setup;
            const badge = campaignBadge(setup.token, 40);
            const sentinelBadge = campaignBadge(setup.token + 'S', 39);
            const campaign = await setup.campaign(badge);
            const sentinelCampaign = await setup.campaign(sentinelBadge, setup.controlDate, setup.controlDate);
            const order = await setup.order();
            const sentinel = await setup.order(setup.controlDate);
            const invite = await setup.invite(order);
            const sentinelInvite = await setup.invite(sentinel);
            assertPromoFields(sentinelInvite.order, { id: sentinelCampaign.id, badge: sentinelBadge });
            await assertCurrentBadgeState(
                setup,
                screen,
                order,
                sentinel,
                invite.id,
                badge,
                sentinelBadge,
                campaign.id,
                true
            );
            assert.equal(
                (await ctx.promoCampaignsApi.deactivateCampaign(ctx.adminToken, campaign.id)).status,
                'disabled'
            );
            await assertCurrentBadgeState(
                setup,
                screen,
                order,
                sentinel,
                invite.id,
                badge,
                sentinelBadge,
                campaign.id,
                false
            );
            assert.equal(
                (await ctx.promoCampaignsApi.activateCampaign(ctx.adminToken, campaign.id)).status,
                'scheduled'
            );
            await assertCurrentBadgeState(
                setup,
                screen,
                order,
                sentinel,
                invite.id,
                badge,
                sentinelBadge,
                campaign.id,
                true
            );
        });
    });

    it('[DSB-BADGE-007] isolates the campaign invitation from a second contractor @dsb @mutating @regression @negative', async () => {
        await withDsbBadgeCase(
            'DSB-BADGE-007',
            async (setup, screen) => {
                const badge = campaignBadge(setup.token, 40);
                const campaign = await setup.campaign(badge);
                const order = await setup.order();
                const control = await setup.order(setup.controlDate);
                const actorB = await setup.actorB();
                const invitationA = await setup.invite(order);
                const invitationB = await setup.invite(control, actorB.id, actorB.token);
                assertPromoFields(invitationA.order, { id: campaign.id, badge });
                assertPromoFields(invitationB.order, null);
                const secondAccount = await setup.ctx.invitesApi.listMobileInviteOrders(actorB.token);
                assert.ok(secondAccount.some((invite) => invite.invite_id === invitationB.id));
                assert.ok(
                    secondAccount.every((invite) => invite.invite_id !== invitationA.id && invite.order.id !== order.id)
                );
                await screen.refresh();
                await screen.openInvites();
                assert.ok(cardContainsBadge(await screen.cardLabel(order), badge));
                await screen.capture('Recipient A campaign invitation');
            },
            true
        );
    });
});
