import { z } from 'zod';
import { CONTRACTOR_SHIFT_STATUSES } from '@shared/api/common/schemas/shift.schema.js';

export const shiftControlOrderStatusSchema = z.enum([
    'pre_moderation',
    'declined',
    'moderation',
    'active',
    'not_active',
    'paused',
    'deactivated',
    'cancelled',
    'deleted',
    'archived',
]);

export const shiftControlMetricsSchema = z.object({
    worked: z.number().int().nonnegative(),
    planned: z.number().int().nonnegative(),
    unclosed: z.number().int().nonnegative(),
});

export const shiftControlListShiftSchema = z.object({
    id: z.string().uuid(),
    contractor: z.string().uuid(),
    shift: z.string().uuid(),
    status: z.enum(CONTRACTOR_SHIFT_STATUSES),
    reject_reason: z.string().nullable().optional(),
    date_start: z.string(),
    date_end: z.string(),
    contractor_date_start: z.string().nullable().optional(),
    contractor_date_end: z.string().nullable().optional(),
    full_name: z.string().min(1),
    shift_cost: z.union([z.number(), z.string()]).nullable().optional(),
    shift_currency: z.string().nullable().optional(),
    is_started: z.boolean().nullable(),
    is_ended: z.boolean().nullable(),
    is_overdue: z.boolean().nullable(),
    paid_time: z.union([z.number(), z.string()]).nullable().optional(),
    to_pay: z.union([z.number(), z.string()]).nullable().optional(),
    control_rating: z.number().int().nullable().optional(),
    confirmation_by: z.unknown().nullable().optional(),
    confirmation_at: z.string().nullable().optional(),
    confirmation_action: z.string().nullable().optional(),
    reported_at: z.string().nullable(),
    confirmation_deadline: z.string().nullable(),
    is_not_worked: z.boolean(),
});

export const shiftControlOrderSchema = z.object({
    client: z.object({
        id: z.string().uuid(),
        name: z.string().min(1),
    }),
    id: z.string().uuid(),
    name: z.string().min(1),
    status: shiftControlOrderStatusSchema,
    status_for_contact_person: z.string().min(1),
    form_number: z.string().min(1),
    hourly_rate: z.union([z.number(), z.string()]),
    date_start: z.string(),
    date_end: z.string(),
    total_employees: z.number().int().nonnegative(),
    shift_control_metrics: shiftControlMetricsSchema,
    order_address: z.string().nullable().optional(),
    contractor_shifts: z.array(shiftControlListShiftSchema),
    supervisor: z.unknown().nullable().optional(),
    send_to_p2p: z.boolean().optional(),
});

export const shiftControlOrdersPageSchema = z.object({
    count: z.number().int().nonnegative(),
    next: z.string().nullable(),
    previous: z.string().nullable(),
    results: z.array(shiftControlOrderSchema),
});

export const shiftControlCitiesSchema = z.array(z.string().min(1));

export const shiftControlDetailSchema = z.object({
    id: z.string().uuid(),
    contractor: z.string().uuid(),
    shift: z.string().uuid(),
    status: z.enum(CONTRACTOR_SHIFT_STATUSES),
    reject_reason: z.string().nullable().optional(),
    date_start: z.string(),
    date_end: z.string(),
    contractor_date_start: z.string().nullable().optional(),
    contractor_date_end: z.string().nullable().optional(),
    full_name: z.string().min(1),
    shift_cost: z.union([z.number(), z.string()]).nullable().optional(),
    shift_currency: z.string().nullable().optional(),
    is_started: z.boolean().nullable(),
    is_ended: z.boolean().nullable(),
    is_overdue: z.boolean().nullable(),
    paid_time: z.union([z.number(), z.string()]).nullable().optional(),
    to_pay: z.union([z.number(), z.string()]).nullable().optional(),
    control_rating: z.number().int().nullable().optional(),
    confirmation_by: z.unknown().nullable().optional(),
    confirmation_at: z.string().nullable().optional(),
    confirmation_action: z.string().nullable().optional(),
    control_phone: z.string().nullable().optional(),
    control_name: z.string().nullable().optional(),
    contractor_phone: z.string().nullable().optional(),
    control_comment: z.string().nullable().optional(),
    pause_time: z.string().nullable().optional(),
    work_time: z.string().nullable().optional(),
    extra_time: z.string().nullable().optional(),
    supervisor: z.unknown().nullable().optional(),
    reported_at: z.string().nullable().optional(),
    confirmation_deadline: z.string().nullable().optional(),
    is_not_worked: z.boolean().optional(),
});

export type ShiftControlOrder = z.infer<typeof shiftControlOrderSchema>;
export type ShiftControlListShift = z.infer<typeof shiftControlListShiftSchema>;
export type ShiftControlOrdersPage = z.infer<typeof shiftControlOrdersPageSchema>;
export type ShiftControlDetail = z.infer<typeof shiftControlDetailSchema>;
