import { z } from 'zod';

/**
 * Zod v4 response contracts for DS Company & Order Security Check (#23556).
 * All schemas require core identity/payload fields so `{}` and type-poisoned mutants are rejected.
 */

export const companySecurityDetailSchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().min(1),
    is_security_check_required: z.boolean(),
    security_name: z.string().nullable(),
    security_contact: z.string().nullable(),
});

export type CompanySecurityDetail = z.infer<typeof companySecurityDetailSchema>;

export const companySecurityUpdateSchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().min(1),
    is_security_check_required: z.boolean(),
    security_name: z.string().nullable(),
    security_contact: z.string().nullable(),
});

export type CompanySecurityUpdate = z.infer<typeof companySecurityUpdateSchema>;

export const companyExternalBootstrapSchema = z.looseObject({
    is_security_check_required: z.boolean(),
    id: z.string().min(1).optional(),
    name: z.string().optional(),
    security_name: z.string().nullable().optional(),
    security_contact: z.string().nullable().optional(),
});

export type CompanyExternalBootstrap = z.infer<typeof companyExternalBootstrapSchema>;

export const orderSecurityShiftItemSchema = z.looseObject({
    id: z.string().min(1),
    date_start: z.string().min(1),
    date_end: z.string().min(1),
    can_apply: z.boolean(),
});

export type OrderSecurityShiftItem = z.infer<typeof orderSecurityShiftItemSchema>;

export const orderSecurityShiftListSchema = z.array(orderSecurityShiftItemSchema);

export const orderHrSecurityDetailSchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().min(1),
    status: z.string().min(1),
    is_security_check_required: z.boolean(),
    security_name: z.string().nullable(),
    security_contact: z.string().nullable(),
});

export type OrderHrSecurityDetail = z.infer<typeof orderHrSecurityDetailSchema>;

export const applySecurityErrorSchema = z
    .looseObject({
        shifts: z.record(z.string().min(1), z.array(z.string().min(1)).min(1)),
    })
    .refine((data) => Object.keys(data.shifts).length > 0, {
        message: 'Expected at least one shift validation error in shifts map',
    });

export type ApplySecurityError = z.infer<typeof applySecurityErrorSchema>;

export interface CompanySecuritySnapshot {
    is_security_check_required: boolean;
    security_name: string;
    security_contact: string;
}
