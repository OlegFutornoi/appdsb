import { z } from 'zod';
import { getEnv } from '@config/env.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import {
    contractorSecurityCheckItemSchema,
    contractorSecurityCheckListSchema,
    type ContractorSecurityCheckItem,
    type ContractorSecurityCheckList,
    type ContractorSecurityCheckStatus,
} from '@shared/api/ds/schemas/contractorSecurityChecks.schema.js';
import { HttpClient, maskSensitive, type HttpLogHook, type HttpResponse } from '@shared/api/httpClient.js';

const companySummarySchema = z.looseObject({
    id: z.string().uuid(),
    name: z.string().min(1),
});

const companySummaryListSchema = z.union([
    z.array(companySummarySchema),
    z.looseObject({ results: z.array(companySummarySchema) }),
]);

export interface CompanySummary {
    id: string;
    name: string;
}

export type SecurityChecksActor = 'agent' | 'hr' | 'contractor' | 'anon';

export interface SecurityChecksActorOptions {
    actor?: SecurityChecksActor;
    token?: string | null;
}

export interface CreateContractorSecurityCheckPayload {
    client: string;
    status: ContractorSecurityCheckStatus;
    check_date?: string | null;
    comment?: string | null;
}

export interface PatchContractorSecurityCheckPayload {
    status?: ContractorSecurityCheckStatus;
    check_date?: string | null;
    comment?: string | null;
}

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

/**
 * Typed CRM API client for Contractor Security Checks (#23694).
 * Supports agent, hr, contractor, and anonymous actors for RBAC/BOLA verification.
 */
export class ContractorSecurityChecksApi {
    private readonly apiUrl: string;
    private readonly onLog?: HttpLogHook;
    private readonly authOverrides?: ApiAuthOverrides;
    private readonly client: HttpClient;
    private readonly hrAuth: AuthManager;
    private readonly crmAuth: AuthManager;

