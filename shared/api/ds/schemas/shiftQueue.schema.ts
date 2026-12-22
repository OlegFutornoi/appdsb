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

/**
 * Strict CRM schemas for Redmine #23595 (Shift Queue tab & MR 680 regression guard).
 */

export const crmAcceptedContractorShiftSchema = z.looseObject({
    id: z.string().uuid(),
    contractor: z.string().uuid(),
    shift: z.string().uuid(),
    status: z.string().min(1),
    date_start: z.string().min(1),
    date_end: z.string().min(1),
    is_overdue: z.boolean().optional(),
});

export const crmV1ShiftWithAcceptedSchema = shiftQueueCountersSchema.extend({
    can_apply: z.boolean().optional(),
    is_night: z.boolean().optional(),
    // Mandatory array so an MR 680 regression dropping this key cannot pass Zod silently.
    accepted_contractor_shifts: z.array(crmAcceptedContractorShiftSchema),
});

export type CrmV1ShiftWithAccepted = z.infer<typeof crmV1ShiftWithAcceptedSchema>;

export const crmV1ShiftsListSchema = z.array(crmV1ShiftWithAcceptedSchema);

export const crmShiftQueueItemSchema = shiftQueueCountersSchema.extend({
    id: z.string().uuid(),
    shift_cost: z.string().optional(),
    shift_currency: z.string().min(1).optional(),
    is_night: z.boolean().optional(),
});

export type CrmShiftQueueItem = z.infer<typeof crmShiftQueueItemSchema>;

export const crmShiftQueueListSchema = z.array(crmShiftQueueItemSchema);

export const crmShiftQueueOverlapEntrySchema = z.looseObject({
    status: z.string().min(1),
    company_name: z.string().nullable().optional(),
    date_start: z.string().nullable().optional(),
    date_end: z.string().nullable().optional(),
});

export const crmShiftQueueContractorSchema = z.looseObject({
    id: z.string().uuid(),
    first_name: z.string(),
    last_name: z.string().nullable().optional(),
    phone: z.string().min(9),
    is_first_job: z.boolean(),
    attendance_percent: z.number().nullable().optional(),
});

export type CrmShiftQueueContractor = z.infer<typeof crmShiftQueueContractorSchema>;

export const crmShiftQueueContractorShiftSchema = z.looseObject({
    id: z.string().uuid(),
    shift: z.string().uuid(),
    status: z.string().min(1),
    date_start: z.string().min(1),
    date_end: z.string().min(1),
    created_at: z.string().min(1),
    is_overlapped: z.record(z.string(), crmShiftQueueOverlapEntrySchema),
});

export type CrmShiftQueueContractorShift = z.infer<typeof crmShiftQueueContractorShiftSchema>;

export const crmShiftQueueApplicationSchema = z.looseObject({
    contractor: crmShiftQueueContractorSchema,
    contractor_shift: crmShiftQueueContractorShiftSchema,
});

export type CrmShiftQueueApplication = z.infer<typeof crmShiftQueueApplicationSchema>;

export const crmShiftQueueDetailSchema = z.looseObject({
    shift: crmShiftQueueItemSchema,
    applications: z.array(crmShiftQueueApplicationSchema),
});

export type CrmShiftQueueDetail = z.infer<typeof crmShiftQueueDetailSchema>;
