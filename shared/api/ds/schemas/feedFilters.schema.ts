import { z } from 'zod';

/** Single quick-filter tag chip returned by GET /v2/orders/order/feed-filters/. */
export const feedFilterTagSchema = z.looseObject({
    code: z.string().min(1),
    title: z.string().min(1),
    is_available: z.boolean(),
});

export type FeedFilterTag = z.infer<typeof feedFilterTagSchema>;

/** Single brand chip returned by GET /v2/orders/order/feed-filters/. */
export const feedFilterBrandSchema = z.looseObject({
    name: z.string().min(1),
    logo: z.string().min(1).nullable(),
});

export type FeedFilterBrand = z.infer<typeof feedFilterBrandSchema>;

/** Response payload for GET /v2/orders/order/feed-filters/. */
export const feedFiltersResponseSchema = z.looseObject({
    tags: z.array(feedFilterTagSchema).min(1),
    brands: z.array(feedFilterBrandSchema),
});

export type FeedFiltersResponse = z.infer<typeof feedFiltersResponseSchema>;

/** Tag badge attached to an order card in GET /v2/orders/order/open/. */
export const orderFeedTagSchema = z.looseObject({
    code: z.string().min(1),
    title: z.string().min(1),
});

export type OrderFeedTag = z.infer<typeof orderFeedTagSchema>;

/** Order advantage dictionary item returned by GET /v1/orders/order-advantages/. */
export const orderAdvantageItemSchema = z.looseObject({
    id: z.string().uuid(),
    title: z.string().min(1),
    is_primary: z.boolean().optional(),
});

export type OrderAdvantageItem = z.infer<typeof orderAdvantageItemSchema>;

export const orderAdvantagesPageSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    results: z.array(orderAdvantageItemSchema),
});

export type OrderAdvantagesPage = z.infer<typeof orderAdvantagesPageSchema>;

/** Key requirement dictionary item returned by GET /v1/orders/key-requirements/. */
export const keyRequirementItemSchema = z.looseObject({
    id: z.string().uuid(),
    title: z.string().min(1),
    is_primary: z.boolean().optional(),
    is_visible: z.boolean().optional(),
});

export type KeyRequirementItem = z.infer<typeof keyRequirementItemSchema>;

export const keyRequirementsPageSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    results: z.array(keyRequirementItemSchema),
});

export type KeyRequirementsPage = z.infer<typeof keyRequirementsPageSchema>;

/** Experience requirement dictionary item returned by GET /v1/orders/expirience-requirements/. */
export const experienceRequirementItemSchema = z.looseObject({
    id: z.string().uuid(),
    title: z.string().min(1),
});

export type ExperienceRequirementItem = z.infer<typeof experienceRequirementItemSchema>;

export const experienceRequirementsPageSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    results: z.array(experienceRequirementItemSchema),
});

export type ExperienceRequirementsPage = z.infer<typeof experienceRequirementsPageSchema>;

export const feedOpenOrderCategorySchema = z.looseObject({
    id: z.string().uuid(),
    name: z.string().min(1),
    image: z.string().nullable().optional(),
});

export type FeedOpenOrderCategory = z.infer<typeof feedOpenOrderCategorySchema>;

const feedOpenOrderAddressSchema = z
    .looseObject({
        street: z.string().nullable().optional(),
        house_number: z.string().nullable().optional(),
        city: z.string().nullable().optional(),
        country: z.string().nullable().optional(),
    })
    .refine(
        (addr) =>
            Object.keys(addr).length === 0 ||
            addr.street !== undefined ||
            addr.house_number !== undefined ||
            addr.city !== undefined ||
            addr.country !== undefined,
        { message: 'Expected valid address_dict fields' }
    );

/** Open order item returned by GET /v2/orders/order/open/ with feed_tags, shift dates, and criteria fields. */
export const feedOpenOrderItemSchema = z.looseObject({
    id: z.string().uuid(),
    name: z.string().min(1),
    client: z.looseObject({
        id: z.string().uuid().optional(),
        name: z.string().min(1),
        logo: z.string().nullable().optional(),
    }),
    date_start: z.iso.datetime({ offset: true }).nullable().optional(),
    date_end: z.iso.datetime({ offset: true }).nullable().optional(),
    address_dict: feedOpenOrderAddressSchema.nullable().optional(),
    categories: z.array(feedOpenOrderCategorySchema).optional(),
    order_advantages: z
        .array(
            z.looseObject({
                id: z.string().uuid().optional(),
                title: z.string().min(1),
            })
        )
        .optional(),
    key_requirements: z
        .array(
            z.looseObject({
                id: z.string().uuid().optional(),
                title: z.string().min(1),
                is_primary: z.boolean().optional(),
                is_visible: z.boolean().optional(),
            })
        )
        .optional(),
    experience_requirements2: z
        .looseObject({
            id: z.string().uuid().optional(),
            title: z.string().min(1),
        })
        .nullable()
        .optional(),
    feed_tags: z.array(orderFeedTagSchema),
});

export type FeedOpenOrderItem = z.infer<typeof feedOpenOrderItemSchema>;

export const feedOpenOrdersPageSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    next: z.string().nullable().optional(),
    previous: z.string().nullable().optional(),
    results: z.array(feedOpenOrderItemSchema),
});

export type FeedOpenOrdersPage = z.infer<typeof feedOpenOrdersPageSchema>;

/** Validation error payload returned by GET /v2/orders/order/open/ on invalid `shift_date`. */
export const shiftDateErrorSchema = z.looseObject({
    shift_date: z.array(z.string().min(1)).min(1),
});

export type ShiftDateError = z.infer<typeof shiftDateErrorSchema>;
