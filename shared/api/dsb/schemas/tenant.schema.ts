import { z } from 'zod';

export const tenantSummarySchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().min(1),
    is_active: z.boolean(),
    is_current: z.boolean(),
});

export const tenantListSchema = z.array(tenantSummarySchema);

export const tenantMeSchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().min(1),
    is_active: z.boolean(),
    prefix_order_names: z.boolean().optional(),
    use_tenant_categories: z.boolean().optional(),
    include_unrelated_contractors_in_matching: z.boolean().optional(),
    allow_zero_rates: z.boolean().optional(),
    show_rates: z.boolean().optional(),
    rate_placeholder_text: z.string().nullable().optional(),
});

export const companyCategoryPriceSchema = z.looseObject({
    id: z.string().min(1),
    category: z.string().min(1),
    name: z.string().min(1),
    hourly_rate: z.union([z.string(), z.number()]).nullable().optional(),
    is_active: z.boolean(),
});

export const companyCategoryPricesResponseSchema = z.looseObject({
    items: z.array(companyCategoryPriceSchema),
});

export const dsbStoreAddressSchema = z.looseObject({
    city: z.string().min(1),
    street: z.string().optional(),
    house_number: z.string().optional(),
});

export const dsbStoreLocationSchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().min(1),
    address: dsbStoreAddressSchema.nullable().optional(),
});

export const dsbContractorCrmDetailSchema = z.looseObject({
    id: z.string().min(1),
    phone: z.string().min(9),
    first_name: z.string().nullable().optional(),
    last_name: z.string().nullable().optional(),
    status: z.string().min(1),
    categories: z.array(
        z.looseObject({
            id: z.string().min(1),
            name: z.string().min(1),
        })
    ),
    location: dsbStoreLocationSchema.nullable().optional(),
});

export const dsbCheckPhoneResponseSchema = z.looseObject({
    exists: z.boolean(),
    contractor_id: z.string().min(1).nullable().optional(),
    full_name: z.string().nullable().optional(),
});

export type TenantSummary = z.infer<typeof tenantSummarySchema>;
export type TenantMe = z.infer<typeof tenantMeSchema>;
export type CompanyCategoryPrice = z.infer<typeof companyCategoryPriceSchema>;
export type DsbStoreLocation = z.infer<typeof dsbStoreLocationSchema>;
export type DsbContractorCrmDetail = z.infer<typeof dsbContractorCrmDetailSchema>;
