import assert from 'node:assert/strict';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import {
    signOutOrderCardActor,
    startOrderCardCase,
    type OrderCardCase,
} from '@tests/mobile/dsb/specs/order-card/support/order-card.support.js';
import { DsbTasksScreen } from '@dsb/screens/DsbTasksScreen.js';

describe('DSB mobile order cards and shift selection — https://redmine.eco-n-tech.co.uk/issues/23703', () => {
    let orderCard: OrderCardCase | undefined;

    beforeEach(async () => {
        orderCard = await startOrderCardCase();
        await orderCard.ensureLoggedIn();
    });

    afterEach(async () => {
        await orderCard?.teardown();
        orderCard = undefined;
    });

    after(signOutOrderCardActor);

    it('[DSB-ORDERCARD-001] shows the seeded order and weekly payout text in the feed @dsb @mutating @smoke @positive', async () => {
        const { card, screen, openFeed } = requireDefined(orderCard, 'Missing order card fixture');
        await openFeed();
        const label = await screen.readFeedCard(card.name, card.address_dict.street);
        assert.ok(label.includes(String(card.hourly_rate)), 'Feed rate should match the backend order');
        assert.ok(label.includes('₴/год'), 'Feed card should display the hourly unit');
        assert.doesNotMatch(label, /Початок:|Переваги/);
        await screen.capture('Order card in the feed');
        await screen.assertWeeklyPayout(label);
    });

    it('[DSB-ORDERCARD-002] opens the seeded order and keeps its rate visible while scrolling @dsb @mutating @regression @positive', async () => {
        const { card, screen, openFeed, openDetails } = requireDefined(orderCard, 'Missing order card fixture');
        await openFeed();
        await openDetails();
        await screen.assertStickyRate(card.hourly_rate, card.address_dict.street);
        await screen.capture('Visible rate after detail scroll');
    });

    it('[DSB-ORDERCARD-003] confirms the selected time and renders the one-shift count @dsb @mutating @regression @positive', async () => {
        const { fixture, screen, openFeed, openDetails, listedApplications } = requireDefined(
            orderCard,
            'Missing order card fixture'
        );
        await openFeed();
        await openDetails();
        await screen.openDay(fixture.dates[0], 1);
        await screen.assertTimes(['9:00-12:00', '13:00-16:00']);
        await screen.selectTime('9:00-12:00');
        await screen.assertCount(1);
        assert.deepEqual(await listedApplications(), []);
    });

    it('[DSB-ORDERCARD-004] submits exactly the shifts selected on two different days @dsb @mutating @smoke @positive', async () => {
        const { fixture, slots, screen, openFeed, openDetails, awaitApplied } = requireDefined(
            orderCard,
            'Missing order card fixture'
        );
        await openFeed();
        await openDetails();
        await screen.openDay(fixture.dates[0], 1);
        await screen.selectTime('9:00-12:00');
        await screen.openDay(fixture.dates[1], 2);
        await screen.selectTime('20:00-0:00');
        await screen.assertCount(2);
        await screen.tapApply();
        assert.equal((await awaitApplied([slots[0].id, slots[2].id])).length, 2);
        await screen.assertSuccess();
        await screen.capture('Screen after submitting two selected shifts');
    });

    it('[DSB-ORDERCARD-006] allows selecting and applying to the same slot after withdrawal @dsb @mutating @regression @positive', async () => {
        const { fixture, slots, screen, openFeed, openDetails, awaitApplied } = requireDefined(
            orderCard,
            'Missing order card fixture'
        );
        await fixture.shifts.applyToShiftsWithAnalytics(fixture.actor.token, [slots[0].id, slots[1].id]);
        const active = await awaitApplied([slots[0].id, slots[1].id]);
        const target = active.find(({ shift }) => (typeof shift === 'string' ? shift : shift?.id) === slots[0].id);
        assert.ok(target, 'Expected the first slot application before withdrawal');
        const withdrawn = await fixture.shifts.withdrawShiftRaw(fixture.actor.token, target.id, {
            reason_id: 'QA shift reselection',
        });
        assert.equal(withdrawn.status, 200);
        await awaitApplied([slots[1].id]);
        await openFeed();
        await openDetails();
        await screen.openDay(fixture.dates[0], 1);
        await screen.selectTime('9:00-12:00');
        await screen.assertCount(1);
        await screen.tapApply();
        assert.equal((await awaitApplied([slots[0].id, slots[1].id])).length, 2);
    });

    it('[DSB-ORDERCARD-007] keeps the invitation and the Shift tab reachable @dsb @mutating @regression @positive', async () => {
        const { fixture, seeded, campaign, screen } = requireDefined(orderCard, 'Missing order card fixture');
        await fixture.invites.createInviteAsCrm(seeded.order.id, fixture.contractorId);
        await campaign.openInvites();
        await new DsbTasksScreen().assertOfferCardVisible(fixture.category.name);
        await screen.openShiftTab();
    });
});
