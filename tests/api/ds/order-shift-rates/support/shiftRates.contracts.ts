import { z } from 'zod';

export const moneySchema = z.string().regex(/^\d+\.\d{2}$/);
export const rateTemplateSchema = z.looseObject({ template_cost: moneySchema, currency: z.literal('UAH') });
export const rateShiftSchema = z.looseObject({
    id: z.string().uuid(),
    date_start: z.string().datetime({ offset: true }),
    date_end: z.string().datetime({ offset: true }),
    shift_cost: moneySchema,
    cost_template: rateTemplateSchema,
    is_night: z.boolean(),
    count_employees: z.number().int().nonnegative(),
});
export const rateOrderSchema = z.looseObject({
    id: z.string().uuid(),
    hourly_rate: moneySchema,
    shifts: z.array(rateShiftSchema).min(1),
});
export const mobileRateShiftSchema = rateShiftSchema.omit({ shift_cost: true }).extend({
    assigned_count: z.number().int().nonnegative(),
    applications_count: z.number().int().nonnegative(),
    is_full: z.boolean(),
});
export const mobileRateOrderSchema = z.looseObject({
    id: z.string().uuid(),
    shifts: z.array(mobileRateShiftSchema).min(1),
});
export const rateFeedSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    next: z.string().nullable(),
    results: z.array(
        z.looseObject({ id: z.string().uuid(), shift_price_min: moneySchema, shift_price_max: moneySchema })
    ),
});
export type RateShift = z.infer<typeof rateShiftSchema>;
export type RateOrder = z.infer<typeof rateOrderSchema>;
export const settledPaySchema = z.looseObject({
    status: z.literal('agreed'),
    paid_time: z.union([z.string().regex(/^\d+(\.\d+)?$/), z.number().nonnegative()]),
    to_pay: z.union([moneySchema, z.number().nonnegative()]),
});

export function rateState(order: RateOrder) {
    return {
        hourly_rate: order.hourly_rate,
        shifts: order.shifts.map((shift) => ({
            date_start: shift.date_start,
            date_end: shift.date_end,
            shift_cost: shift.shift_cost,
            effective_rate: shift.cost_template.template_cost,
            currency: shift.cost_template.currency,
            is_night: shift.is_night,
            count_employees: shift.count_employees,
        })),
    };
}

export function cents(value: string): number {
    const [whole, fraction = ''] = value.split('.');
    if (!/^\d+$/.test(whole) || !/^\d{0,2}$/.test(fraction)) throw new Error('Invalid monetary value');
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

export function payable(rate: string, minutes: number): number {
    return Math.round((cents(rate) * minutes) / 60);
}
