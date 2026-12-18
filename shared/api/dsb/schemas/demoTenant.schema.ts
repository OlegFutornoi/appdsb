import { z } from 'zod';

export const demoTenantRegistrationResponseSchema = z
    .looseObject({
        id: z.string().min(1).optional(),
        name: z.string().min(1).optional(),
        access: z.string().min(1).optional(),
        refresh: z.string().min(1).optional(),
        token: z.string().min(1).optional(),
        tenant: z
            .looseObject({
                id: z.string().min(1),
                name: z.string().min(1),
            })
            .optional(),
    })
    .refine(
        (d) => Boolean(d.id || d.access || d.token || d.tenant?.id),
        'Tenant registration response must include id, token, or tenant'
    );

export const demoStaffCreatedSchema = z
    .looseObject({
        id: z.string().min(1).optional(),
        email: z.string().email().optional(),
        phone: z.string().optional(),
        role: z.string().optional(),
        name: z.string().optional(),
    })
    .refine((d) => Boolean(d.id || d.email), 'Created staff response must include id or email');

export const demoCompanySummarySchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().min(1),
    shop_number: z.string().nullable().optional(),
    is_active: z.boolean().optional(),
    contacts: z
        .array(
            z.looseObject({
                id: z.string().min(1),
                name: z.string().optional(),
                email: z.string().nullable().optional(),
                phone: z.string().nullable().optional(),
            })
        )
        .optional(),
});

export const demoCompaniesPageSchema = z.looseObject({
    count: z.number().int().nonnegative().optional(),
    results: z.array(demoCompanySummarySchema),
});

export const demoContactCreatedSchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().min(1),
    email: z.string().nullable().optional(),
    phone: z.string().nullable().optional(),
});

export const demoSupervisorCreatedSchema = z.looseObject({
    id: z.string().min(1).optional(),
    name: z.string().min(1),
    email: z.string().nullable().optional(),
    phone: z.string().nullable().optional(),
});

export const demoContractorCreatedSchema = z.looseObject({
    id: z.string().min(1),
    phone: z.string().min(9),
    first_name: z.string().nullable().optional(),
    last_name: z.string().nullable().optional(),
});

export const demoCategoryLeafSchema = z.object({
    id: z.string().min(1),
    name: z.string().min(1),
});

export type DemoTenantRegistrationResponse = z.infer<typeof demoTenantRegistrationResponseSchema>;
export type DemoStaffCreated = z.infer<typeof demoStaffCreatedSchema>;
export type DemoCompanySummary = z.infer<typeof demoCompanySummarySchema>;
export type DemoContactCreated = z.infer<typeof demoContactCreatedSchema>;
export type DemoSupervisorCreated = z.infer<typeof demoSupervisorCreatedSchema>;
export type DemoContractorCreated = z.infer<typeof demoContractorCreatedSchema>;
