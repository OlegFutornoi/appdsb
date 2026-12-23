import { z } from 'zod';

/**
 * Zod v4 response contracts for DS Contractor Security Checks (#23694).
 * Endpoints:
 *   GET   /v1/users/crm/contractors/{id}/security-checks/
 *   POST  /v1/users/crm/contractors/{id}/security-checks/
 *   PATCH /v1/users/crm/contractors/{id}/security-checks/{check_id}/
 */

export const contractorSecurityCheckStatusSchema = z.enum(['pending', 'passed', 'failed']);

export type ContractorSecurityCheckStatus = z.infer<typeof contractorSecurityCheckStatusSchema>;

export const contractorSecurityCheckCompanySchema = z.looseObject({
    id: z.string().uuid(),
    name: z.string().min(1),
    logo: z.string().nullable(),
});

export type ContractorSecurityCheckCompany = z.infer<typeof contractorSecurityCheckCompanySchema>;

export const contractorSecurityCheckItemSchema = z.looseObject({
    id: z.string().uuid(),
    company: contractorSecurityCheckCompanySchema,
    status: contractorSecurityCheckStatusSchema,
    check_date: z.string().nullable(),
    valid_until: z.string().nullable(),
    is_valid: z.boolean(),
    comment: z.string(),
});

export type ContractorSecurityCheckItem = z.infer<typeof contractorSecurityCheckItemSchema>;

export const contractorSecurityCheckListSchema = z.array(contractorSecurityCheckItemSchema);

export type ContractorSecurityCheckList = z.infer<typeof contractorSecurityCheckListSchema>;