    constructor(baseUrl?: string, onLog?: HttpLogHook, authOverrides?: ApiAuthOverrides) {
        const env = getEnv();
        const apiUrl = baseUrl || env.ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
        }
        this.apiUrl = apiUrl;
        this.onLog = onLog;
        this.authOverrides = authOverrides;
        const authApi = new ToworkAuthApi(apiUrl, onLog);
        this.client = new HttpClient(apiUrl, { onLog });
        this.hrAuth = authApi.createHrAuthManager(authOverrides?.hr);
        this.crmAuth = authApi.createRoleAuthManager('agent', authOverrides?.agent);
    }

    private async resolveAuthHeader(options: SecurityChecksActorOptions = {}): Promise<Record<string, string>> {
        const actor = options.actor ?? 'agent';
        if (actor === 'anon') {
            return {};
        }
        if (actor === 'agent') {
            return this.crmAuth.getAuthHeader();
        }
        if (actor === 'hr') {
            return this.hrAuth.getAuthHeader();
        }
        if (!options.token) {
            throw new Error('Contractor actor requires an explicit bearer token');
        }
        return { Authorization: `Bearer ${options.token}` };
    }

    async listRaw(contractorId: string, options: SecurityChecksActorOptions = {}): Promise<HttpResponse<unknown>> {
        const headers = await this.resolveAuthHeader(options);
        return this.client.get<unknown>(`/v1/users/crm/contractors/${contractorId}/security-checks/`, { headers });
    }

    async list(contractorId: string): Promise<ContractorSecurityCheckList> {
        const res = await this.listRaw(contractorId, { actor: 'agent' });
        if (!res.ok) {
            throw new Error(
                `GET /v1/users/crm/contractors/${contractorId}/security-checks/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            contractorSecurityCheckListSchema,
            res.data,
            `GET /v1/users/crm/contractors/${contractorId}/security-checks/`
        );
    }

    async createRaw(
        contractorId: string,
        payload: Record<string, unknown>,
        options: SecurityChecksActorOptions = {}
    ): Promise<HttpResponse<unknown>> {
        const headers = await this.resolveAuthHeader(options);
        return this.client.post<unknown>(`/v1/users/crm/contractors/${contractorId}/security-checks/`, payload, {
            headers,
        });
    }

    async create(
        contractorId: string,
        payload: CreateContractorSecurityCheckPayload
    ): Promise<ContractorSecurityCheckItem> {
        const res = await this.createRaw(contractorId, { ...payload }, { actor: 'agent' });
        if (!res.ok) {
            throw new Error(
                `POST /v1/users/crm/contractors/${contractorId}/security-checks/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            contractorSecurityCheckItemSchema,
            res.data,
            `POST /v1/users/crm/contractors/${contractorId}/security-checks/`
        );
    }

    async patchRaw(
        contractorId: string,
        checkId: string,
        payload: Record<string, unknown>,
        options: SecurityChecksActorOptions = {}
    ): Promise<HttpResponse<unknown>> {
        const headers = await this.resolveAuthHeader(options);
        return this.client.patch<unknown>(
            `/v1/users/crm/contractors/${contractorId}/security-checks/${checkId}/`,
            payload,
            { headers }
        );
    }

    async patch(
        contractorId: string,
        checkId: string,
        payload: PatchContractorSecurityCheckPayload
    ): Promise<ContractorSecurityCheckItem> {
        const res = await this.patchRaw(contractorId, checkId, { ...payload }, { actor: 'agent' });
        if (!res.ok) {
            throw new Error(
                `PATCH /v1/users/crm/contractors/${contractorId}/security-checks/${checkId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            contractorSecurityCheckItemSchema,
            res.data,
            `PATCH /v1/users/crm/contractors/${contractorId}/security-checks/${checkId}/`
        );
    }

    async deleteRaw(
        contractorId: string,
        checkId: string,
        options: SecurityChecksActorOptions = {}
    ): Promise<HttpResponse<unknown>> {
        const headers = await this.resolveAuthHeader(options);
        return this.client.delete<unknown>(`/v1/users/crm/contractors/${contractorId}/security-checks/${checkId}/`, {
            headers,
        });
    }

    /**
     * Read-only lookup returning the first existing company whose UUID differs from `excludeCompanyId`.
     * Used for multi-company isolation tests without hardcoding environment-specific UUIDs.
     */
    async findSecondCompany(excludeCompanyId: string): Promise<CompanySummary> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.get<unknown>('/v1/companies/company/', {
            headers,
            query: { limit: 20, offset: 0 },
        });
        if (!res.ok) {
            throw new Error(`GET /v1/companies/company/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        const parsed = assertSchema(companySummaryListSchema, res.data, 'GET /v1/companies/company/');
        const companies = Array.isArray(parsed) ? parsed : parsed.results;
        const second = companies.find((company) => company.id !== excludeCompanyId);
        if (!second) {
            throw new Error(`Could not find a second company distinct from ${excludeCompanyId}`);
        }
        return { id: second.id, name: second.name };
    }

    /**
     * Strictly read-only lookup of an existing contractor UUID by phone (for negative cross-contractor BOLA tests).
     * Never modifies or deletes the target contractor.
     */
    async findContractorIdByPhone(phone: string): Promise<string> {
        const targetDigits = phone.replace(/\D/g, '');
        if (targetDigits.length < 9) {
            throw new Error(`Invalid phone for read-only lookup (expected >= 9 digits, got ${targetDigits.length})`);
        }
        const contractorsApi = new ContractorsApi(this.apiUrl, this.onLog, this.authOverrides);
        const check = await contractorsApi.checkPhone(phone);
        if (check.exists && check.contractor_id) {
            return String(check.contractor_id);
        }
        const search = await contractorsApi.findByPhone(phone);
        const matched = search.results.find((c) => c.phone.replace(/\D/g, '') === targetDigits);
        if (!matched) {
            throw new Error(`Read-only lookup failed: contractor ***${targetDigits.slice(-4)} not found`);
        }
        return matched.id;
    }
}
