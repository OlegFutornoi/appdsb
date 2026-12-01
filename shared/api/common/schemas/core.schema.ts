import { z } from 'zod';

/**
 * Strict Zod v4 contract helper — throws a readable field-level diff on API contract drift.
 */
export function assertSchema<T extends z.ZodTypeAny>(schema: T, data: unknown, context: string): z.infer<T> {
    const parsed = schema.safeParse(data);
    if (!parsed.success) {
        const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.') || '<root>'}: ${i.message}`).join('\n');
        throw new Error(`API contract violation in ${context}:\n${issues}`);
    }
    return parsed.data;
}

export const crmLoginResponseSchema = z
    .looseObject({
        access: z.string().min(10).optional(),
        token: z.string().min(10).optional(),
        access_token: z.string().min(10).optional(),
        refresh: z.string().min(10).optional(),
    })
    .refine((d) => Boolean(d.access || d.token || d.access_token), {
        message: 'Expected at least one JWT token field (access / token / access_token)',
    });

export const otpVerifyResponseSchema = z
    .looseObject({
        access: z.string().min(10).optional(),
        token: z.string().min(10).optional(),
        access_token: z.string().min(10).optional(),
        refresh: z.string().min(10).optional(),
    })
    .refine((d) => Boolean(d.access || d.token || d.access_token), {
        message: 'Expected JWT token after OTP verify',
    });

export const hrOtpRequestResponseSchema = z.looseObject({
    company_id: z.string().min(1),
});

export const contractorCategoryRefSchema = z.looseObject({
    id: z.string().min(1),
    name: z.string().min(1),
});

export const contractorProfileSchema = z
    .looseObject({
        id: z.union([z.string().min(1), z.number().int().positive()]).optional(),
        phone: z.string().min(9).optional(),
        first_name: z.string().nullable().optional(),
        last_name: z.string().nullable().optional(),
        status: z.string().optional(),
        categories: z.array(contractorCategoryRefSchema).optional(),
        accepted_offers_count: z.union([z.number(), z.string()]).nullable().optional(),
        completed_shifts_count: z.union([z.number(), z.string()]).nullable().optional(),
        total_earned: z.union([z.number(), z.string()]).nullable().optional(),
    })
    .refine((d) => Boolean(d.id || d.phone), {
        message: 'Expected contractor profile to contain at least id or phone',
    });

export const paginatedOrdersSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    next: z.string().nullable().optional(),
    previous: z.string().nullable().optional(),
    results: z.array(
        z.looseObject({
            id: z.union([z.string().min(1), z.number().int().positive()]),
        })
    ),
});
