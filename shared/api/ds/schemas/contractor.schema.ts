import { z } from 'zod';

export const checkPhoneResponseSchema = z.looseObject({
    exists: z.boolean(),
    contractor_id: z.string().uuid().nullable().optional(),
    full_name: z.string().nullable().optional(),
});

export const contractorEntitySchema = z.looseObject({
    id: z.string().uuid(),
    phone: z.string().min(9),
    first_name: z.string().nullable().optional(),
    last_name: z.string().nullable().optional(),
    city_desired: z.string().nullable().optional(),
    categories: z.array(z.union([z.string().uuid(), z.looseObject({ id: z.string().uuid() })])).optional(),
    status: z.string().optional(),
});

export const selfRegisterContractorResponseSchema = z
    .looseObject({
        access: z.string().min(10).optional(),
        refresh: z.string().min(10).optional(),
        contractor: contractorEntitySchema.optional(),
    })
    .refine((d) => Boolean(d.access || d.contractor), {
        message: 'Expected access token and/or contractor object from POST /v1/users/contractor/',
    });

export const paginatedContractorsSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    results: z.array(contractorEntitySchema),
});

export interface CategoryNode {
    id: string;
    name: string;
    is_approved?: boolean;
    children?: CategoryNode[];
}

export const categoryNodeSchema: z.ZodType<CategoryNode> = z.lazy(() =>
    z.looseObject({
        id: z.string().uuid(),
        name: z.string().min(1),
        is_approved: z.boolean().optional(),
        children: z.array(categoryNodeSchema).optional(),
    })
);
