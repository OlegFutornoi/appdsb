import { z } from 'zod';
import {
    ANALYTICS_LIMITS,
    JDP_ACTION_TYPES,
    ONBOARDING_ACTION_IDS,
    PRODUCT_EVENT_CLIENT_NAMES,
    PRODUCT_EVENTS_MAX_BATCH_SIZE,
    SEARCH_TYPES,
} from '@shared/api/ds/schemas/analyticsCatalog.js';

const isoDateTimeSchema = z.iso.datetime({ offset: true });
const nonBlankActionTypeSchema = z
    .string()
    .min(1)
    .max(ANALYTICS_LIMITS.ACTION_TYPE_MAX_LEN)
    .refine((value) => value.trim().length > 0, { message: 'Action type must not be blank' });
const analyticsFlagsSchema = z.number().int().nonnegative().max(ANALYTICS_LIMITS.FLAGS_MAX_VALUE);

export const sessionOnboardingEventSchema = z.looseObject({
    table: z.literal('session_onboarding'),
    session_id: z.string().uuid(),
    date: isoDateTimeSchema,
    placement: z.string().min(1),
    step_name: z.string().min(1),
    action_id: z.union([z.literal(ONBOARDING_ACTION_IDS.SHOW), z.literal(ONBOARDING_ACTION_IDS.FINISH)]),
    flags: analyticsFlagsSchema,
    data: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const sessionSearchEventSchema = z.looseObject({
    table: z.literal('session_search'),
    session_id: z.string().uuid(),
    search_id: z.string().uuid(),
    date: isoDateTimeSchema,
    type: z.enum(SEARCH_TYPES),
    keyword: z.string().nullable(),
    region: z.string().nullable(),
    result_total: z.number().int().nonnegative().nullable(),
    flags: analyticsFlagsSchema,
    data: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const sessionSearchActionEventSchema = z.looseObject({
    table: z.literal('session_search_action'),
    session_id: z.string().uuid(),
    event_id: z.string().uuid(),
    search_id: z.string().uuid(),
    date: isoDateTimeSchema,
    type: nonBlankActionTypeSchema,
    flags: analyticsFlagsSchema,
    data: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const sessionJdpEventSchema = z.looseObject({
    table: z.literal('session_jdp'),
    session_id: z.string().uuid(),
    jdp_id: z.string().uuid(),
    date: isoDateTimeSchema,
    order_id: z.string().uuid(),
    search_id: z.string().uuid().nullable(),
    flags: analyticsFlagsSchema,
    data: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const sessionJdpActionEventSchema = z.looseObject({
    table: z.literal('session_jdp_action'),
    session_id: z.string().uuid(),
    event_id: z.string().uuid(),
    jdp_id: z.string().uuid(),
    date: isoDateTimeSchema,
    action_type: z.number().int().min(JDP_ACTION_TYPES.VIEW).max(ANALYTICS_LIMITS.ACTION_TYPE_MAX_VALUE),
    flags: analyticsFlagsSchema,
    data: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const sessionActionEventSchema = z.looseObject({
    table: z.literal('session_action'),
    session_id: z.string().uuid(),
    action_id: z.string().uuid(),
    date: isoDateTimeSchema,
    type: nonBlankActionTypeSchema,
    flags: analyticsFlagsSchema,
    data: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const installSessionEventSchema = z.looseObject({
    table: z.literal('install_session'),
    session_id: z.string().uuid(),
    start_date: isoDateTimeSchema,
    end_date: isoDateTimeSchema.nullable().optional(),
    flags: analyticsFlagsSchema,
    source: z.string().nullable().optional(),
    utm_source: z.string().nullable().optional(),
    utm_medium: z.string().nullable().optional(),
    utm_campaign: z.string().nullable().optional(),
    data: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const analyticsEventSchema = z.discriminatedUnion('table', [
    sessionOnboardingEventSchema,
    sessionSearchEventSchema,
    sessionSearchActionEventSchema,
    sessionJdpEventSchema,
    sessionJdpActionEventSchema,
    sessionActionEventSchema,
    installSessionEventSchema,
]);

export const analyticsRejectedItemSchema = z
    .looseObject({
        index: z.number().int().nonnegative(),
        errors: z.record(z.string(), z.unknown()).optional(),
        reason: z.string().optional(),
        error: z.string().optional(),
        detail: z.string().optional(),
    })
    .refine((r) => Boolean(r.errors || r.reason || r.error || r.detail), {
        message: 'Rejected analytics item must include errors/reason/error/detail',
    });

export const analyticsSessionEventsResponseSchema = z.looseObject({
    accepted: z.number().int().nonnegative(),
    rejected: z.array(analyticsRejectedItemSchema),
});

export const productEventItemSchema = z.looseObject({
    event_id: z.string().uuid().optional(),
    event_name: z.enum(PRODUCT_EVENT_CLIENT_NAMES),
    occurred_at: isoDateTimeSchema.optional(),
    order_id: z.string().uuid().nullable().optional(),
});

export const productEventsRequestSchema = z.looseObject({
    events: z.array(productEventItemSchema).min(1).max(PRODUCT_EVENTS_MAX_BATCH_SIZE),
});

export const productEventsResponseSchema = z.looseObject({
    accepted: z.number().int().nonnegative(),
});

export type AnalyticsEvent = z.infer<typeof analyticsEventSchema>;
export type AnalyticsSessionEventsResponse = z.infer<typeof analyticsSessionEventsResponseSchema>;
export type ProductEventItem = z.infer<typeof productEventItemSchema>;
export type ProductEventsRequest = z.infer<typeof productEventsRequestSchema>;
export type ProductEventsResponse = z.infer<typeof productEventsResponseSchema>;
