import { z } from 'zod';

export const dashboardAddressSchema = z
    .object({
        id: z.string().uuid(),
        city: z.string().nullable().optional(),
        street: z.string().nullable().optional(),
        house_number: z.string().nullable().optional(),
    })
    .passthrough();

export const dashboardClientRefSchema = z
    .object({
        id: z.string().uuid(),
        name: z.string().nullable(),
        address: dashboardAddressSchema.nullable().optional(),
    })
    .passthrough();

export const dashboardLossSegmentSchema = z.object({
    key: z.enum(['no_apply', 'pending', 'noshow', 'cancelled']),
    count: z.number().int().min(0),
});

export const dashboardPendingSummarySchema = z
    .object({
        count: z.number().int().min(0),
        avg_waiting_days: z.number().nullable(),
        max_waiting_days: z.number().nullable(),
        waiting_over_7: z.number().int().min(0),
    })
    .passthrough();

export const dashboardFunnelLeaksSchema = z
    .object({
        no_apply: z.number().int().min(0),
        apply_not_confirmed: z.number().int().min(0),
        confirmed_not_worked: z.number().int().min(0),
        worked_not_rated: z.number().int().min(0),
    })
    .passthrough();

const nonNegativeNumericSchema = z.union([z.number().finite().min(0), z.string().regex(/^\d+(\.\d+)?$/)]);
const isoCurrencyCodeSchema = z.string().regex(/^[A-Z]{3}$/);

export const dashboardKpiWorkedSchema = z
    .object({
        agreed_assignments: z.number().int().min(0),
        confirmed_assignments: z.number().int().min(0),
        worked_hours: nonNegativeNumericSchema,
        pay_by_currency: z.record(isoCurrencyCodeSchema, nonNegativeNumericSchema),
    })
    .passthrough();

export const dashboardOverviewSchema = z
    .object({
        generated_at: z.string().min(1),
        period: z.object({
            date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        }),
        filters: z
            .object({
                client_ids: z.array(z.string()),
                clients_total: z.number().int().min(0),
                clients_selected: z.number().int().min(0),
            })
            .passthrough(),
        funnel: z
            .object({
                created: z.number().int().min(0),
                with_apply: z.number().int().min(0),
                with_confirmed: z.number().int().min(0),
                with_worked: z.number().int().min(0),
                with_rated: z.number().int().min(0),
                leaks: dashboardFunnelLeaksSchema.optional(),
                legends: z.record(z.string(), z.string()).optional(),
            })
            .passthrough(),
        pending_summary: dashboardPendingSummarySchema.optional(),
        kpis: z
            .object({
                worked: dashboardKpiWorkedSchema,
            })
            .passthrough()
            .optional(),
        losses: z.object({
            denominator_shifts: z.number().int().min(0),
            segments: z.array(dashboardLossSegmentSchema),
        }),
        quality: z
            .object({
                worked: z.unknown(),
            })
            .passthrough()
            .optional(),
    })
    .passthrough();

export const dashboardLocationItemSchema = z
    .object({
        client: dashboardClientRefSchema,
        supervisor_name: z.string().nullable().optional(),
        created: z.number().int().min(0),
        applies: z.number().int().min(0),
        confirmed: z.number().int().min(0),
        noshow: z.number().int().min(0),
        worked: z.number().int().min(0),
    })
    .passthrough();

export const dashboardLocationsResponseSchema = z
    .object({
        results: z.array(dashboardLocationItemSchema),
    })
    .passthrough();

export const dashboardPeopleLocationItemSchema = z
    .object({
        client: dashboardClientRefSchema,
        supervisor_name: z.string().nullable().optional(),
        installed: z.number().int().min(0),
        total: z.number().int().min(0),
        has_shifts_in_period: z.boolean(),
    })
    .passthrough();

export const dashboardPeopleCategoryItemSchema = z
    .object({
        category_id: z.string().uuid(),
        name: z.string().min(1),
        installed: z.number().int().min(0),
        total: z.number().int().min(0),
    })
    .passthrough();

