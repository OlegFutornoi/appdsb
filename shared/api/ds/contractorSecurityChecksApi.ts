import { getEnv } from '@config/env.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    contractorSecurityCheckItemSchema,
    contractorSecurityCheckListSchema,
    type ContractorSecurityCheckItem,
    type ContractorSecurityCheckList,
    type ContractorSecurityCheckStatus,
} from '@shared/api/ds/schemas/contractorSecurityChecks.schema.js';
import { HttpClient, maskSensitive, type HttpLogHook, type HttpResponse } from '@shared/api/httpClient.js';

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
    private readonly client: HttpClient;
    private readonly hrAuth: AuthManager;
    private readonly crmAuth: AuthManager;

    constructor(baseUrl?: string, onLog?: HttpLogHook, authOverrides?: ApiAuthOverrides) {
        const env = getEnv();
        const apiUrl = baseUrl || env.ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
        }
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
}
