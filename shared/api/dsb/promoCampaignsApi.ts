import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    promoCampaignDetailSchema,
    promoCampaignListSchema,
    promoCampaignReportSchema,
    type PromoCampaignDetail,
    type PromoCampaignList,
    type PromoCampaignReport,
} from '@shared/api/dsb/schemas/promoCampaigns.schema.js';
import { HttpClient, maskSensitive, type HttpLogHook, type HttpResponse } from '@shared/api/httpClient.js';

const PREFIX = '/v1/tenants/promo-campaigns';

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

export interface CreatePromoCampaignPayload {
    name: string;
    description?: string;
    date_from: string;
    date_to: string;
    reward_type: 'cashback_bonus';
    reward_value: string | number;
    badge_text: string;
    client_ids: string[];
}

export type UpdatePromoCampaignPayload = Partial<CreatePromoCampaignPayload>;

export class PromoCampaignsApi {
    private readonly baseUrl: string;
    private readonly client: HttpClient;

    constructor(baseUrl: string, onLog?: HttpLogHook) {
        this.baseUrl = baseUrl.replace(/\/$/, '');
        this.client = new HttpClient(this.baseUrl, { onLog });
    }

    async listCampaignsRaw(
        token?: string,
        query?: Record<string, string | number | undefined>
    ): Promise<HttpResponse<unknown>> {
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        return this.client.get<unknown>(`${PREFIX}/`, { headers, query });
    }

    async listCampaigns(
        token: string,
        query?: Record<string, string | number | undefined>
    ): Promise<PromoCampaignList> {
        const res = await this.listCampaignsRaw(token, query);
        if (!res.ok) {
            throw new Error(`GET ${PREFIX}/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(promoCampaignListSchema, res.data, `GET ${PREFIX}/`);
    }

    async createCampaignRaw(token: string, payload: Record<string, unknown>): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>(`${PREFIX}/`, payload, {
            headers: { Authorization: `Bearer ${token}` },
        });
    }

    async createCampaign(token: string, payload: CreatePromoCampaignPayload): Promise<PromoCampaignDetail> {
        const res = await this.createCampaignRaw(token, payload as unknown as Record<string, unknown>);
        if (!res.ok) {
            throw new Error(`POST ${PREFIX}/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(promoCampaignDetailSchema, res.data, `POST ${PREFIX}/`);
    }

    async getCampaign(token: string, id: string): Promise<PromoCampaignDetail> {
        const res = await this.client.get<unknown>(`${PREFIX}/${id}/`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
            throw new Error(`GET ${PREFIX}/${id}/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(promoCampaignDetailSchema, res.data, `GET ${PREFIX}/${id}/`);
    }

    async updateCampaignRaw(
        token: string,
        id: string,
        payload: Record<string, unknown>
    ): Promise<HttpResponse<unknown>> {
        return this.client.patch<unknown>(`${PREFIX}/${id}/`, payload, {
            headers: { Authorization: `Bearer ${token}` },
        });
    }

    async updateCampaign(token: string, id: string, payload: UpdatePromoCampaignPayload): Promise<PromoCampaignDetail> {
        const res = await this.updateCampaignRaw(token, id, payload as unknown as Record<string, unknown>);
        if (!res.ok) {
            throw new Error(`PATCH ${PREFIX}/${id}/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(promoCampaignDetailSchema, res.data, `PATCH ${PREFIX}/${id}/`);
    }

    async activateCampaignRaw(token: string, id: string): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>(
            `${PREFIX}/${id}/activate/`,
            {},
            {
                headers: { Authorization: `Bearer ${token}` },
            }
        );
    }

    async activateCampaign(token: string, id: string): Promise<PromoCampaignDetail> {
        const res = await this.activateCampaignRaw(token, id);
        if (!res.ok) {
            throw new Error(`POST ${PREFIX}/${id}/activate/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(promoCampaignDetailSchema, res.data, `POST ${PREFIX}/${id}/activate/`);
    }

    async deactivateCampaignRaw(token: string, id: string): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>(
            `${PREFIX}/${id}/deactivate/`,
            {},
            {
                headers: { Authorization: `Bearer ${token}` },
            }
        );
    }

    async deactivateCampaign(token: string, id: string): Promise<PromoCampaignDetail> {
        const res = await this.deactivateCampaignRaw(token, id);
        if (!res.ok) {
            throw new Error(`POST ${PREFIX}/${id}/deactivate/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(promoCampaignDetailSchema, res.data, `POST ${PREFIX}/${id}/deactivate/`);
    }

    async getCampaignRaw(token: string, id: string): Promise<HttpResponse<unknown>> {
        return this.client.get<unknown>(`${PREFIX}/${id}/`, {
            headers: { Authorization: `Bearer ${token}` },
        });
    }

    async deleteCampaignRaw(token: string, id: string): Promise<HttpResponse<unknown>> {
        return this.client.delete<unknown>(`${PREFIX}/${id}/`, {
            headers: { Authorization: `Bearer ${token}` },
        });
    }

    async getReportRaw(token: string, id: string): Promise<HttpResponse<unknown>> {
        return this.client.get<unknown>(`${PREFIX}/${id}/report/`, {
            headers: { Authorization: `Bearer ${token}` },
        });
    }

    async getReport(token: string, id: string): Promise<PromoCampaignReport> {
        const res = await this.getReportRaw(token, id);
        if (!res.ok) {
            throw new Error(`GET ${PREFIX}/${id}/report/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(promoCampaignReportSchema, res.data, `GET ${PREFIX}/${id}/report/`);
    }

    async exportReportRaw(token: string, id: string): Promise<Response> {
        return fetch(`${this.baseUrl}${PREFIX}/${id}/report/export/`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(30_000),
        });
    }
}
