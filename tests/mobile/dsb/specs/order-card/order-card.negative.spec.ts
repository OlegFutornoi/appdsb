import assert from 'node:assert/strict';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import {
    signOutOrderCardActor,
    startOrderCardCase,
    type OrderCardCase,
} from '@tests/mobile/dsb/specs/order-card/support/order-card.support.js';

describe('DSB mobile order cards with no selected shift — https://redmine.eco-n-tech.co.uk/issues/23703', () => {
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

    it('[DSB-ORDERCARD-005] keeps calendar selection open and creates no application for an empty selection @dsb @mutating @regression @negative', async () => {
        const { screen, openFeed, openDetails, listedApplications } = requireDefined(
            orderCard,
            'Missing order card fixture'
        );
        await openFeed();
        await openDetails();
        await screen.assertUnselected();
        const before = await screen.calendarBackground();
        await screen.tapApply();
        await screen.assertUnselected();
        const after = await screen.calendarBackground();
        assert.ok(
            after[2] > after[0] + 5 && after[2] > before[2] - 20 && after[0] < before[0] - 5,
            `Calendar background must change to blue after empty submission: ${before} → ${after}`
        );
        await screen.capture('Highlighted calendar without a selection');
        assert.deepEqual(await listedApplications(), []);
    });
});
