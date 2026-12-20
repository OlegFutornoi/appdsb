import { z } from 'zod';
import { toKyivCalendarDateFromIso } from '@shared/helpers/feedCalendarCases.js';
import { test, expect } from '@tests/api/ds/order-shift-rates/support/shiftRates.fixture.js';
import {
    mixedRanges,
    inheritedRanges,
    nightCases,
    dayCases,
    endBoundaryCases,
    startBoundaryCases,
    nextTransitionDate,
    autumnIntervals,
} from '@tests/api/ds/order-shift-rates/support/shiftRates.cases.js';
import {
    mobileRateShiftSchema,
    moneySchema,
    rateOrderSchema,
    cents,
    payable,
    rateShiftSchema,
    rateState,
    settledPaySchema,
} from '@tests/api/ds/order-shift-rates/support/shiftRates.contracts.js';

test.describe(
    'Shift rates — https://redmine.eco-n-tech.co.uk/issues/23604',
    {
        tag: [
            '@ds_api', // Product / Layer
            '@mutating', // Env Safety
            '@regression', // Suite Level
            '@positive', // Type
            '@orders', // Feature
        ],
    },
    () => {
        test.setTimeout(120_000);

        test('[API-SHIFTRATE-001] HR create persists distinct day and night rates', async ({ rates }) => {
            const order = await rates.seed();
            expect(order.hourly_rate).toBe('100.00');
            expect(order.shifts.map((shift) => shift.cost_template.template_cost)).toEqual(['120.00', '180.00']);
            expect(order.shifts.map((shift) => shift.is_night)).toEqual([false, true]);
        });

        test('[API-SHIFTRATE-002] Repeated schedule dates retain rates without decoy contamination', async ({
            rates,
        }) => {
            const order = await rates.seed([
                { ...mixedRanges[0], days: 2, offset: 0 },
                { ...mixedRanges[1], days: 2, offset: 0 },
            ]);
            const decoy = await rates.seed([{ start: '08:00', end: '16:00', rate: '300', night: false }]);
            expect(order.shifts.map((shift) => shift.cost_template.template_cost)).toEqual([
                '120.00',
                '180.00',
                '120.00',
                '180.00',
            ]);
            expect((await rates.read(decoy.id)).shifts[0].cost_template.template_cost).toBe('300.00');
        });

        test('[API-SHIFTRATE-003] Legacy omitted override inherits order rate', async ({ rates }) => {
            const order = await rates.seed([{ start: '08:00', end: '16:00', night: false }]);
            expect(order.shifts).toHaveLength(1);
            expect(order.shifts[0].cost_template.template_cost).toBe('100.00');
            expect(order.shifts[0].is_night).toBe(false);
        });

        test('[API-SHIFTRATE-004] CRM PATCH rate override fallback override round trip', async ({ rates }) => {
            const order = await rates.seed();
            await rates.orders.changeOrderStatusAsCrm(order.id, 'active');
            let current = order;
            for (const rate of ['180', '0', '120']) {
                expect((await rates.patch(current, rate, 'agent')).status).toBe(200);
                const persisted = await rates.read(order.id);
                expect(persisted.shifts[0].cost_template.template_cost).toBe(rate === '0' ? '100.00' : `${rate}.00`);
                expect(rateState(persisted).shifts[1]).toEqual(rateState(order).shifts[1]);
                current = persisted;
            }
        });

        test('[API-SHIFTRATE-005] CRM PUT rate override fallback override round trip', async ({ rates }) => {
            const order = await rates.seed();
            for (const rate of ['180', '0', '120']) {
                expect((await rates.put(order, order.shifts[0], { shift_cost: rate })).status).toBe(200);
                const persisted = await rates.read(order.id);
                expect(persisted.shifts[0].cost_template.template_cost).toBe(rate === '0' ? '100.00' : `${rate}.00`);
                expect(persisted.shifts[1]).toEqual(order.shifts[1]);
            }
        });

        test('[API-SHIFTRATE-006] Omission preserves override and identical PATCH is idempotent', async ({ rates }) => {
            const order = await rates.seed();
            expect((await rates.patch(order, undefined, 'agent', true)).status).toBe(200);
            const persisted = await rates.read(order.id);
            expect(rateState(persisted)).toEqual(rateState(order));
            expect((await rates.patch(persisted, '120')).status).toBe(200);
            expect(rateState(await rates.read(order.id))).toEqual(rateState(order));
        });

        test('[API-SHIFTRATE-007] Reversed PATCH payload retains rates by shift identity', async ({ rates }) => {
            const order = await rates.seed();
            const response = await rates.orders.patchExternalOrderRaw(
                order.id,
                {
                    shifts: [...order.shifts].reverse().map((shift) => ({
                        id: shift.id,
                        date_start: shift.date_start,
                        date_end: shift.date_end,
                        shift_cost: shift.id === order.shifts[0].id ? '155' : shift.shift_cost,
                        count_employees: 2,
                    })),
                },
                'agent'
            );
            expect(response.status).toBe(200);
            const expected = rateState(order);
            expected.shifts[0] = { ...expected.shifts[0], shift_cost: '155.00', effective_rate: '155.00' };
            expect(rateState(await rates.read(order.id))).toEqual(expected);
        });

        test('[API-SHIFTRATE-008] Global rate changes affect inherited shifts only', async ({ rates }) => {
            const order = await rates.seed(inheritedRanges);
            for (const rate of ['110', '100']) {
                expect(
                    (await rates.orders.patchExternalOrderRaw(order.id, { hourly_rate: rate }, 'agent')).status
                ).toBe(200);
                const persisted = await rates.read(order.id);
                expect(persisted.shifts[0].cost_template.template_cost).toBe(`${rate}.00`);
                expect(persisted.shifts[1].cost_template.template_cost).toBe('180.00');
            }
        });

        test('[API-SHIFTRATE-009] Time edits recalculate night flag both ways without changing rate', async ({
            rates,
        }) => {
            const order = await rates.seed();
            const shift = order.shifts[0];
            const nightStart = new Date(Date.parse(shift.date_start) - 6 * 60 * 60 * 1000).toISOString();
            for (const [start, night] of [
                [nightStart, true],
                [shift.date_start, false],
            ] as const) {
                expect((await rates.put(order, shift, { date_start: start })).status).toBe(200);
                const persisted = await rates.read(order.id);
                expect(persisted.shifts[0].is_night).toBe(night);
                expect(persisted.shifts[0].cost_template.template_cost).toBe('120.00');
                expect(persisted.shifts[1]).toEqual(order.shifts[1]);
            }
        });

        test('[API-SHIFTRATE-010] Single explicit rate equal to default preserves legacy behavior', async ({
            rates,
        }) => {
            const order = await rates.seed([{ start: '08:00', end: '16:00', rate: '100', night: false }]);
            expect(order.shifts).toHaveLength(1);
            expect(order.shifts[0].cost_template.template_cost).toBe(order.hourly_rate);
            expect(order.shifts[0].is_night).toBe(false);
        });

        test('[API-SHIFTRATE-011] HR and CRM detail agree on per shift rate and flag', async ({ rates }) => {
            const order = await rates.seed();
            const crm = rateOrderSchema.parse(await rates.orders.getCrmOrderDetail(order.id));
            expect(crm.shifts.sort((left, right) => left.date_start.localeCompare(right.date_start))).toEqual(
                order.shifts.map((shift) => expect.objectContaining(shift))
            );
        });

        test('[API-SHIFTRATE-012] Mobile shift list retains exact rates flags and empty capacity counters', async ({
            rates,
        }) => {
            const order = await rates.seed();
            await rates.orders.changeOrderStatusAsCrm(order.id, 'active');
            const response = await rates.client.get(`/v2/orders/order/${order.id}/shifts/`);
            expect(response.status).toBe(200);
            const shifts = z.array(mobileRateShiftSchema).parse(response.data);
            expect(shifts).toHaveLength(2);
            for (const shift of order.shifts) {
                expect(shifts.filter((item) => item.id === shift.id)).toEqual([
                    expect.objectContaining({
                        cost_template: shift.cost_template,
                        is_night: shift.is_night,
                        count_employees: 2,
                        assigned_count: 0,
                        applications_count: 0,
                        is_full: false,
                    }),
                ]);
            }
        });

        test('[API-SHIFTRATE-036] Partially assigned and full night shifts retain the rate and flag', async ({
            rates,
        }) => {
            test.setTimeout(180_000);
            const order = await rates.seed([{ start: '20:00', end: '04:00', rate: '180', night: true }]);
            await rates.orders.changeOrderStatusAsCrm(order.id, 'active');
            await rates.assignTwoContractors(order, async (assignedCount) => {
                const response = await rates.client.get(`/v2/orders/order/${order.id}/shifts/`);
                expect(response.status).toBe(200);
                const shifts = z.array(mobileRateShiftSchema).parse(response.data);
                expect(shifts).toEqual([
                    expect.objectContaining({
                        id: order.shifts[0].id,
                        assigned_count: assignedCount,
                        applications_count: 0,
                        count_employees: 2,
                        is_full: assignedCount === 2,
                        is_night: true,
                        cost_template: expect.objectContaining({ template_cost: '180.00' }),
                    }),
                ]);
            });
        });

        test('[API-SHIFTRATE-013] Contractor and anonymous shift lists agree on rates flags and counters', async ({
            rates,
        }) => {
            const order = await rates.seed();
            await rates.orders.changeOrderStatusAsCrm(order.id, 'active');
            const headers = await rates.contractorHeaders();
            const authenticated = await rates.client.get(`/v2/orders/order/${order.id}/shifts/`, { headers });
            const anonymous = await rates.client.get(`/v2/orders/order/${order.id}/shifts/`);
            expect(authenticated.status).toBe(200);
            expect(anonymous.status).toBe(200);
            const actual = z.array(mobileRateShiftSchema).parse(authenticated.data);
            const control = z.array(mobileRateShiftSchema).parse(anonymous.data);
            expect(actual).toHaveLength(2);
            expect(actual).toEqual(control);
        });

        test('[API-SHIFTRATE-014] Feed min max price use per shift rates for whole duration', async ({ rates }) => {
            const order = await rates.seed();
            await rates.orders.changeOrderStatusAsCrm(order.id, 'active');
            const decoy = await rates.seed([{ start: '08:00', end: '16:00', rate: '300', night: false, offset: 4 }]);
            await rates.orders.changeOrderStatusAsCrm(decoy.id, 'active');
            const date = toKyivCalendarDateFromIso(order.shifts[0].date_start);
            expect(await rates.feedEntries([order.id, decoy.id], date)).toEqual([
                expect.objectContaining({ id: order.id, shift_price_min: '960.00', shift_price_max: '1440.00' }),
            ]);
        });

        test(
            '[API-SHIFTRATE-024] Autumn repeated 03:00 instants and exclusive end boundaries',
            { tag: '@boundary' },
            async ({ rates }) => {
                const order = await rates.seed();
                const headers = await rates.auth.createRoleAuthManager('agent').getAuthHeader();
                for (const interval of autumnIntervals()) {
                    const response = await rates.client.post(
                        `/v1/orders/external/${order.id}/shifts/`,
                        {
                            date_start: interval.start,
                            date_end: interval.end,
                            shift_cost: '180',
                            count_employees: 2,
                        },
                        { headers }
                    );
                    expect(response.status).toBe(201);
                    const shift = rateShiftSchema.parse(response.data);
                    expect(shift.is_night).toBe(interval.night);
                    expect(Date.parse(shift.date_start)).toBe(Date.parse(interval.start));
                    expect(Date.parse(shift.date_end)).toBe(Date.parse(interval.end));
                    expect(shift.cost_template.template_cost).toBe('180.00');
                    const persisted = (await rates.read(order.id)).shifts.filter((item) => item.id === shift.id);
                    expect(persisted).toEqual([
                        expect.objectContaining({
                            is_night: interval.night,
                            cost_template: expect.objectContaining({ template_cost: '180.00' }),
                        }),
                    ]);
                    expect(Date.parse(persisted[0].date_start)).toBe(Date.parse(interval.start));
                    expect(Date.parse(persisted[0].date_end)).toBe(Date.parse(interval.end));
                }
            }
        );

        test('[API-SHIFTRATE-015] Feed reflects edited override and fallback prices', async ({ rates }) => {
            const order = await rates.seed();
            await rates.orders.changeOrderStatusAsCrm(order.id, 'active');
            expect((await rates.patch(order, '0')).status).toBe(200);
            const date = toKyivCalendarDateFromIso(order.shifts[0].date_start);
            expect(await rates.feedEntries([order.id], date)).toEqual([
                expect.objectContaining({ shift_price_min: '800.00', shift_price_max: '1440.00' }),
            ]);
        });

        test('[API-SHIFTRATE-016] Night classification never adds an automatic price premium', async ({ rates }) => {
            const order = await rates.seed(mixedRanges.map((range) => ({ ...range, rate: '120' })));
            expect(order.shifts.map((shift) => shift.is_night)).toEqual([false, true]);
            await rates.orders.changeOrderStatusAsCrm(order.id, 'active');
            const response = await rates.client.get(`/v2/orders/order/${order.id}/`);
            expect(response.status).toBe(200);
            const detail = z
                .looseObject({ shift_price_min: moneySchema, shift_price_max: moneySchema })
                .parse(response.data);
            expect(detail.shift_price_min).toBe('960.00');
            expect(detail.shift_price_max).toBe('960.00');
        });

        test('[API-SHIFTRATE-017] Fractional duration and decimal rate determine advertised and settled pay', async ({
            rates,
        }) => {
            test.setTimeout(180_000);
            const headers = await rates.contractorHeaders();
            const order = await rates.seed([{ start: '08:00', end: '09:30', rate: '123.45', night: false }]);
            await rates.orders.changeOrderStatusAsCrm(order.id, 'active');
            const response = await rates.client.get(`/v2/orders/order/${order.id}/`);
            expect(response.status).toBe(200);
            const detail = z
                .looseObject({ shift_price_min: moneySchema, shift_price_max: moneySchema })
                .parse(response.data);
            expect(cents(detail.shift_price_min)).toBe(payable('123.45', 90));
            expect(detail.shift_price_max).toBe(detail.shift_price_min);
            const settlement = await rates.settle(order, headers);
            const confirmed = settledPaySchema.parse(settlement.confirmed);
            const persisted = settledPaySchema.parse(settlement.persisted);
            expect(Number(confirmed.paid_time)).toBe(5400);
            expect(Number(persisted.paid_time)).toBe(5400);
            expect(Math.round(Number(confirmed.to_pay) * 100)).toBe(payable('123.45', 90));
            expect(persisted.to_pay).toBe(confirmed.to_pay);
        });

        test('[API-SHIFTRATE-035] Approved payout inherits the order rate after CRM clears a shift override', async ({
            rates,
        }) => {
            test.setTimeout(180_000);
            const headers = await rates.contractorHeaders();
            const order = await rates.seed([{ start: '08:00', end: '09:30', rate: '123.45', night: false }]);
            expect((await rates.put(order, order.shifts[0], { shift_cost: '0' })).status).toBe(200);
            const inherited = await rates.read(order.id);
            expect(inherited.shifts[0].cost_template.template_cost).toBe('100.00');
            await rates.orders.changeOrderStatusAsCrm(order.id, 'active');
            const settlement = await rates.settle(inherited, headers);
            const persisted = settledPaySchema.parse(settlement.persisted);
            expect(Number(persisted.paid_time)).toBe(5400);
            expect(Math.round(Number(persisted.to_pay) * 100)).toBe(payable('100.00', 90));
        });

        test('[API-SHIFTRATE-018] Night inclusion cases cover local 03:00', { tag: '@boundary' }, async ({ rates }) => {
            const order = await rates.seed(nightCases);
            expect(order.shifts).toHaveLength(nightCases.length);
            expect(order.shifts.map((shift) => shift.is_night)).toEqual(nightCases.map((item) => item.night));
        });

        test(
            '[API-SHIFTRATE-019] Midnight crossing alone does not classify a shift as night',
            { tag: '@boundary' },
            async ({ rates }) => {
                const order = await rates.seed(dayCases);
                expect(order.shifts).toHaveLength(dayCases.length);
                expect(order.shifts.map((shift) => shift.is_night)).toEqual(dayCases.map((item) => item.night));
            }
        );

        test(
            '[API-SHIFTRATE-020] End second boundaries exclude exactly 03:00',
            { tag: '@boundary' },
            async ({ rates }) => {
                const order = await rates.seed(endBoundaryCases);
                expect(order.shifts).toHaveLength(3);
                expect(order.shifts.map((shift) => shift.is_night)).toEqual([false, false, true]);
            }
        );

        test(
            '[API-SHIFTRATE-021] Start second boundaries include exactly 03:00',
            { tag: '@boundary' },
            async ({ rates }) => {
                const order = await rates.seed(startBoundaryCases);
                expect(order.shifts).toHaveLength(3);
                expect(order.shifts.map((shift) => shift.is_night)).toEqual([true, true, false]);
            }
        );

        test(
            '[API-SHIFTRATE-022] Local time rather than UTC midnight drives classification',
            { tag: '@boundary' },
            async ({ rates }) => {
                const order = await rates.seed([{ start: '22:00', end: '02:00', rate: '180', night: false }]);
                expect(order.shifts[0].is_night).toBe(false);
                expect(order.shifts[0].cost_template.template_cost).toBe('180.00');
            }
        );

        test('[API-SHIFTRATE-023] Spring nonexistent 03:00 start is night', { tag: '@boundary' }, async ({ rates }) => {
            const date = nextTransitionDate(2);
            const order = await rates.seed([
                { start: '03:00', end: '07:00', date, rate: '180', night: true },
                { start: '08:00', end: '12:00', date, rate: '120', night: false },
            ]);
            expect(order.shifts.map((shift) => toKyivCalendarDateFromIso(shift.date_start))).toEqual([date, date]);
            expect(order.shifts.map((shift) => shift.is_night)).toEqual([true, false]);
            expect(order.shifts.map((shift) => shift.cost_template.template_cost)).toEqual(['180.00', '120.00']);
        });
    }
);
