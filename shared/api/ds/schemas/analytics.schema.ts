import { z } from 'zod';
import {
    JDP_ACTION_TYPES,
    ONBOARDING_ACTION_IDS,
    PRODUCT_EVENT_CLIENT_NAMES,
    PRODUCT_EVENTS_MAX_BATCH_SIZE,
    SEARCH_ACTION_TYPES,
    SEARCH_TYPES,
    SESSION_ACTION_TYPES,
} from '@shared/api/ds/schemas/analyticsCatalog.js';

const isoDateTimeSchema = z.iso.datetime({ offset: true });

export const sessionOnboardingEventSchema = z.looseObject({
    table: z.literal('session_onboarding'),
    session_id: z.string().uuid(),
    date: isoDateTimeSchema,
    placement: z.string().min(1),
    step_name: z.string().min(1),
    action_id: z.union([z.literal(ONBOARDING_ACTION_IDS.SHOW), z.literal(ONBOARDING_ACTION_IDS.FINISH)]),
    flags: z.number().int().nonnegative(),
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
    flags: z.number().int().nonnegative(),
    data: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const sessionSearchActionEventSchema = z.looseObject({
    table: z.literal('session_search_action'),
    session_id: z.string().uuid(),
    event_id: z.string().uuid(),
    search_id: z.string().uuid(),
    date: isoDateTimeSchema,
    type: z.enum(SEARCH_ACTION_TYPES),
    flags: z.number().int().nonnegative(),
    data: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const sessionJdpEventSchema = z.looseObject({
    table: z.literal('session_jdp'),
    session_id: z.string().uuid(),
    jdp_id: z.string().uuid(),
    date: isoDateTimeSchema,
    order_id: z.string().uuid(),
    search_id: z.string().uuid().nullable(),
    flags: z.number().int().nonnegative(),
    data: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const sessionJdpActionEventSchema = z.looseObject({
    table: z.literal('session_jdp_action'),
    session_id: z.string().uuid(),
    event_id: z.string().uuid(),
    jdp_id: z.string().uuid(),
    date: isoDateTimeSchema,
    action_type: z.number().int().min(JDP_ACTION_TYPES.VIEW).max(JDP_ACTION_TYPES.CLICK_REMIND),
    flags: z.number().int().nonnegative(),
    data: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const sessionActionEventSchema = z.looseObject({
    table: z.literal('session_action'),
    session_id: z.string().uuid(),
    action_id: z.string().uuid(),
    date: isoDateTimeSchema,
    type: z.enum(SESSION_ACTION_TYPES),
    flags: z.number().int().nonnegative(),
    data: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const installSessionEventSchema = z.looseObject({
    table: z.literal('install_session'),
    session_id: z.string().uuid(),
    start_date: isoDateTimeSchema,
    end_date: isoDateTimeSchema.nullable().optional(),
    flags: z.number().int().nonnegative(),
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