export const dashboardPeopleResponseSchema = z
    .object({
        as_of: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        kpis: z
            .object({
                total: z.number().int().min(0),
                installed: z.number().int().min(0),
                with_device: z.number().int().min(0),
                entered_app: z.number().int().min(0),
                active_7d: z.number().int().min(0),
                inactive_7d: z.number().int().min(0),
                not_installed: z.number().int().min(0),
            })
            .passthrough(),
        by_location: z.array(dashboardPeopleLocationItemSchema),
        by_category: z.array(dashboardPeopleCategoryItemSchema),
    })
    .passthrough();

export const dashboardPeopleLocationsPageSchema = z.object({
    count: z.number().int().min(0),
    next: z.string().nullable(),
    previous: z.string().nullable(),
    results: z.array(dashboardPeopleLocationItemSchema),
});

export const dashboardPeopleCategoriesPageSchema = z.object({
    count: z.number().int().min(0),
    next: z.string().nullable(),
    previous: z.string().nullable(),
    results: z.array(dashboardPeopleCategoryItemSchema),
});

export const dashboardOutcomeItemSchema = z
    .object({
        contractor_shift_id: z.string().uuid(),
        contractor_id: z.string().uuid(),
        full_name: z.string().nullable(),
        client: dashboardClientRefSchema,
        category_name: z.string().nullable(),
        shift_start: z.string().min(1),
        outcome: z.string().min(1),
        status: z.string().min(1),
    })
    .passthrough();

export const dashboardOutcomesPageSchema = z.object({
    count: z.number().int().min(0),
    next: z.string().nullable(),
    previous: z.string().nullable(),
    results: z.array(dashboardOutcomeItemSchema),
});

export const PENDING_REJECTED_POSITIONS = [
    'агент',
    'адміністратор',
    'HR',
    'супервайзер',
    'користувач',
    'автоматично',
] as const;

export type PendingRejectedPosition = (typeof PENDING_REJECTED_POSITIONS)[number];

/**
 * Strict schema for `rejected_by` on `/v1/tenants/dashboard/pending/` (#23591).
 * `.strict()` guarantees no PII/internal fields (`phone`, `email`, `id`, `user_id`) leak.
 */
export const dashboardPendingRejectedBySchema = z
    .object({
        full_name: z.string().min(1),
        position: z.enum(PENDING_REJECTED_POSITIONS),
        rejected_at: z.string().datetime({ offset: true }),
        // Nullable string per #23591 v2 (Journal #125938 / #126016); optional until BE 2b1f8da deploys to dev (enforced in DSB-DASH-028).
        reason: z.string().nullable().optional(),
    })
    .strict();

export const dashboardPendingItemSchema = z
    .object({
        contractor_shift_id: z.string().uuid(),
        contractor_id: z.string().uuid(),
        full_name: z.string().min(1),
        client: dashboardClientRefSchema.nullable(),
        category_name: z.string().nullable(),
        shift_start: z.string().datetime({ offset: true }),
        waiting_days: z.number().int().min(0),
        rejected_by: dashboardPendingRejectedBySchema.nullable(),
    })
    .passthrough();

export const dashboardPendingPageSchema = z.object({
    count: z.number().int().min(0),
    next: z.string().nullable(),
    previous: z.string().nullable(),
    results: z.array(dashboardPendingItemSchema),
});

export type DashboardKpiWorked = z.infer<typeof dashboardKpiWorkedSchema>;
export type DashboardOverview = z.infer<typeof dashboardOverviewSchema>;
export type DashboardLocationsResponse = z.infer<typeof dashboardLocationsResponseSchema>;
export type DashboardPeopleResponse = z.infer<typeof dashboardPeopleResponseSchema>;
export type DashboardPeopleLocationsPage = z.infer<typeof dashboardPeopleLocationsPageSchema>;
export type DashboardPeopleCategoriesPage = z.infer<typeof dashboardPeopleCategoriesPageSchema>;
export type DashboardOutcomesPage = z.infer<typeof dashboardOutcomesPageSchema>;
export type DashboardPendingRejectedBy = z.infer<typeof dashboardPendingRejectedBySchema>;
export type DashboardPendingItem = z.infer<typeof dashboardPendingItemSchema>;
export type DashboardPendingPage = z.infer<typeof dashboardPendingPageSchema>;
