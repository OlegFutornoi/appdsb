import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { HttpClient, maskSensitive, type HttpLogHook, type HttpResponse } from '@shared/api/httpClient.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    promoCampaignDetailSchema,
    promoCampaignListResponseSchema,
    promoCampaignReportPageSchema,
    type PromoCampaignDetail,
    type PromoCampaignListResponse,
    type PromoCampaignReportPage,
    type PromoRewardType,
} from '@shared/api/dsb/schemas/promoCampaigns.schema.js';

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

export interface CreatePromoCampaignPayload {
    name: string;
    description?: string;
    date_from: string;
    date_to: string;
    reward_type?: PromoRewardType;
    reward_value: string;
    badge_text: string;
    client_ids: string[];
}

export interface PatchPromoCampaignPayload {
    name?: string;
    description?: string;
    date_from?: string;
    date_to?: string;
    reward_type?: PromoRewardType;
    reward_value?: string;
    badge_text?: string;
    client_ids?: string[];
}

export interface PromoCampaignXlsxDownload {
    status: number;
    contentType: string;
    contentDisposition: string;
    buffer: Buffer;
}

export class PromoCampaignsApi {
    private readonly baseUrl: string;
    private readonly client: HttpClient;
    private readonly adminAuth: AuthManager;

    constructor(
        options?: {
            baseUrl?: string;
            adminEmail?: string;
            adminPassword?: string;
        },
        onLog?: HttpLogHook
    ) {
        const env = getEnv();
        const baseUrl = (options?.baseUrl || env.DSB_ADMIN_API_URL || '').replace(/\/+$/, '');
        if (!baseUrl) {
            throw new Error(`Missing DSB_ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
        }
        const adminEmail = options?.adminEmail || env.DSB_FORA_ADMIN_EMAIL || '';
        const adminPassword = options?.adminPassword || env.DSB_FORA_ADMIN_PASSWORD || '';
        if (!adminEmail || !adminPassword) {
            throw new Error(`Missing DSB_FORA_ADMIN_EMAIL or DSB_FORA_ADMIN_PASSWORD for TEST_ENV=${env.TEST_ENV}`);
        }

        const authApi = new ToworkAuthApi(baseUrl, onLog);
        this.baseUrl = baseUrl;
        this.client = new HttpClient(baseUrl, { onLog });
        this.adminAuth = authApi.createRoleAuthManager('agent', {
            email: adminEmail,
            password: adminPassword,
        });
    }

    async getAuthHeader(tokenOverride?: string): Promise<Record<string, string>> {
        if (tokenOverride) {
            return { Authorization: `Bearer ${tokenOverride}` };
        }
        return this.adminAuth.getAuthHeader();
    }

    async listRaw(
        query?: Record<string, string | number | boolean | undefined>,
        options?: { headers?: Record<string, string>; tokenOverride?: string }
    ): Promise<HttpResponse<unknown>> {
        const headers = options?.headers ?? (await this.getAuthHeader(options?.tokenOverride));
        return this.client.get<unknown>('/v1/tenants/promo-campaigns/', { headers, query });
    }

    async list(
        query?: { limit?: number; offset?: number; status?: string; search?: string },
        tokenOverride?: string
    ): Promise<PromoCampaignListResponse> {
        const res = await this.listRaw(query, { tokenOverride });
        if (!res.ok) {
            throw new Error(`GET /v1/tenants/promo-campaigns/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(promoCampaignListResponseSchema, res.data, 'GET /v1/tenants/promo-campaigns/');
    }

    async createRaw(
        body: unknown,
        options?: { headers?: Record<string, string>; tokenOverride?: string }
    ): Promise<HttpResponse<unknown>> {
        const headers = options?.headers ?? (await this.getAuthHeader(options?.tokenOverride));
        return this.client.post<unknown>('/v1/tenants/promo-campaigns/', body, { headers });
    }

    async create(payload: CreatePromoCampaignPayload, tokenOverride?: string): Promise<PromoCampaignDetail> {
        const res = await this.createRaw(payload, { tokenOverride });
        if (!res.ok) {
            throw new Error(`POST /v1/tenants/promo-campaigns/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(promoCampaignDetailSchema, res.data, 'POST /v1/tenants/promo-campaigns/');
    }

    async getDetailRaw(
        campaignId: string,
        options?: { headers?: Record<string, string>; tokenOverride?: string }
    ): Promise<HttpResponse<unknown>> {
        const headers = options?.headers ?? (await this.getAuthHeader(options?.tokenOverride));
        return this.client.get<unknown>(`/v1/tenants/promo-campaigns/${campaignId}/`, { headers });
    }

    async getDetail(campaignId: string, tokenOverride?: string): Promise<PromoCampaignDetail> {
        const res = await this.getDetailRaw(campaignId, { tokenOverride });
        if (!res.ok) {
            throw new Error(
                `GET /v1/tenants/promo-campaigns/${campaignId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(promoCampaignDetailSchema, res.data, `GET /v1/tenants/promo-campaigns/${campaignId}/`);
    }

    async patchRaw(
        campaignId: string,
        body: unknown,
        options?: { headers?: Record<string, string>; tokenOverride?: string }
    ): Promise<HttpResponse<unknown>> {
        const headers = options?.headers ?? (await this.getAuthHeader(options?.tokenOverride));
        return this.client.patch<unknown>(`/v1/tenants/promo-campaigns/${campaignId}/`, body, { headers });
    }

    async patch(
        campaignId: string,
        payload: PatchPromoCampaignPayload,
        tokenOverride?: string
    ): Promise<PromoCampaignDetail> {
        const res = await this.patchRaw(campaignId, payload, { tokenOverride });
        if (!res.ok) {
            throw new Error(
                `PATCH /v1/tenants/promo-campaigns/${campaignId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(promoCampaignDetailSchema, res.data, `PATCH /v1/tenants/promo-campaigns/${campaignId}/`);
    }

    async deleteRaw(
        campaignId: string,
        options?: { headers?: Record<string, string>; tokenOverride?: string }
    ): Promise<HttpResponse<unknown>> {
        const headers = options?.headers ?? (await this.getAuthHeader(options?.tokenOverride));
        return this.client.delete<unknown>(`/v1/tenants/promo-campaigns/${campaignId}/`, { headers });
    }

    async delete(campaignId: string, tokenOverride?: string): Promise<void> {
        const res = await this.deleteRaw(campaignId, { tokenOverride });
        if (res.status !== 204) {
            throw new Error(
                `DELETE /v1/tenants/promo-campaigns/${campaignId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
    }

    async activateRaw(
        campaignId: string,
        options?: { headers?: Record<string, string>; tokenOverride?: string }
    ): Promise<HttpResponse<unknown>> {
        const headers = options?.headers ?? (await this.getAuthHeader(options?.tokenOverride));
        return this.client.post<unknown>(`/v1/tenants/promo-campaigns/${campaignId}/activate/`, {}, { headers });
    }

    async activate(campaignId: string, tokenOverride?: string): Promise<PromoCampaignDetail> {
        const res = await this.activateRaw(campaignId, { tokenOverride });
        if (!res.ok) {
            throw new Error(
                `POST /v1/tenants/promo-campaigns/${campaignId}/activate/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            promoCampaignDetailSchema,
            res.data,
            `POST /v1/tenants/promo-campaigns/${campaignId}/activate/`
        );
    }

    async deactivateRaw(
        campaignId: string,
        options?: { headers?: Record<string, string>; tokenOverride?: string }
    ): Promise<HttpResponse<unknown>> {
        const headers = options?.headers ?? (await this.getAuthHeader(options?.tokenOverride));
        return this.client.post<unknown>(`/v1/tenants/promo-campaigns/${campaignId}/deactivate/`, {}, { headers });
    }

    async deactivate(campaignId: string, tokenOverride?: string): Promise<PromoCampaignDetail> {
        const res = await this.deactivateRaw(campaignId, { tokenOverride });
        if (!res.ok) {
            throw new Error(
                `POST /v1/tenants/promo-campaigns/${campaignId}/deactivate/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            promoCampaignDetailSchema,
            res.data,
            `POST /v1/tenants/promo-campaigns/${campaignId}/deactivate/`
        );
    }

    async getReportRaw(
        campaignId: string,
        query?: Record<string, string | number | boolean | undefined>,
        options?: { headers?: Record<string, string>; tokenOverride?: string }
    ): Promise<HttpResponse<unknown>> {
        const headers = options?.headers ?? (await this.getAuthHeader(options?.tokenOverride));
        return this.client.get<unknown>(`/v1/tenants/promo-campaigns/${campaignId}/report/`, { headers, query });
    }

    async getReport(
        campaignId: string,
        query?: { limit?: number; offset?: number },
        tokenOverride?: string
    ): Promise<PromoCampaignReportPage> {
        const res = await this.getReportRaw(campaignId, query, { tokenOverride });
        if (!res.ok) {
            throw new Error(
                `GET /v1/tenants/promo-campaigns/${campaignId}/report/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            promoCampaignReportPageSchema,
            res.data,
            `GET /v1/tenants/promo-campaigns/${campaignId}/report/`
        );
    }

    async downloadReportXlsx(
        campaignId: string,
        options?: { headers?: Record<string, string>; tokenOverride?: string }
    ): Promise<PromoCampaignXlsxDownload> {
        const headers = options?.headers ?? (await this.getAuthHeader(options?.tokenOverride));
        const url = `${this.baseUrl}/v1/tenants/promo-campaigns/${campaignId}/report/export/`;
        const response = await fetch(url, {
            method: 'GET',
            headers: {
                Accept: '*/*',
                ...headers,
            },
            signal: AbortSignal.timeout(30_000),
        });
        const arrayBuffer = await response.arrayBuffer();
        return {
            status: response.status,
            contentType: response.headers.get('content-type') || '',
            contentDisposition: response.headers.get('content-disposition') || '',
            buffer: Buffer.from(arrayBuffer),
        };
    }
}
