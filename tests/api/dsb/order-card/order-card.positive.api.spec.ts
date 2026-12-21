import { expect, test } from '@shared/fixtures/apiTest.js';
import { prepareDsbOrderCard } from '@shared/helpers/dsbOrderCardSetup.js';
import {
    activeApplications,
    activeSlotIds,
    getSeededSlots,
    parseCard,
    readFeed,
    readOrder,
    readSlots,
} from '@tests/api/dsb/order-card/support/order-card.api.support.js';

test.describe(
    'DSB order cards, detail and shift selection — https://redmine.eco-n-tech.co.uk/issues/23703',
    { tag: ['@dsb_api', '@mutating', '@regression'] },
    () => {
        test(
            '[API-DSBORDERCARD-001] returns the seeded order identity, rate and slots in the mobile feed and detail',
            { tag: ['@smoke', '@positive'] },
            async ({ cleanup, leaseSlot }) => {
                await leaseSlot('dsb-contractor-1');
                const fixture = await prepareDsbOrderCard(cleanup);
                const { order, rate } = await fixture.createOrder();
                const [feed, detail, slots] = await Promise.all([
                    readFeed(fixture),
                    readOrder(fixture, order.id),
                    readSlots(fixture, order.id),
                ]);
                const feedCard = parseCard(feed.results.find((item) => item.id === order.id));
                expect(detail).toMatchObject({ id: order.id, name: order.name, hourly_rate: Number(rate) });
                expect(feedCard).toMatchObject({
                    id: order.id,
                    name: order.name,
                    client: detail.client,
                    hourly_rate: Number(rate),
                    rate_label: detail.rate_label,
                    address_dict: detail.address_dict,
                    is_campaign_promo: detail.is_campaign_promo,
                    promo_badge_text: detail.promo_badge_text,
                });
                expect(slots.map(({ id }) => id).sort()).toEqual(
                    getSeededSlots(order)
                        .map(({ id }) => id)
                        .sort()
                );
            }
        );

        test(
            '[API-DSBORDERCARD-002] reapplies a withdrawn slot while preserving the neighboring application',
            { tag: ['@smoke', '@positive'] },
            async ({ cleanup, leaseSlot }) => {
                await leaseSlot('dsb-contractor-1');
                const fixture = await prepareDsbOrderCard(cleanup);
                const { order } = await fixture.createOrder();
                const [first, second] = getSeededSlots(order);
                const selection = [first.id, second.id].sort();
                const applied = await fixture.shifts.applyToShiftsWithAnalytics(fixture.actor.token, selection);
                expect(applied.status).toBe(200);
                expect(await activeSlotIds(fixture, order.id)).toEqual(selection);
                const initial = await activeApplications(fixture, order.id);
                const withdrawn = initial.find(({ shift }) => shift.id === first.id);
                const neighboring = initial.find(({ shift }) => shift.id === second.id);
                expect(withdrawn).toBeDefined();
                expect(neighboring).toBeDefined();

                const response = await fixture.shifts.withdrawShiftRaw(fixture.actor.token, withdrawn!.id, {
                    reason_id: 'QA shift reselection',
                });
                expect(response.status).toBe(200);
                expect(response.data).toMatchObject({ id: withdrawn!.id, status: 'withdrawn' });
                expect(await activeSlotIds(fixture, order.id)).toEqual([second.id]);

                const reapplied = await fixture.shifts.applyToShiftsWithAnalytics(fixture.actor.token, [first.id]);
                expect(reapplied.status).toBe(200);
                expect(await activeSlotIds(fixture, order.id)).toEqual(selection);
                const after = await activeApplications(fixture, order.id);
                expect(after.find(({ shift }) => shift.id === second.id)?.id).toBe(neighboring!.id);
            }
        );

        test(
            '[API-DSBORDERCARD-003] paginates two seeded address matches without duplicate orders',
            { tag: ['@boundary'] },
            async ({ cleanup, leaseSlot }) => {
                await leaseSlot('dsb-contractor-1');
                const fixture = await prepareDsbOrderCard(cleanup);
                const first = await fixture.createOrder();
                const second = await fixture.createOrder({ hourlyRate: String(Number(first.rate) + 20) });
                const detail = await readOrder(fixture, first.order.id);
                const addressFilter = { city: detail.address_dict.city, street: detail.address_dict.street };
                const page = await readFeed(fixture, addressFilter);
                const cards = page.results.map(parseCard);
                expect(cards.map(({ id }) => id)).toEqual(expect.arrayContaining([first.order.id, second.order.id]));
                for (const row of cards) {
                    expect(row.address_dict.city.toLowerCase()).toContain(addressFilter.city.toLowerCase());
                    expect(row.address_dict.street.toLowerCase()).toContain(addressFilter.street.toLowerCase());
                }
                const before = await readFeed(fixture, {
                    ...addressFilter,
                    ordering: 'hourly_rate',
                    limit: 1,
                    offset: 0,
                });
                const after = await readFeed(fixture, {
                    ...addressFilter,
                    ordering: 'hourly_rate',
                    limit: 1,
                    offset: 1,
                });
                expect(before.results).toHaveLength(1);
                expect(after.results).toHaveLength(1);
                expect(parseCard(before.results[0]).id).not.toBe(parseCard(after.results[0]).id);
                expect(before.count).toBe(after.count);
            }
        );

        test(
            '[API-DSBORDERCARD-005] includes the overnight slot at both intersecting local dates',
            { tag: ['@boundary'] },
            async ({ cleanup, leaseSlot }) => {
                await leaseSlot('dsb-contractor-1');
                const fixture = await prepareDsbOrderCard(cleanup);
                const { order } = await fixture.createOrder();
                const [first, second, night, next] = getSeededSlots(order);
                const [firstDay, secondDay, nextDay] = fixture.dates;
                const day = await readSlots(fixture, order.id, { date_start: firstDay, date_end: firstDay });
                const previousNight = await readSlots(fixture, order.id, {
                    date_start: secondDay,
                    date_end: secondDay,
                });
                const midnight = await readSlots(fixture, order.id, { date_start: nextDay, date_end: nextDay });
                expect(day.map(({ id }) => id).sort()).toEqual([first.id, second.id].sort());
                expect(previousNight.map(({ id }) => id)).toEqual([night.id]);
                expect(midnight.map(({ id }) => id).sort()).toEqual([night.id, next.id].sort());
            }
        );

        test(
            '[API-DSBORDERCARD-010] withdraws one application group and leaves another group intact',
            { tag: ['@positive'] },
            async ({ cleanup, leaseSlot }) => {
                await leaseSlot('dsb-contractor-1');
                const fixture = await prepareDsbOrderCard(cleanup);
                const { order } = await fixture.createOrder();
                const [first, second, other] = getSeededSlots(order);
                const multi = await fixture.shifts.applyToShiftsWithAnalytics(fixture.actor.token, [
                    first.id,
                    second.id,
                ]);
                expect(multi.status).toBe(200);
                const single = await fixture.shifts.applyToShiftsWithAnalytics(fixture.actor.token, [other.id]);
                expect(single.status).toBe(200);
                const applications = await activeApplications(fixture, order.id);
                expect(applications).toHaveLength(3);
                const groups = applications.filter(({ shift }) => shift.id === first.id || shift.id === second.id);
                expect(groups).toHaveLength(2);
                expect(groups[1].apply_request).toBe(groups[0].apply_request);
                const neighbor = applications.find(({ shift }) => shift.id === other.id);
                expect(neighbor).toBeDefined();
                expect(neighbor!.apply_request).not.toBe(groups[0].apply_request);
                const response = await fixture.shifts.withdrawApplyRequestRaw(fixture.actor.token, {
                    apply_request: groups[0].apply_request,
                });
                expect(response.status).toBe(200);
                expect(await activeSlotIds(fixture, order.id)).toEqual([other.id]);
                const reapplied = await fixture.shifts.applyToShiftsWithAnalytics(fixture.actor.token, [first.id]);
                expect(reapplied.status).toBe(200);
                expect(await activeSlotIds(fixture, order.id)).toEqual([first.id, other.id].sort());
            }
        );
    }
);
