import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/admin/authApi.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { HttpClient, maskSensitive, type HttpLogHook, type HttpResponse } from '@shared/api/httpClient.js';
import { assertSchema, paginatedOrdersSchema } from '@shared/api/schemas/core.schema.js';
import {
    billingDashboardSchema,
    billingSnapshotDetailSchema,
    billingSnapshotListResponseSchema,
    type BillingDashboard,
    type BillingSnapshotDetail,
    type BillingSnapshotListResponse,
    type BillingSnapshotSummary,
} from '@shared/api/schemas/billing.schema.js';

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

export interface BillingPdfDownload {
    status: number;
    contentType: string;
    contentDisposition: string;
    buffer: Buffer;
}

export class BillingApi {
    private readonly baseUrl: string;
    private readonly client: HttpClient;
    private readonly tenantAdminAuth: AuthManager;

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
        this.tenantAdminAuth = authApi.createRoleAuthManager('agent', {
            email: adminEmail,
            password: adminPassword,
        });
    }

    async getAuthHeader(): Promise<Record<string, string>> {
        return this.tenantAdminAuth.getAuthHeader();
    }

    async getDashboard(token?: string): Promise<BillingDashboard> {
        const headers = token ? { Authorization: `Bearer ${token}` } : await this.getAuthHeader();
        const res = await this.client.get<unknown>('/v1/tenants/billing/', { headers });
        if (!res.ok) {
            throw new Error(`GET /v1/tenants/billing/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(billingDashboardSchema, res.data, 'GET /v1/tenants/billing/');
    }

    async listSnapshots(
        query?: { limit?: number; offset?: number },
        token?: string
    ): Promise<BillingSnapshotListResponse> {
        const headers = token ? { Authorization: `Bearer ${token}` } : await this.getAuthHeader();
        const res = await this.client.get<unknown>('/v1/tenants/billing/snapshots/', { headers, query });
        if (!res.ok) {
            throw new Error(`GET /v1/tenants/billing/snapshots/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(billingSnapshotListResponseSchema, res.data, 'GET /v1/tenants/billing/snapshots/');
    }

    async getFirstSnapshotId(token?: string): Promise<string> {
        const headers = token ? { Authorization: `Bearer ${token}` } : await this.getAuthHeader();
        const res = await this.client.get<unknown>('/v1/tenants/billing/snapshots/', {
            headers,
            query: { limit: 1, offset: 0 },
        });
        if (!res.ok) {
            throw new Error(`GET /v1/tenants/billing/snapshots/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        const parsed = assertSchema(paginatedOrdersSchema, res.data, 'GET /v1/tenants/billing/snapshots/ (id lookup)');
        if (parsed.results.length === 0) {
            throw new Error('Expected at least 1 billing snapshot for RBAC/auth probing.');
        }
        return String(parsed.results[0].id);
    }

    async getLatestBillableSnapshot(token?: string): Promise<BillingSnapshotSummary> {
        const list = await this.listSnapshots({ limit: 120, offset: 0 }, token);
        const match = list.results.find((s) => s.amount_uah !== null && s.vat_uah !== null && s.total_uah !== null);
        if (!match) {
            throw new Error(
                `No billable snapshot with amount_uah/vat_uah/total_uah found in GET /v1/tenants/billing/snapshots/ (count=${list.count}).`
            );
        }
        return match;
    }

    async getSnapshotDetail(snapshotId: string, token?: string): Promise<BillingSnapshotDetail> {
        const headers = token ? { Authorization: `Bearer ${token}` } : await this.getAuthHeader();
        const res = await this.client.get<unknown>(`/v1/tenants/billing/snapshots/${snapshotId}/`, { headers });
        if (!res.ok) {
            throw new Error(
                `GET /v1/tenants/billing/snapshots/${snapshotId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(billingSnapshotDetailSchema, res.data, `GET /v1/tenants/billing/snapshots/${snapshotId}/`);
    }

    async downloadSnapshotPdf(
        snapshotId: string,
        kind: 'invoice' | 'report',
        token?: string
    ): Promise<BillingPdfDownload> {
        const headers = token ? { Authorization: `Bearer ${token}` } : await this.getAuthHeader();
        const url = `${this.baseUrl}/v1/tenants/billing/snapshots/${snapshotId}/${kind}/`;
        const response = await fetch(url, {
            method: 'GET',
            headers,
            signal: AbortSignal.timeout(30_000),
        });
        const buffer = Buffer.from(await response.arrayBuffer());
        return {
            status: response.status,
            contentType: response.headers.get('content-type') || '',
            contentDisposition: response.headers.get('content-disposition') || '',
            buffer,
        };
    }

    async probeEndpoint(
        endpoint: string,
        options?: { token?: string; query?: Record<string, string | number | boolean | undefined> }
    ): Promise<HttpResponse<unknown>> {
        const headers = options?.token ? { Authorization: `Bearer ${options.token}` } : undefined;
        return this.client.get<unknown>(endpoint, { headers, query: options?.query });
    }
}
