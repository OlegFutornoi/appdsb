import { z } from 'zod';

export const promoCampaignStatusSchema = z.enum(['scheduled', 'active', 'finished', 'disabled']);

export const promoCampaignLocationSchema = z
    .object({
        id: z.string().uuid(),
        name: z.string().min(1),
        shop_number: z.string().nullable().optional(),
        address: z.string().nullable().optional(),
        client_type: z
            .object({
                id: z.string().uuid(),
                name: z.string().min(1),
            })
            .nullable()
            .optional(),
    })
    .passthrough();

export const promoCampaignSummarySchema = z
    .object({
        id: z.string().uuid(),
        name: z.string().min(1),
        description: z.string().optional().default(''),
        date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        status: promoCampaignStatusSchema,
        is_active: z.boolean(),
        reward_type: z.string().min(1),
        reward_value: z.union([z.string(), z.number()]),
        badge_text: z.string().max(40),
        locations_count: z.number().int().min(0),
        shifts_count: z.number().int().min(0),
        created_at: z.string().optional(),
        updated_at: z.string().optional(),
    })
    .passthrough();

export const promoCampaignDetailSchema = promoCampaignSummarySchema.extend({
    locations: z.array(promoCampaignLocationSchema),
});

export const promoCampaignListSchema = z
    .object({
        count: z.number().int().min(0),
        next: z.string().nullable(),
        previous: z.string().nullable(),
        results: z.array(promoCampaignSummarySchema),
    })
    .passthrough();

export const promoCampaignReportTotalsSchema = z
    .object({
        shifts: z.number().int().min(0),
        paid_hours: z.string(),
        cost: z.array(z.unknown()),
    })
    .passthrough();

export const promoCampaignReportSchema = z
    .object({
        count: z.number().int().min(0),
        next: z.string().nullable(),
        previous: z.string().nullable(),
        results: z.array(z.record(z.string(), z.unknown())),
        totals: promoCampaignReportTotalsSchema,
    })
    .passthrough();

export const notificationDeviceUidSchema = z
    .object({
        id: z.string().uuid(),
        user: z.string().uuid().optional(),
        device_id: z.string().min(1),
        device_type: z.string().min(1),
        app_version: z.string().nullable().optional(),
    })
    .passthrough();

export type PromoCampaignSummary = z.infer<typeof promoCampaignSummarySchema>;
export type PromoCampaignDetail = z.infer<typeof promoCampaignDetailSchema>;
export type PromoCampaignList = z.infer<typeof promoCampaignListSchema>;
export type PromoCampaignReport = z.infer<typeof promoCampaignReportSchema>;
export type NotificationDeviceUid = z.infer<typeof notificationDeviceUidSchema>;
