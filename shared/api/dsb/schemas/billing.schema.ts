import { z } from 'zod';

const numericStringOrNumberSchema = z.union([z.string().regex(/^-?\d+(\.\d+)?$/), z.number().finite()]);

export const billingPricingTierSchema = z.looseObject({
    min_count: z.number().int().nonnegative(),
    max_count: z.number().int().positive().nullable(),
    unit_price: numericStringOrNumberSchema.nullable(),
    currency: z.string().min(1),
    is_individual: z.boolean(),
    is_current: z.boolean(),
});

export const billingSnapshotTierSchema = z.looseObject({
    min_count: z.number().int().nonnegative(),
    max_count: z.number().int().positive().nullable(),
    unit_price: numericStringOrNumberSchema.nullable(),
    currency: z.string().min(1),
});

export const billingRequisitesSchema = z
    .looseObject({
        company_name: z.string().min(1).optional(),
        name: z.string().min(1).optional(),
        edrpou: z.string().min(1).optional(),
        ipn: z.string().min(1).optional(),
        tax_status: z.string().min(1).optional(),
        address: z.string().min(1).optional(),
        iban: z.string().min(1).optional(),
        bank: z.string().min(1).optional(),
        email: z.string().min(1).optional(),
    })
    .refine((r) => Boolean((r.company_name || r.name) && (r.edrpou || r.iban)), {
        message: 'Billing requisites must contain company name and EDRPOU or IBAN (empty {} is invalid)',
    });

export const billingCurrentMonthSchema = z.looseObject({
    period: z.string().regex(/^\d{4}-\d{2}-01$/),
    date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    active_contractors_count: z.number().int().nonnegative(),
    unit_price: numericStringOrNumberSchema.nullable(),
    currency: z.string().min(1).nullable(),
    amount: numericStringOrNumberSchema.nullable(),
    is_individual: z.boolean(),
    next_tier_at: z.number().int().positive().nullable(),
});

/**
 * Full Redmine #23169 dashboard contract (requires `requisites` field from #123480 / #124812).
 */
export const billingDashboardSchema = z.looseObject({
    requisites: billingRequisitesSchema.nullable(),
    currency: z.string().min(1).nullable(),
    pricing_tiers: z.array(billingPricingTierSchema).min(1),
    current_month: billingCurrentMonthSchema,
});

export const billingSnapshotSummarySchema = z.looseObject({
    id: z.string().uuid(),
    period: z.string().regex(/^\d{4}-\d{2}-01$/),
    invoice_number: z.union([z.string(), z.number()]).nullable(),
    active_contractors_count: z.number().int().nonnegative(),
    pricing_tiers_snapshot: z.array(billingSnapshotTierSchema),
    applied_tier: billingSnapshotTierSchema.nullable(),
    price_per_contractor: numericStringOrNumberSchema.nullable(),
    price_currency: z.string().regex(/^[A-Z]{3}$/),
    amount: numericStringOrNumberSchema.nullable(),
    nbu_rate: numericStringOrNumberSchema.nullable(),
    nbu_rate_date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable(),
    amount_uah: numericStringOrNumberSchema.nullable(),
    vat_uah: numericStringOrNumberSchema.nullable(),
    total_uah: numericStringOrNumberSchema.nullable(),
    payment_status: z.enum(['unpaid', 'paid']),
    invoice_url: z.string().url().nullable(),
    report_url: z.string().url().nullable(),
});

export const billingSnapshotListResponseSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    next: z.string().nullable(),
    previous: z.string().nullable(),
    results: z.array(billingSnapshotSummarySchema),
});

export const billingSnapshotContractorSchema = z.looseObject({
    contractor_id: z.string().uuid().nullable(),
    full_name: z.string().min(1),
    closed_shifts_count: z.number().int().positive(),
});

export const billingSnapshotDetailSchema = billingSnapshotSummarySchema.extend({
    contractors: z.array(billingSnapshotContractorSchema),
});

export type BillingPricingTier = z.infer<typeof billingPricingTierSchema>;
export type BillingSnapshotTier = z.infer<typeof billingSnapshotTierSchema>;
export type BillingRequisites = z.infer<typeof billingRequisitesSchema>;
export type BillingCurrentMonth = z.infer<typeof billingCurrentMonthSchema>;
export type BillingDashboard = z.infer<typeof billingDashboardSchema>;
export type BillingSnapshotSummary = z.infer<typeof billingSnapshotSummarySchema>;
export type BillingSnapshotListResponse = z.infer<typeof billingSnapshotListResponseSchema>;
export type BillingSnapshotContractor = z.infer<typeof billingSnapshotContractorSchema>;
export type BillingSnapshotDetail = z.infer<typeof billingSnapshotDetailSchema>;
