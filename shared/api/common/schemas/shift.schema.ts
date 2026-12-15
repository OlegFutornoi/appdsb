import { z } from 'zod';

export const CONTRACTOR_SHIFT_STATUSES = [
    'applied',
    'refused',
    'refused_auto',
    'assigned',
    'rejected',
    'working',
    'miss_work',
    'paused',
    'completed',
    'reported',
    'agreed',
    'compliance',
    'security_check',
    'auto_assigned',
    'withdrawn',
] as const;

export const applyShiftPairSchema = z.looseObject({
    shift_id: z.string().min(1),
    apply_id: z.string().min(1),
});

export const applyShiftResponseSchema = z.union([
    z.looseObject({
        applies: z.array(applyShiftPairSchema).min(1),
        detail: z.array(z.string().min(1)).optional(),
    }),
    z.looseObject({
        detail: z.array(z.string().min(1)).min(1),
        applies: z.array(applyShiftPairSchema).optional(),
    }),
]);

export const contractorShiftDetailSchema = z.looseObject({
    id: z.string().min(1),
    status: z.enum(CONTRACTOR_SHIFT_STATUSES),
    order: z.union([z.string(), z.looseObject({ id: z.string().min(1) })]).optional(),
    shift: z.union([z.string(), z.looseObject({ id: z.string().min(1) })]).optional(),
    date_start: z.string().nullable().optional(),
    date_end: z.string().nullable().optional(),
    work_time: z.union([z.string(), z.number()]).nullable().optional(),
    pause_time: z.union([z.string(), z.number()]).nullable().optional(),
    extra_time: z.union([z.string(), z.number()]).nullable().optional(),
    paid_time: z.union([z.string(), z.number()]).nullable().optional(),
    total_time: z.union([z.string(), z.number()]).nullable().optional(),
});

export const shiftTransitResponseSchema = z.looseObject({
    status: z.enum(CONTRACTOR_SHIFT_STATUSES),
    work_time: z.union([z.string(), z.number()]).nullable().optional(),
    pause_time: z.union([z.string(), z.number()]).nullable().optional(),
    extra_time: z.union([z.string(), z.number()]).nullable().optional(),
    paid_time: z.union([z.string(), z.number()]).nullable().optional(),
    total_time: z.union([z.string(), z.number()]).nullable().optional(),
});

export const hrShiftStatusResponseSchema = z.looseObject({
    id: z.string().min(1),
    contractor: z.string().min(1).optional(),
    shift: z.string().min(1).optional(),
    status: z.enum(CONTRACTOR_SHIFT_STATUSES),
    date_start: z.string().nullable().optional(),
    date_end: z.string().nullable().optional(),
    contractor_date_start: z.string().nullable().optional(),
    contractor_date_end: z.string().nullable().optional(),
    full_name: z.string().nullable().optional(),
    shift_cost: z.union([z.string(), z.number()]).nullable().optional(),
    shift_currency: z.string().nullable().optional(),
    is_started: z.union([z.boolean(), z.string()]).nullable().optional(),
    is_ended: z.union([z.boolean(), z.string()]).nullable().optional(),
    is_overdue: z.union([z.boolean(), z.string()]).nullable().optional(),
    paid_time: z.union([z.string(), z.number()]).nullable().optional(),
    to_pay: z.union([z.string(), z.number()]).nullable().optional(),
    work_time: z.union([z.string(), z.number()]).nullable().optional(),
    pause_time: z.union([z.string(), z.number()]).nullable().optional(),
    extra_time: z.union([z.string(), z.number()]).nullable().optional(),
    confirmation_by: z.string().nullable().optional(),
    confirmation_at: z.string().nullable().optional(),
    confirmation_action: z.string().nullable().optional(),
    control_rating: z.number().int().min(1).max(5).nullable().optional(),
    control_comment: z.string().nullable().optional(),
    control_name: z.string().nullable().optional(),
    control_phone: z.string().nullable().optional(),
});

export const shiftRefuseReasonSchema = z.looseObject({
    id: z.string().uuid(),
    name: z.string().min(1),
    is_active: z.boolean(),
    is_system: z.boolean(),
    sort_order: z.number().int(),
});

export const shiftRefuseReasonsResponseSchema = z.union([
    z.array(shiftRefuseReasonSchema),
    z.looseObject({
        results: z.array(shiftRefuseReasonSchema),
    }),
]);

export const crmApplyRequestShiftSchema = z.looseObject({
    id: z.string().min(1),
    shift: z.string().min(1),
    apply_request: z.string().uuid().nullable().optional(),
    status: z.enum(CONTRACTOR_SHIFT_STATUSES),
    date_start: z.string().nullable().optional(),
    date_end: z.string().nullable().optional(),
    is_overlapped: z
        .union([z.boolean(), z.record(z.string(), z.unknown())])
        .nullable()
        .optional(),
    created_at: z.string().nullable().optional(),
    withdrawn_at: z.string().nullable().optional(),
});

export const crmApplyRequestGroupSchema = z.looseObject({
    order: z.looseObject({ id: z.string().min(1) }),
    contractor: z.looseObject({ id: z.union([z.string(), z.number()]) }),
    contractor_shifts: z.array(crmApplyRequestShiftSchema),
});

export const crmApplyRequestsListSchema = z.array(crmApplyRequestGroupSchema);

export const dismissApplyRequestResponseSchema = z.strictObject({
    apply_request: z.string().uuid(),
    hidden: z.literal(true),
});

export const assignSecurityCheckErrorSchema = z.looseObject({
    assign: z.array(z.string().min(1)).min(1),
});

export type ContractorShiftDetail = z.infer<typeof contractorShiftDetailSchema>;
export type ShiftTransitResponse = z.infer<typeof shiftTransitResponseSchema>;
export type HrShiftStatusResponse = z.infer<typeof hrShiftStatusResponseSchema>;
export type ShiftRefuseReason = z.infer<typeof shiftRefuseReasonSchema>;
export type CrmApplyRequestShift = z.infer<typeof crmApplyRequestShiftSchema>;
export type CrmApplyRequestGroup = z.infer<typeof crmApplyRequestGroupSchema>;
export type DismissApplyRequestResponse = z.infer<typeof dismissApplyRequestResponseSchema>;
export type AssignSecurityCheckError = z.infer<typeof assignSecurityCheckErrorSchema>;
