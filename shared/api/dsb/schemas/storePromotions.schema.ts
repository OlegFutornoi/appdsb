import { z } from 'zod';

const decimalStringSchema = z.string().regex(/^-?\d+(?:\.\d+)?$/, 'Expected numeric decimal string');
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date');
const isoDateTimeSchema = z.iso.datetime({ offset: true });
const promoMonthSchema = z.string().regex(/^\d{4}-\d{2}$/, 'Expected YYYY-MM promo month');

export const clientTypeRefSchema = z.looseObject({
    id: z.uuid(),
    name: z.string().min(1),
});

export const clientTypesListResponseSchema = z.union([
    z.array(clientTypeRefSchema),
    z.looseObject({
        results: z.array(clientTypeRefSchema),
    }),
]);

export const storePromotionCompactReportSchema = z.looseObject({
    dry_run: z.boolean(),
    applied: z.boolean(),
    tenant: z.uuid(),
    promo_month: isoDateSchema,
    matched: z.number().int().nonnegative(),
    unknown_shop_numbers: z.array(z.string()),
    invalid_rows: z.array(
        z.looseObject({
            row: z.number().int().nonnegative(),
            shop_number: z.string(),
            error: z.string().min(1),
        })
    ),
});

export const storePromotionShopSchema = z.looseObject({
    id: z.uuid(),
    shop_number: z.string().min(1),
    name: z.string().min(1),
    address: z.string().nullable().optional(),
    client_type: clientTypeRefSchema.nullable().optional(),
});

export const storePromotionItemSchema = z.looseObject({
    id: z.uuid(),
    promo_month: isoDateSchema,
    is_active: z.boolean(),
    shop: storePromotionShopSchema,
});

export const storePromotionsListResponseSchema = z.looseObject({
    promo_month: promoMonthSchema,
    results: z.array(storePromotionItemSchema),
});

export const storePromotionInvalidRowSchema = z.looseObject({
    row: z.number().int().nonnegative(),
    shop_number: z.string(),
    error: z.string().min(1),
});

export const storePromotionImportReportSchema = z.looseObject({
    dry_run: z.boolean(),
    applied: z.boolean(),
    tenant: z.uuid(),
    promo_month: isoDateSchema,
    matched: z.number().int().nonnegative(),
    activated: z.number().int().nonnegative(),
    deactivated: z.number().int().nonnegative(),
    unknown_shop_numbers: z.array(z.string()),
    inactive_shop_numbers: z.array(z.string()),
    duplicate_shop_numbers: z.array(z.string()),
    invalid_rows: z.array(storePromotionInvalidRowSchema),
    future_shifts_to_raise: z.number().int().nonnegative(),
    future_shifts_held: z.number().int().nonnegative(),
    future_shifts_to_reset: z.number().int().nonnegative(),
    unchanged_protected: z.number().int().nonnegative(),
});

export const createdCompanyLocationSchema = z.looseObject({
    id: z.uuid(),
    name: z.string().min(1),
    shop_number: z.string().nullable().optional(),
    is_hot: z.boolean().optional(),
    is_active: z.boolean().optional(),
    client_type: z.union([z.uuid(), clientTypeRefSchema]).nullable().optional(),
});

export const companyHotListItemSchema = z.looseObject({
    id: z.uuid(),
    name: z.string().min(1),
    shop_number: z.string().nullable().optional(),
    is_hot: z.boolean(),
    is_active: z.boolean().optional(),
    client_type: z.union([z.uuid(), clientTypeRefSchema]).nullable().optional(),
});

export const companyHotListResponseSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    next: z.string().nullable().optional(),
    previous: z.string().nullable().optional(),
    results: z.array(companyHotListItemSchema),
});

export const crmHotOrderShiftSchema = z.looseObject({
    id: z.uuid(),
    date_start: isoDateTimeSchema,
    date_end: isoDateTimeSchema,
    shift_cost: decimalStringSchema.nullable().optional(),
    is_promo_rate: z.boolean(),
});

export const crmHotOrderSchema = z.looseObject({
    id: z.uuid(),
    name: z.string().min(1),
    status: z.string().min(1),
    hourly_rate: decimalStringSchema.nullable(),
    is_hot_offer: z.boolean(),
    promo_hourly_rate: decimalStringSchema.nullable(),
    shifts: z.array(crmHotOrderShiftSchema).optional(),
});

export type ClientTypeRef = z.infer<typeof clientTypeRefSchema>;
export type StorePromotionShop = z.infer<typeof storePromotionShopSchema>;
export type StorePromotionItem = z.infer<typeof storePromotionItemSchema>;
export type StorePromotionsListResponse = z.infer<typeof storePromotionsListResponseSchema>;
export type StorePromotionInvalidRow = z.infer<typeof storePromotionInvalidRowSchema>;
export type StorePromotionImportReport = z.infer<typeof storePromotionImportReportSchema>;
export type CreatedCompanyLocation = z.infer<typeof createdCompanyLocationSchema>;
export type CompanyHotListItem = z.infer<typeof companyHotListItemSchema>;
export type CompanyHotListResponse = z.infer<typeof companyHotListResponseSchema>;
export type CrmHotOrderShift = z.infer<typeof crmHotOrderShiftSchema>;
export type CrmHotOrder = z.infer<typeof crmHotOrderSchema>;
