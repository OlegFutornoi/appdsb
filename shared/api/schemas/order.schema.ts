import { z } from 'zod';

export const orderShiftSchema = z.looseObject({
    id: z.string().min(1),
    date_start: z.string().min(1),
    date_end: z.string().min(1),
    count_employees: z.number().int().nonnegative().optional(),
    shift_cost: z.union([z.string(), z.number()]).nullable().optional(),
    shift_currency: z.string().nullable().optional(),
});

export const orderEntitySchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().min(1),
    status: z.string().min(1),
    is_open: z.boolean().optional(),
    hourly_rate: z.union([z.string(), z.number()]).nullable().optional(),
    shifts: z.array(orderShiftSchema).optional(),
});

export const hrProfileSchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().optional(),
    phone: z.string().optional(),
    company: z.looseObject({
        id: z.string().min(1),
        name: z.string().min(1),
        hr_moderation: z.boolean().optional(),
        auto_publish: z.boolean().optional(),
        hr_applications_access: z.boolean().optional(),
        external_shift_control: z.boolean().optional(),
    }),
});

export const openOrdersResponseSchema = z.union([
    z.array(z.looseObject({ id: z.string().min(1), name: z.string().optional() })),
    z.looseObject({
        results: z.array(z.looseObject({ id: z.string().min(1), name: z.string().optional() })),
    }),
]);

export type OrderEntity = z.infer<typeof orderEntitySchema>;
export type OrderShiftEntity = z.infer<typeof orderShiftSchema>;
export type HrProfile = z.infer<typeof hrProfileSchema>;
