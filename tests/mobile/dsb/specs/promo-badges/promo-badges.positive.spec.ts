import assert from 'node:assert/strict';
import { assertLengthOnOrderSurfaces, ensureLoggedIn, withDsbBadgeCase } from '@shared/helpers/dsbBadgeCaseContext.js';
import { assertPromoFields, campaignBadge, cardContainsBadge } from '@shared/helpers/dsbBadgeCases.js';
import { formatKyivIsoDate } from '@shared/helpers/dsbBadgeCases.js';

describe('DSB iOS promo badges — https://redmine.eco-n-tech.co.uk/issues/23671 · https://redmine.eco-n-tech.co.uk/issues/23656', () => {
    beforeEach(async () => {
        await ensureLoggedIn();
    });

    it('[DSB-BADGE-001] shows a scheduled campaign in the feed before kickoff @dsb @mutating @smoke @positive', async () => {
        await withDsbBadgeCase('DSB-BADGE-001', async (setup, screen) => {
            const badge = campaignBadge(setup.token, 39);
            const campaign = await setup.campaign(badge);
            const order = await setup.order();
            assert.equal(campaign.status, 'scheduled');
            assertPromoFields(await setup.getOrderPromo(order.id), {
                id: campaign.id,
                badge,
            });
            await screen.refresh();
            await screen.openFeed(order.category);
            assert.ok(cardContainsBadge(await screen.cardLabel(order), badge));
            await screen.capture('Scheduled campaign in the feed');
        });
    });

    it('[DSB-BADGE-002] shows the API badge in order details and its invitation @dsb @mutating @regression @positive', async () => {
        await withDsbBadgeCase('DSB-BADGE-002', async (setup, screen) => {
            const badge = campaignBadge(setup.token, 40);
            const campaign = await setup.campaign(badge);
            const order = await setup.order();
            const invite = await setup.invite(order);
            assertPromoFields(invite.order, { id: campaign.id, badge });
            assertPromoFields(
                (await setup.ctx.invitesApi.getMobileInviteDetail(setup.ctx.contractorToken, invite.id)).order,
                { id: campaign.id, badge }
            );
            await screen.refresh();
            await screen.openInvites();
            assert.ok(cardContainsBadge(await screen.cardLabel(order), badge));
            await screen.capture('Scheduled campaign invitation');
            await screen.openFeed(order.category);
            await screen.openDetails(order);
            await screen.assertDetailBadge(badge);
            await screen.capture('Scheduled campaign detail');
        });
    });

    it('[DSB-BADGE-003] shows all 1 badge characters on each order surface @dsb @mutating @regression @boundary', async () => {
        await assertLengthOnOrderSurfaces('DSB-BADGE-003', 1);
    });

    it('[DSB-BADGE-010] shows all 39 badge characters on each order surface @dsb @mutating @regression @boundary', async () => {
        await assertLengthOnOrderSurfaces('DSB-BADGE-010', 39);
    });

    it('[DSB-BADGE-011] shows all 40 badge characters on each order surface @dsb @mutating @regression @boundary', async () => {
        await assertLengthOnOrderSurfaces('DSB-BADGE-011', 40);
    });

    it('[DSB-BADGE-008] applies the badge only to eligible shifts in a mixed order @dsb @mutating @regression @boundary', async () => {
        await withDsbBadgeCase('DSB-BADGE-008', async (setup, screen) => {
            const badge = campaignBadge(setup.token, 39);
            const campaign = await setup.campaign(badge);
            const order = await setup.order(setup.date, [setup.controlDate]);
            const invite = await setup.invite(order);
            const shifts = await setup.listShiftPromos(order.id);
            const invited = await setup.ctx.invitesApi.listMobileInviteShifts(setup.ctx.contractorToken, invite.id);
            assert.equal(shifts.length, 2);
            assert.deepEqual(invited.map((shift) => shift.id).sort(), shifts.map((shift) => shift.id).sort());
            const starts = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Europe/Kyiv',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            });
            assert.deepEqual(shifts.map((shift) => starts.format(new Date(shift.date_start))).sort(), [
                setup.date,
                setup.controlDate,
            ]);
            for (const shift of shifts) {
                const expected =
                    starts.format(new Date(shift.date_start)) === setup.date ? { id: campaign.id, badge } : null;
                assertPromoFields(shift, expected);
                const corresponding = invited.find((item) => item.id === shift.id);
                assert.ok(corresponding);
                assertPromoFields(corresponding, expected);
            }
            await screen.refresh();
            await screen.openInvites();
            assert.ok(cardContainsBadge(await screen.cardLabel(order), badge));
            await screen.capture('Mixed-order invitation badge');
            await screen.openFeed(order.category);
            await screen.openDetails(order);
            await screen.assertDetailBadge(badge);
            await screen.capture('Mixed-order shift picker reference');
        });
    });

    it('[DSB-BADGE-009] shows the badge during an active campaign @dsb @mutating @regression @positive', async () => {
        await withDsbBadgeCase('DSB-BADGE-009', async (setup, screen) => {
            const { ctx, hr } = setup;
            const list = await ctx.promoCampaignsApi.listCampaigns(ctx.adminToken, { status: 'active', limit: 100 });
            assert.equal(list.next, null, 'Active campaign fixture lookup exceeded one page');
            const active = await Promise.all(
                list.results.map(({ id }) => ctx.promoCampaignsApi.getCampaign(ctx.adminToken, id))
            );
            const tomorrow = formatKyivIsoDate(1);
            const campaign = active.find(
                (candidate) =>
                    candidate.status === 'active' &&
                    candidate.date_from <= tomorrow &&
                    candidate.date_to >= tomorrow &&
                    candidate.locations.some(({ id }) => id === hr.company.id)
            );
            assert.ok(campaign, 'The configured QA store needs an active campaign covering tomorrow');
            const order = await setup.order(tomorrow);
            const detail = await setup.getOrderPromo(order.id);
            assert.equal(detail.is_campaign_promo, true);
            assert.equal(detail.promo_badge_text, campaign.badge_text);
            assert.equal(detail.promo_campaign?.id, campaign.id);
            await screen.refresh();
            await screen.openFeed(order.category);
            assert.ok(cardContainsBadge(await screen.cardLabel(order), campaign.badge_text));
            await screen.capture('Active campaign before the scheduled shift');
        });
    });
});
