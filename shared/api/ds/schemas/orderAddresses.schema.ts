import { z } from 'zod';

/**
 * Schema for items returned by `GET /v1/orders/external/addresses/`.
 * Fields match DS OpenAPI definition; nullable optional fields allow sparse address entries.
 */
export const externalOrderAddressItemSchema = z
    .object({
        id: z.string().uuid(),
        name: z.string().nullish(),
        country: z.string().nullish(),
        region: z.string().nullish(),
        city: z.string().nullish(),
        subway: z.string().nullish(),
        coast: z.string().nullish(),
        postal_code: z.string().nullish(),
        street: z.string().nullish(),
        house_number: z.string().nullish(),
        entrance: z.string().nullish(),
        apartment: z.string().nullish(),
        landmarks: z.string().nullish(),
        how_to_get: z.string().nullish(),
        latitude: z.string().nullish(),
        longitude: z.string().nullish(),
    })
    .passthrough();

export const externalOrderAddressesPageSchema = z.object({
    count: z.number().int().nonnegative(),
    next: z.string().nullable().optional(),
    previous: z.string().nullable().optional(),
    results: z.array(externalOrderAddressItemSchema),
});

export type ExternalOrderAddressItem = z.infer<typeof externalOrderAddressItemSchema>;
export type ExternalOrderAddressesPage = z.infer<typeof externalOrderAddressesPageSchema>;
