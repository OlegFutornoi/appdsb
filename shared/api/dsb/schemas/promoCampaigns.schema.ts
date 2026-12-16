import { z } from 'zod';

const decimalStringSchema = z.string().regex(/^-?\d+(?:\.\d+)?$/, 'Expected numeric decimal string');
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date');
const isoDateTimeSchema = z.iso.datetime({ offset: true });

export const PROMO_CAMPAIGN_STATUSES = ['scheduled', 'active', 'finished', 'disabled'] as const;
export const PROMO_REWARD_TYPES = ['cashback_bonus'] as const;

export const promoCampaignBadgeSchema = z.looseObject({
    id: z.uuid(),
    reward_type: z.enum(PROMO_REWARD_TYPES),
    reward_value: decimalStringSchema,
    badge_text: z.string().min(1).max(40),
});

export const promoCampaignLocationItemSchema = z.looseObject({
    id: z.uuid(),
    name: z.string().min(1),
    shop_number: z.string().nullable().optional(),
    address: z
        .union([z.string(), z.record(z.string(), z.unknown())])
        .nullable()
        .optional(),
});

export const promoCampaignListItemSchema = z.looseObject({
    id: z.uuid(),
    name: z.string().min(1).max(255),
    description: z.string().max(255).optional(),
    date_from: isoDateSchema,
    date_to: isoDateSchema,
    status: z.enum(PROMO_CAMPAIGN_STATUSES),
    is_active: z.boolean(),
    reward_type: z.enum(PROMO_REWARD_TYPES),
    reward_value: decimalStringSchema,
    badge_text: z.string().min(1).max(40),
    locations_count: z.number().int().nonnegative(),
    shifts_count: z.number().int().nonnegative(),
    created_at: isoDateTimeSchema.nullable().optional(),
    updated_at: isoDateTimeSchema.nullable().optional(),
});

export const promoCampaignListResponseSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    next: z.string().nullable(),
    previous: z.string().nullable(),
    results: z.array(promoCampaignListItemSchema),
});

export const promoCampaignDetailSchema = promoCampaignListItemSchema.extend({
    locations: z.array(promoCampaignLocationItemSchema),
});

export const promoCampaignReportCostSchema = z.looseObject({
    currency: z.string().regex(/^[A-Z]{3}$/, 'Expected 3-letter ISO currency code'),
    amount: decimalStringSchema,
});

export const promoCampaignReportRowSchema = z.looseObject({
    contractor_shift_id: z.uuid(),
    date_start: isoDateTimeSchema,
    date_end: isoDateTimeSchema,
    client_id: z.uuid(),
    client_name: z.string().min(1),
    shop_number: z.string(),
    address: z.string(),
    contractor_id: z.uuid(),
    contractor_name: z.string().min(1),
    contractor_phone: z.string().min(1),
    external_staff_id: z.string(),
    paid_hours: decimalStringSchema,
    hourly_rate: decimalStringSchema,
    currency: z.string().regex(/^[A-Z]{3}$/, 'Expected 3-letter ISO currency code'),
    shift_cost: decimalStringSchema,
    condition: z.string().min(1),
});

export const promoCampaignReportTotalsSchema = z.looseObject({
    shifts: z.number().int().nonnegative(),
    paid_hours: decimalStringSchema,
    cost: z.array(promoCampaignReportCostSchema),
});

export const promoCampaignReportPageSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    next: z.string().nullable(),
    previous: z.string().nullable(),
    results: z.array(promoCampaignReportRowSchema),
    totals: promoCampaignReportTotalsSchema,
});

export const mobileOrderPromoSchema = z.looseObject({
    id: z.uuid(),
    name: z.string().min(1),
    hourly_rate: z.union([decimalStringSchema, z.number()]).nullable().optional(),
    rate_label: z.string().nullable().optional(),
    is_hot_offer: z.boolean(),
    is_campaign_promo: z.boolean(),
    promo_badge_text: z.string().nullable(),
    promo_campaign: promoCampaignBadgeSchema.nullable(),
});

export const mobileOpenOrdersPromoPageSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    next: z.string().nullable().optional(),
    previous: z.string().nullable().optional(),
    results: z.array(mobileOrderPromoSchema),
});

export const mobileShiftPromoSchema = z.looseObject({
    id: z.uuid(),
    date_start: isoDateTimeSchema,
    date_end: isoDateTimeSchema,
    is_campaign_promo: z.boolean(),
    promo_badge_text: z.string().nullable(),
    promo_campaign: promoCampaignBadgeSchema.nullable(),
});

export const mobileShiftPromoListSchema = z.array(mobileShiftPromoSchema);

export type PromoCampaignStatus = (typeof PROMO_CAMPAIGN_STATUSES)[number];
export type PromoRewardType = (typeof PROMO_REWARD_TYPES)[number];
export type PromoCampaignBadge = z.infer<typeof promoCampaignBadgeSchema>;
export type PromoCampaignLocationItem = z.infer<typeof promoCampaignLocationItemSchema>;
export type PromoCampaignListItem = z.infer<typeof promoCampaignListItemSchema>;
export type PromoCampaignListResponse = z.infer<typeof promoCampaignListResponseSchema>;
export type PromoCampaignDetail = z.infer<typeof promoCampaignDetailSchema>;
export type PromoCampaignReportCost = z.infer<typeof promoCampaignReportCostSchema>;
export type PromoCampaignReportRow = z.infer<typeof promoCampaignReportRowSchema>;
export type PromoCampaignReportTotals = z.infer<typeof promoCampaignReportTotalsSchema>;
export type PromoCampaignReportPage = z.infer<typeof promoCampaignReportPageSchema>;
export type MobileOrderPromo = z.infer<typeof mobileOrderPromoSchema>;
export type MobileOpenOrdersPromoPage = z.infer<typeof mobileOpenOrdersPromoPageSchema>;
export type MobileShiftPromo = z.infer<typeof mobileShiftPromoSchema>;
