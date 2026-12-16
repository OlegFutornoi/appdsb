import { z } from 'zod';

export const orderShiftSchema = z.looseObject({
    id: z.string().min(1),
    date_start: z.string().min(1),
    date_end: z.string().min(1),
    count_employees: z.number().int().nonnegative().optional(),
    shift_cost: z.union([z.string(), z.number()]).nullable().optional(),
    shift_currency: z.string().nullable().optional(),
    is_promo_rate: z.boolean().optional(),
});

export const orderLunchFieldsSchema = z.looseObject({
    is_lunch_paid: z.boolean(),
    lunch_duration: z.number().int().min(0).max(32767).nullable(),
    lunch_rate: z.union([z.string(), z.number()]).nullable(),
});

export type OrderLunchFields = z.infer<typeof orderLunchFieldsSchema>;

export const orderEntitySchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().min(1),
    status: z.string().min(1),
    is_open: z.boolean().optional(),
    hourly_rate: z.union([z.string(), z.number()]).nullable().optional(),
    is_hot_offer: z.boolean().optional(),
    promo_hourly_rate: z.union([z.string(), z.number()]).nullable().optional(),
    is_lunch_paid: z.boolean().optional(),
    lunch_duration: z.number().int().min(0).max(32767).nullable().optional(),
    lunch_rate: z.union([z.string(), z.number()]).nullable().optional(),
    shifts: z.array(orderShiftSchema).optional(),
});

export const hrProfileSchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().optional(),
    phone: z.string().optional(),
    company: z.looseObject({
        id: z.string().min(1),
        name: z.string().min(1),
        hr_moderation: z.boolean().optional(),
        auto_publish: z.boolean().optional(),
        hr_applications_access: z.boolean().optional(),
        external_shift_control: z.boolean().optional(),
    }),
});

const openOrderClientSchema = z.looseObject({
    id: z.string().min(1).optional(),
    name: z.string(),
    logo: z.string().nullable().optional(),
    image: z.string().nullable().optional(),
});

export const openOrderItemSchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().optional(),
    client: openOrderClientSchema.nullable().optional(),
    order_display_company_name: z.string().nullable().optional(),
    order_display_company_logo: z.string().nullable().optional(),
    is_hot_offer: z.boolean().optional(),
    is_campaign_promo: z.boolean().optional(),
    promo_badge_text: z.string().nullable().optional(),
});

export type OpenOrderItem = z.infer<typeof openOrderItemSchema>;

export const openOrdersResponseSchema = z.union([
    z.array(openOrderItemSchema),
    z.looseObject({
        count: z.number().int().nonnegative().optional(),
        results: z.array(openOrderItemSchema),
    }),
]);

const crmOrderAddressSchema = z.looseObject({
    id: z.string().min(1),
    city: z.string().nullable().optional(),
    street: z.string().nullable().optional(),
    house_number: z.string().nullable().optional(),
});

export const crmOrderDetailSchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().min(1),
    status: z.string().min(1),
    form_number: z.string(),
    client: z
        .union([
            z.string().min(1),
            z.looseObject({
                id: z.string().min(1),
                name: z.string().optional(),
            }),
        ])
        .nullable()
        .optional(),
    addresses: z.array(crmOrderAddressSchema).optional(),
    category: z
        .union([z.string().min(1), z.looseObject({ id: z.string().min(1) })])
        .nullable()
        .optional(),
    categories: z.array(z.looseObject({ id: z.string().min(1) })).optional(),
    is_open: z.boolean().optional(),
    date_end: z.string().nullable().optional(),
    hourly_rate: z.union([z.string(), z.number()]).nullable().optional(),
    is_hot_offer: z.boolean().optional(),
    promo_hourly_rate: z.union([z.string(), z.number()]).nullable().optional(),
    shifts: z.array(orderShiftSchema).optional(),
    is_lunch_paid: z.boolean().optional(),
    lunch_duration: z.number().int().min(0).max(32767).nullable().optional(),
    lunch_rate: z.union([z.string(), z.number()]).nullable().optional(),
    deeplink: z.string(),
});

