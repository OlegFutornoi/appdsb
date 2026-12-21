import { expect, test } from '@shared/fixtures/apiTest.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { prepareDsbOrderCard } from '@shared/helpers/dsbOrderCardSetup.js';
import {
    activeSlotIds,
    applyErrorSchema,
    contractorShiftsPath,
    detailErrorSchema,
    emptyApplySchema,
    getSeededSlots,
    invalidApplyBodies,
    orderPath,
    readFeed,
    readOrder,
    readSlots,
} from '@tests/api/dsb/order-card/support/order-card.api.support.js';

test.describe(
    'DSB mobile order and shift API negatives — https://redmine.eco-n-tech.co.uk/issues/23703',
    { tag: ['@dsb_api', '@mutating', '@regression', '@negative'] },
    () => {
        test('[API-DSBORDERCARD-004] returns an empty address search and rejects an unknown order ID', async ({
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('dsb-contractor-1');
            const fixture = await prepareDsbOrderCard(cleanup);
            const { order, testId } = await fixture.createOrder();
            const card = await readOrder(fixture, order.id);
            const control = await readFeed(fixture, { street: card.address_dict.street });
            expect(control.results.map(({ id }) => id)).toContain(order.id);
            const noMatch = await readFeed(fixture, { search: testId });
            expect(noMatch.count).toBe(0);
            expect(noMatch.results).toEqual([]);
            const missing = await fixture.client.get(orderPath + '00000000-0000-0000-0000-000000000000/');
            expect(missing.status).toBe(404);
            assertSchema(detailErrorSchema, missing.data, 'Unknown mobile order');
        });

        test(
            '[API-DSBORDERCARD-006] handles absent and invalid shift date filters without a server error',
            { tag: ['@boundary'] },
            async ({ cleanup, leaseSlot }) => {
                await leaseSlot('dsb-contractor-1');
                const fixture = await prepareDsbOrderCard(cleanup);
                const { order } = await fixture.createOrder({ emptyFirstDay: true });
                const [firstDay, secondDay] = fixture.dates;
                const available = await readSlots(fixture, order.id);
                expect(available.map(({ id }) => id).sort()).toEqual(
                    getSeededSlots(order)
                        .map(({ id }) => id)
                        .sort()
                );
                expect(await readSlots(fixture, order.id, { date_start: firstDay, date_end: firstDay })).toEqual([]);
                expect(await readSlots(fixture, order.id, { date_start: secondDay, date_end: firstDay })).toEqual([]);
                const invalid = await fixture.client.get(`${orderPath}${order.id}/shifts/`, {
                    query: { date_start: 'invalid-date' },
                });
                expect(invalid.status, 'Invalid date must yield a client validation response').toBe(400);
                expect(typeof invalid.data, 'Validation error should use the structured API response').toBe('object');
            }
        );

        test(
            '[API-DSBORDERCARD-007] rejects malformed apply payloads and keeps an empty selection side-effect free',
            { tag: ['@boundary'] },
            async ({ cleanup, leaseSlot }) => {
                await leaseSlot('dsb-contractor-1');
                const fixture = await prepareDsbOrderCard(cleanup);
                const { order } = await fixture.createOrder();
                const [shift] = getSeededSlots(order);
                for (const { name, body } of invalidApplyBodies) {
                    const response = await fixture.client.post(contractorShiftsPath + 'apply/', body);
                    expect(response.status, name).toBe(400);
                    assertSchema(applyErrorSchema, response.data, name);
                    expect(await activeSlotIds(fixture, order.id), name).toEqual([]);
                }
                const empty = await fixture.client.post(contractorShiftsPath + 'apply/', { shifts: [] });
                expect(empty.status).toBe(200);
                assertSchema(emptyApplySchema, empty.data, 'Empty apply response');
                expect(await activeSlotIds(fixture, order.id)).toEqual([]);
                const valid = await fixture.shifts.applyToShiftsWithAnalytics(fixture.actor.token, [shift.id]);
                expect(valid.status).toBe(200);
                expect(await activeSlotIds(fixture, order.id)).toEqual([shift.id]);
            }
        );

        test('[API-DSBORDERCARD-008] rejects mixed orders and mixed eligibility atomically', async ({
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('dsb-contractor-1');
            const fixture = await prepareDsbOrderCard(cleanup);
            const { order: first } = await fixture.createOrder();
            const { order: second } = await fixture.createOrder({ emptyFirstDay: true });
            const [firstSlot, nextSlot] = getSeededSlots(first);
            const [otherSlot] = getSeededSlots(second);
            const mixed = await fixture.client.post(contractorShiftsPath + 'apply/', {
                shifts: [firstSlot.id, otherSlot.id],
            });
            expect(mixed.status).toBe(400);
            assertSchema(applyErrorSchema, mixed.data, 'Cross-order apply response');
            expect(await activeSlotIds(fixture, first.id)).toEqual([]);
            expect(await activeSlotIds(fixture, second.id)).toEqual([]);
            const control = await fixture.shifts.applyToShiftsWithAnalytics(fixture.actor.token, [firstSlot.id]);
            expect(control.status).toBe(200);
            const again = await fixture.client.post(contractorShiftsPath + 'apply/', {
                shifts: [firstSlot.id, nextSlot.id],
            });
            expect(again.status).toBe(400);
            assertSchema(applyErrorSchema, again.data, 'Mixed eligibility apply response');
            expect(await activeSlotIds(fixture, first.id)).toEqual([firstSlot.id]);
        });

        test('[API-DSBORDERCARD-009] rejects a selection that became unavailable when the order was deactivated', async ({
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('dsb-contractor-1');
            const fixture = await prepareDsbOrderCard(cleanup);
            const seeded = await fixture.createOrder();
            const [first] = getSeededSlots(seeded.order);
            expect((await readSlots(fixture, seeded.order.id)).map(({ id }) => id)).toContain(first.id);
            await seeded.deactivate();
            const result = await fixture.client.post(contractorShiftsPath + 'apply/', { shifts: [first.id] });
            expect(result.status).toBe(400);
            assertSchema(applyErrorSchema, result.data, 'Deactivated order apply response');
            expect(await activeSlotIds(fixture, seeded.order.id)).toEqual([]);
        });

        test('[API-DSBORDERCARD-011] does not create duplicate active applications for repeated shift IDs', async ({
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('dsb-contractor-1');
            const fixture = await prepareDsbOrderCard(cleanup);
            const { order } = await fixture.createOrder();
            const [batchSlot, parallelSlot] = getSeededSlots(order);
            await fixture.client.post(contractorShiftsPath + 'apply/', { shifts: [batchSlot.id, batchSlot.id] });
            const afterBatch = await activeSlotIds(fixture, order.id);
            expect
                .soft(
                    afterBatch.filter((id) => id === batchSlot.id).length,
                    'One ID repeated in a request must not create two applications'
                )
                .toBeLessThanOrEqual(1);
            const concurrent = await Promise.all([
                fixture.client.post(contractorShiftsPath + 'apply/', { shifts: [parallelSlot.id] }),
                fixture.client.post(contractorShiftsPath + 'apply/', { shifts: [parallelSlot.id] }),
            ]);
            expect.soft(concurrent.map(({ status }) => status).sort()).toEqual([200, 400]);
            const afterConcurrent = await activeSlotIds(fixture, order.id);
            expect.soft(afterConcurrent.filter((id) => id === parallelSlot.id)).toEqual([parallelSlot.id]);
            const replay = await fixture.client.post(contractorShiftsPath + 'apply/', { shifts: [parallelSlot.id] });
            expect(replay.status).toBe(400);
            assertSchema(applyErrorSchema, replay.data, 'Repeated apply response');
            expect(await activeSlotIds(fixture, order.id)).toEqual(afterConcurrent);
        });

        test(
            '[API-DSBORDERCARD-012] protects authenticated access and separates the two actors’ lists',
            { tag: ['@security'] },
            async ({ cleanup, leaseSlot }) => {
                await leaseSlot('dsb-contractor-1');
                await leaseSlot('dsb-contractor-2');
                const fixture = await prepareDsbOrderCard(cleanup);
                const actorB = await fixture.loginSecondActor();
                const { order } = await fixture.createOrder();
                const [shift] = getSeededSlots(order);
                const results = await Promise.all([
                    fixture.publicClient.get(orderPath + 'open/'),
                    fixture.publicClient.get(`${orderPath}${order.id}/`),
                    fixture.publicClient.post(contractorShiftsPath + 'apply/', { shifts: [shift.id] }),
                ]);
                for (const result of results) {
                    expect(result.status).toBe(401);
                    assertSchema(detailErrorSchema, result.data, 'Unauthenticated response');
                }
                expect(await activeSlotIds(fixture, order.id)).toEqual([]);
                const submitted = await fixture.shifts.applyToShiftsWithAnalytics(fixture.actor.token, [shift.id]);
                expect(submitted.status).toBe(200);
                expect(await activeSlotIds(fixture, order.id)).toEqual([shift.id]);
                expect(await fixture.shifts.listMyShiftsForOrder(actorB.token, order.id)).toEqual([]);
            }
        );
    }
);
