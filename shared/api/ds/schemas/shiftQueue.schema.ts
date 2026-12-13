import { z } from 'zod';

/**
 * Zod v4 response contracts for DS Mobile Shift Queue (#23610 / #23595).
 * Strict required fields prevent `{}` or type-poisoned mutants from passing.
 */

export const shiftQueueCountersSchema = z.looseObject({
    id: z.string().min(1),
    date_start: z.string().min(1),
    date_end: z.string().min(1),
    count_employees: z.number().int().nonnegative(),
    assigned_count: z.number().int().nonnegative(),
    applications_count: z.number().int().nonnegative(),
    is_full: z.boolean(),
});

export type ShiftQueueCounters = z.infer<typeof shiftQueueCountersSchema>;

export const mobileShiftQueueItemSchema = shiftQueueCountersSchema.extend({
    can_apply: z.boolean().optional(),
    is_night: z.boolean().optional(),
});

export type MobileShiftQueueItem = z.infer<typeof mobileShiftQueueItemSchema>;

export const mobileShiftQueueListSchema = z.array(mobileShiftQueueItemSchema);

export const v1ShiftQueueItemSchema = shiftQueueCountersSchema.extend({
    can_apply: z.boolean().optional(),
    is_night: z.boolean().optional(),
    accepted_contractor_shifts: z.array(z.looseObject({ id: z.string().min(1) })).optional(),
});

export type V1ShiftQueueItem = z.infer<typeof v1ShiftQueueItemSchema>;

export const v1ShiftQueueListSchema = z.array(v1ShiftQueueItemSchema);

export const v1OrderDetailQueueShiftsSchema = z.looseObject({
    id: z.string().min(1),
    shifts: z.array(shiftQueueCountersSchema).min(1),
});

export type V1OrderDetailQueueShifts = z.infer<typeof v1OrderDetailQueueShiftsSchema>;