export const crmOrdersListResponseSchema = z.union([
    z.array(crmOrderDetailSchema),
    z.looseObject({
        count: z.number().int().nonnegative().optional(),
        results: z.array(crmOrderDetailSchema),
    }),
]);

export function extractOrderCategoryIds(order: CrmOrderDetail): string[] {
    const ids = new Set<string>();
    if (typeof order.category === 'string' && order.category.length > 0) {
        ids.add(order.category);
    } else if (order.category && typeof order.category === 'object' && typeof order.category.id === 'string') {
        ids.add(order.category.id);
    }
    for (const cat of order.categories ?? []) {
        if (cat.id) {
            ids.add(cat.id);
        }
    }
    return [...ids];
}

export function assertValidOrderDeeplinkUrl(deeplink: string, orderId: string, categoryIds?: string[]): URL {
    if (deeplink.trim() !== deeplink) {
        throw new Error(`Order ${orderId} deeplink has leading/trailing whitespace: "${deeplink}"`);
    }
    const parsed = new URL(deeplink);
    if (parsed.protocol !== 'https:') {
        throw new Error(`Order ${orderId} deeplink must use https:, got "${parsed.protocol}"`);
    }
    if (!parsed.hostname.endsWith('onelink.me')) {
        throw new Error(`Order ${orderId} deeplink host must end with onelink.me, got "${parsed.hostname}"`);
    }
    if (parsed.searchParams.get('deep_link_value') !== orderId) {
        throw new Error(
            `Order ${orderId} deeplink deep_link_value="${parsed.searchParams.get('deep_link_value')}" !== "${orderId}"`
        );
    }
    if (parsed.searchParams.get('deep_link_sub1') !== 'order') {
        throw new Error(
            `Order ${orderId} deeplink deep_link_sub1="${parsed.searchParams.get('deep_link_sub1')}" !== "order"`
        );
    }
    const sub2 = parsed.searchParams.get('deep_link_sub2');
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!sub2 || !uuidRe.test(sub2)) {
        throw new Error(`Order ${orderId} deeplink deep_link_sub2 must be a valid UUID, got "${sub2}"`);
    }
    if (categoryIds && categoryIds.length > 0 && !categoryIds.includes(sub2)) {
        throw new Error(
            `Order ${orderId} deeplink deep_link_sub2="${sub2}" not in allowed categories [${categoryIds.join(', ')}]`
        );
    }
    return parsed;
}

export function requireDefined<T>(value: T | undefined, message: string): T {
    if (value === undefined) {
        throw new Error(message);
    }
    return value;
}

export function assertOrderDeeplinkStringOrValidUrl(order: CrmOrderDetail): void {
    if (typeof order.deeplink !== 'string') {
        throw new Error(`Order ${order.id} (${order.status}) deeplink must be string, got ${typeof order.deeplink}`);
    }
    if (order.status === 'moderation' && order.deeplink !== '') {
        throw new Error(`Moderation order ${order.id} must have empty deeplink, got "${order.deeplink}"`);
    }
    if (order.deeplink.length > 0) {
        assertValidOrderDeeplinkUrl(order.deeplink, order.id, extractOrderCategoryIds(order));
    }
}

export function assertRawOrderListDeeplinksAreStrings(status: number, rawData: unknown): void {
    if (status !== 200) return;
    const raw = rawData as { results?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>;
    const items = Array.isArray(raw) ? raw : (raw?.results ?? []);
    for (const item of items.slice(0, 10)) {
        if (typeof item.deeplink !== 'string') {
            throw new Error(`Expected deeplink to be string on item ${String(item.id)}, got ${typeof item.deeplink}`);
        }
    }
}

export const orderCloneResponseSchema = z.looseObject({
    id: z.string().uuid(),
});

export type OrderEntity = z.infer<typeof orderEntitySchema>;
export type OrderShiftEntity = z.infer<typeof orderShiftSchema>;
export type HrProfile = z.infer<typeof hrProfileSchema>;
export type CrmOrderDetail = z.infer<typeof crmOrderDetailSchema>;
export type OrderCloneResponse = z.infer<typeof orderCloneResponseSchema>;
