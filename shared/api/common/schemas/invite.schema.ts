import { z } from 'zod';

export const INVITE_STATUSES = ['invited', 'rejected', 'confirmed'] as const;
export const INVITE_ACTIONS = ['reject', 'confirm'] as const;

const isoOffsetDateTimeSchema = z.iso.datetime({ offset: true });
const promoDecimalStringSchema = z.string().regex(/^-?\d+(?:\.\d+)?$/, 'Expected numeric decimal string');

const invitePromoCampaignBadgeSchema = z.looseObject({
    id: z.uuid(),
    reward_type: z.enum(['cashback_bonus']),
    reward_value: promoDecimalStringSchema,
    badge_text: z.string().min(1).max(40),
});

export const createOrderInviteResponseSchema = z.looseObject({
    detail: z.string().min(1),
    invite_id: z.uuid(),
});

export const crmInviteContractorSchema = z.looseObject({
    id: z.uuid(),
    full_name: z.string().min(1),
    age: z.union([z.number(), z.string()]).nullable().optional(),
    city_desired: z.string().nullable().optional(),
});

export const confirmedShiftSchema = z.looseObject({
    id: z.uuid(),
    date_start: isoOffsetDateTimeSchema,
    date_end: isoOffsetDateTimeSchema,
});

export const crmOrderInviteSchema = z.looseObject({
    id: z.uuid(),
    contractor: crmInviteContractorSchema,
    status: z.enum(INVITE_STATUSES),
    reject_reason: z.string().nullable().optional(),
    invited_at: isoOffsetDateTimeSchema,
    confirmed_shifts: z.array(confirmedShiftSchema),
    contractor_shifts: z.array(z.unknown()).optional(),
});

export const crmOrderInviteListSchema = z.array(crmOrderInviteSchema);

export const mobileInviteSummarySchema = z.looseObject({
    invite_id: z.uuid(),
    status: z.enum(INVITE_STATUSES),
    reject_reason: z.string().nullable().optional(),
    invited_at: isoOffsetDateTimeSchema,
    confirmed_shifts: z.array(confirmedShiftSchema),
});

export const mobileInvitesPageSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    next: z.string().nullable(),
    previous: z.string().nullable(),
    results: z.array(mobileInviteSummarySchema),
});

export const mobileInvitedOrderRefSchema = z.looseObject({
    id: z.uuid(),
    name: z.string().min(1),
    client: z.union([z.string().min(1), z.looseObject({ id: z.string().min(1) })]).optional(),
    hourly_rate: z
        .union([z.string().min(1), z.number()])
        .nullable()
        .optional(),
    address_dict: z.record(z.string(), z.unknown()).nullable().optional(),
    date_start: z.string().nullable().optional(),
    date_end: z.string().nullable().optional(),
    categories: z.array(z.unknown()).optional(),
    is_hot_offer: z.boolean().optional(),
    is_campaign_promo: z.boolean().optional(),
    promo_badge_text: z.string().nullable().optional(),
    promo_campaign: invitePromoCampaignBadgeSchema.nullable().optional(),
});

export const mobileInvitedOrderItemSchema = z.looseObject({
    invite_id: z.uuid(),
    invited_at: isoOffsetDateTimeSchema,
    order: mobileInvitedOrderRefSchema,
});

export const mobileInvitedOrdersListSchema = z.array(mobileInvitedOrderItemSchema);

export const mobileInviteShiftSchema = z.looseObject({
    id: z.uuid(),
    date_start: isoOffsetDateTimeSchema,
    date_end: isoOffsetDateTimeSchema,
    cost_template: z
        .union([z.string(), z.looseObject({ id: z.string().min(1) })])
        .nullable()
        .optional(),
    is_campaign_promo: z.boolean().optional(),
    promo_badge_text: z.string().nullable().optional(),
    promo_campaign: invitePromoCampaignBadgeSchema.nullable().optional(),
});

export const mobileInviteShiftsListSchema = z.array(mobileInviteShiftSchema);

export const mobileInviteDetailSchema = z.looseObject({
    invite_id: z.uuid(),
    invited_at: isoOffsetDateTimeSchema,
    status: z.enum(INVITE_STATUSES),
    reject_reason: z.string().nullable().optional(),
    order: mobileInvitedOrderRefSchema,
    confirmed_shifts: z.array(confirmedShiftSchema),
    shifts: z.array(mobileInviteShiftSchema).optional(),
});

export const mobileInviteActionResponseSchema = z.looseObject({
    invite_id: z.uuid(),
    status: z.enum(INVITE_STATUSES),
    reject_reason: z.string().nullable().optional(),
    invited_at: isoOffsetDateTimeSchema,
    confirmed_shifts: z.array(confirmedShiftSchema),
});

export type InviteStatus = (typeof INVITE_STATUSES)[number];
export type InviteAction = (typeof INVITE_ACTIONS)[number];
export type CreateOrderInviteResponse = z.infer<typeof createOrderInviteResponseSchema>;
export type ConfirmedShift = z.infer<typeof confirmedShiftSchema>;
export type CrmInviteContractor = z.infer<typeof crmInviteContractorSchema>;
export type CrmOrderInvite = z.infer<typeof crmOrderInviteSchema>;
export type MobileInviteSummary = z.infer<typeof mobileInviteSummarySchema>;
export type MobileInvitesPage = z.infer<typeof mobileInvitesPageSchema>;
export type MobileInvitedOrderRef = z.infer<typeof mobileInvitedOrderRefSchema>;
export type MobileInvitedOrderItem = z.infer<typeof mobileInvitedOrderItemSchema>;
export type MobileInviteShift = z.infer<typeof mobileInviteShiftSchema>;
export type MobileInviteDetail = z.infer<typeof mobileInviteDetailSchema>;
export type MobileInviteActionResponse = z.infer<typeof mobileInviteActionResponseSchema>;
