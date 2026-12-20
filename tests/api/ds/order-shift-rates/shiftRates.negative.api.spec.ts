import { test, expect } from '@tests/api/ds/order-shift-rates/support/shiftRates.fixture.js';
import { randomUUID } from 'node:crypto';
import {
    invalidRates,
    rejectedBoundaries,
    acceptedBoundaries,
    createBoundaryCases,
} from '@tests/api/ds/order-shift-rates/support/shiftRates.cases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';
import { rateOrderSchema } from '@tests/api/ds/order-shift-rates/support/shiftRates.contracts.js';

test.describe(
    'Shift rates validation — https://redmine.eco-n-tech.co.uk/issues/23604',
    {
        tag: [
            '@ds_api', // Product / Layer
            '@mutating', // Env Safety
            '@regression', // Suite Level
            '@negative', // Type
            '@orders', // Feature
        ],
    },
    () => {
        test.setTimeout(180_000);

        test('[API-SHIFTRATE-025] POST negative per range rate is rejected', async ({ rates }) => {
            const response = await rates.createRaw(
                await rates.payload([{ start: '08:00', end: '16:00', rate: '-0.01', night: false }])
            );
            expect(response.status).toBe(400);
            await rates.rejected(response, 'hourly_rate');
        });

        test('[API-SHIFTRATE-026] CRM PATCH and PUT reject negative rate without mutations', async ({ rates }) => {
            const order = await rates.seed();
            const patch = await rates.patch(order, '-0.01');
            expect(patch.status).toBe(400);
            await rates.rejected(patch, 'shift_cost', order);
            const put = await rates.put(order, order.shifts[0], { shift_cost: '-0.01' });
            expect(put.status).toBe(400);
            await rates.rejected(put, 'shift_cost', order);
        });

        test('[API-SHIFTRATE-027] POST rejects invalid decimal types independently', async ({ rates }) => {
            for (const rate of invalidRates) {
                const response = await rates.createRaw(
                    await rates.payload([{ start: '08:00', end: '16:00', rate, night: false }])
                );
                expect(response.status).toBe(400);
                await rates.rejected(response, 'hourly_rate');
            }
        });

        test('[API-SHIFTRATE-028] PATCH and PUT reject invalid decimal types without mutations', async ({ rates }) => {
            const order = await rates.seed();
            for (const rate of invalidRates) {
                const patch = await rates.patch(order, rate);
                expect(patch.status).toBe(400);
                await rates.rejected(patch, 'shift_cost', order);
                const put = await rates.put(order, order.shifts[0], { shift_cost: rate });
                expect(put.status).toBe(400);
                await rates.rejected(put, 'shift_cost', order);
            }
        });

        test('[API-SHIFTRATE-029] Mixed valid invalid rates reject the entire request atomically', async ({
            rates,
        }) => {
            const controlStreet = `AQ23604${randomUUID().replaceAll('-', '')}`;
            const control = await rates.createRaw({
                ...(await rates.payload()),
                addresses: [{ city: 'Київ', street: controlStreet, house_number: '1' }],
            });
            expect(control.status).toBe(201);
            const controlOrder = rateOrderSchema.parse(control.data);
            expect(await rates.findOrdersByStreet(controlStreet)).toEqual([controlOrder.id]);

            const rejectedStreet = `AQ23604${randomUUID().replaceAll('-', '')}`;
            const payload = await rates.payload([
                { start: '08:00', end: '16:00', rate: '120', night: false },
                { start: '20:00', end: '04:00', rate: '-0.01', night: true },
            ]);
            const create = await rates.createRaw({
                ...payload,
                addresses: [{ city: 'Київ', street: rejectedStreet, house_number: '1' }],
            });
            expect(await rates.findOrdersByStreet(rejectedStreet)).toEqual([]);
            expect(create.status).toBe(400);
            await rates.rejected(create, 'hourly_rate');
            const order = await rates.seed();
            const response = await rates.orders.patchExternalOrderRaw(
                order.id,
                {
                    shifts: order.shifts.map((shift, index) => ({
                        id: shift.id,
                        date_start: shift.date_start,
                        date_end: shift.date_end,
                        count_employees: shift.count_employees,
                        shift_cost: index === 0 ? '150' : '-0.01',
                    })),
                },
                'agent'
            );
            await rates.rejected(response, 'shift_cost', order);
        });

        test(
            '[API-SHIFTRATE-030] Decimal bounds zero fallback precision and null follow the contract',
            { tag: '@boundary' },
            async ({ rates }) => {
                for (const boundary of createBoundaryCases) {
                    const created = await rates.seed([
                        { start: '08:00', end: '16:00', rate: boundary.rate, night: false },
                    ]);
                    expect(created.shifts[0].cost_template.template_cost).toBe(boundary.effective);
                }
                for (const rate of ['0.001', '100000000.00']) {
                    const response = await rates.createRaw(
                        await rates.payload([{ start: '08:00', end: '16:00', rate, night: false }])
                    );
                    expect(response.status).toBe(400);
                    await rates.rejected(response, 'hourly_rate');
                }
                const order = await rates.seed();
                for (const rate of rejectedBoundaries) {
                    await rates.rejected(await rates.patch(order, rate), 'shift_cost', order);
                    await rates.rejected(
                        await rates.put(order, order.shifts[0], { shift_cost: rate }),
                        'shift_cost',
                        order
                    );
                }
                let current = order;
                for (const { rate, effective: expectedRate } of acceptedBoundaries) {
                    expect((await rates.patch(current, rate)).status).toBe(200);
                    const persisted = await rates.read(order.id);
                    expect(persisted.shifts[0].cost_template.template_cost).toBe(expectedRate);
                    expect((await rates.put(persisted, persisted.shifts[1], { shift_cost: rate })).status).toBe(200);
                    current = await rates.read(order.id);
                    expect(current.shifts.map((shift) => shift.cost_template.template_cost)).toEqual([
                        expectedRate,
                        expectedRate,
                    ]);
                }
            }
        );

        test(
            '[API-SHIFTRATE-031] Unauthenticated mutations reject valid rate payloads',
            { tag: '@security' },
            async ({ rates }) => {
                const order = await rates.seed();
                const create = await rates.createRaw(await rates.payload(), 'none');
                expect(create.status).toBe(401);
                assertNoServerInfoLeak(create.data);
                const patch = await rates.patch(order, '300', 'none');
                expect(patch.status).toBe(401);
                assertNoServerInfoLeak(patch.data);
                const put = await rates.put(order, order.shifts[0], { shift_cost: '300' }, 'none');
                expect(put.status).toBe(401);
                assertNoServerInfoLeak(put.data);
                expect(await rates.read(order.id)).toEqual(order);
                const headers = await rates.contractorHeaders();
                const actor = { token: headers.Authorization.replace('Bearer ', '') };
                const contractorCreate = await rates.createRaw(await rates.payload(), actor);
                expect(contractorCreate.status).toBe(403);
                assertNoServerInfoLeak(contractorCreate.data);
                const contractorPatch = await rates.patch(order, '300', actor);
                expect(contractorPatch.status).toBe(403);
                assertNoServerInfoLeak(contractorPatch.data);
                const contractorPut = await rates.put(order, order.shifts[0], { shift_cost: '300' }, actor);
                expect(contractorPut.status).toBe(403);
                assertNoServerInfoLeak(contractorPut.data);
                expect(await rates.read(order.id)).toEqual(order);
            }
        );

        test(
            '[API-SHIFTRATE-033] Client supplied night flag cannot override computed classification',
            { tag: '@security' },
            async ({ rates }) => {
                const payload = await rates.payload([
                    { start: '08:00', end: '16:00', rate: '120', night: false, suppliedNight: true },
                ]);
                const response = await rates.createRaw({ ...payload, is_night: true });
                expect(response.status).toBe(201);
                const created = rateOrderSchema.parse(response.data);
                expect((await rates.read(created.id)).shifts[0].is_night).toBe(false);
                const order = await rates.seed();
                const patch = await rates.orders.patchExternalOrderRaw(
                    order.id,
                    {
                        shifts: order.shifts.map((shift) => ({
                            id: shift.id,
                            date_start: shift.date_start,
                            date_end: shift.date_end,
                            count_employees: shift.count_employees,
                            is_night: !shift.is_night,
                        })),
                    },
                    'agent'
                );
                expect(patch.status).toBe(200);
                const persisted = await rates.read(order.id);
                expect(persisted.shifts.map((shift) => shift.is_night)).toEqual([false, true]);
                expect(persisted.shifts.map((shift) => shift.cost_template.template_cost)).toEqual([
                    '120.00',
                    '180.00',
                ]);
                expect((await rates.put(persisted, persisted.shifts[0], { is_night: true })).status).toBe(200);
                expect(await rates.read(order.id)).toEqual(persisted);
            }
        );
    }
);
