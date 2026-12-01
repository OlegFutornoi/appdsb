import { z } from 'zod';

const isoDateTimeSchema = z.iso.datetime({ offset: true });

export const sessionOnboardingEventSchema = z.looseObject({
    table: z.literal('session_onboarding'),
    session_id: z.string().uuid(),
    date: isoDateTimeSchema,
    placement: z.string().min(1),
    step_name: z.string().min(1),
    action_id: z.union([z.literal(1), z.literal(2)]),
    flags: z.number().int().nonnegative(),
    data: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const sessionSearchEventSchema = z.looseObject({
    table: z.literal('session_search'),
    session_id: z.string().uuid(),
    search_id: z.string().uuid(),
    date: isoDateTimeSchema,
    type: z.enum(['serp', 'map']),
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
    type: z.enum([
        'click_input_keyword',
        'keyword_input_success',
        'click_input_region',
        'region_input_success',
        'click_switch_to_map',
        'click_switch_to_serp',
        'click_my_location',
        'click_on_map',
    ]),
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
    action_type: z.number().int().min(1).max(10),
    flags: z.number().int().nonnegative(),
    data: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const sessionActionEventSchema = z.looseObject({
    table: z.literal('session_action'),
    session_id: z.string().uuid(),
    action_id: z.string().uuid(),
    date: isoDateTimeSchema,
    type: z.enum(['click_search_tab', 'click_tasks_tab', 'click_shift_tab', 'click_profile_tab']),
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

export type AnalyticsEvent = z.infer<typeof analyticsEventSchema>;
export type AnalyticsSessionEventsResponse = z.infer<typeof analyticsSessionEventsResponseSchema>;
