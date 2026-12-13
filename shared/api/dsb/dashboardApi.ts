import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { HttpClient, maskSensitive, type HttpLogHook, type HttpResponse } from '@shared/api/httpClient.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    dashboardLocationsResponseSchema,
    dashboardOutcomesPageSchema,
    dashboardOverviewSchema,
    dashboardPendingPageSchema,
    dashboardPeopleCategoriesPageSchema,
    dashboardPeopleLocationsPageSchema,
    dashboardPeopleResponseSchema,
    type DashboardLocationsResponse,
    type DashboardOutcomesPage,
    type DashboardOverview,
    type DashboardPendingPage,
    type DashboardPeopleCategoriesPage,
    type DashboardPeopleLocationsPage,
    type DashboardPeopleResponse,
} from '@shared/api/dsb/schemas/dashboard.schema.js';
import { extractFilenameFromDisposition } from '@shared/helpers/xlsxReader.js';

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

export interface DashboardFilterBody {
    date_from?: string;
    date_to?: string;
    client?: string[];
    limit?: number;
    offset?: number;
    search?: string;
    ordering?: string;
}

export interface DashboardXlsxDownload {
    status: number;
    contentType: string;
    contentDisposition: string;
    filename: string;
    buffer: Buffer;
}

export type DashboardExportPath =
    'people/locations/export/' | 'people/categories/export/' | 'people/staff/export/' | 'outcomes/export/';

const DASHBOARD_PREFIX = '/v1/tenants/dashboard';

export function getDynamicDashboardPeriod(daysBack = 365): { date_from: string; date_to: string } {
    const to = new Date();
    const from = new Date(to.getTime() - daysBack * 24 * 60 * 60 * 1000);
    const fmt = (d: Date): string => d.toISOString().slice(0, 10);
    return { date_from: fmt(from), date_to: fmt(to) };
}

export class DashboardApi {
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
            throw new Error(`Missing DSB_FORA_ADMIN_EMAIL/PASSWORD for TEST_ENV=${env.TEST_ENV}`);
        }

        this.baseUrl = baseUrl;
        const authApi = new ToworkAuthApi(baseUrl, onLog);
        this.client = new HttpClient(baseUrl, { onLog });
        this.tenantAdminAuth = authApi.createRoleAuthManager('agent', {
            email: adminEmail,
            password: adminPassword,
        });
    }

    async getOverview(filters: DashboardFilterBody = {}, tokenOverride?: string): Promise<DashboardOverview> {
        const headers = tokenOverride
            ? { Authorization: `Bearer ${tokenOverride}` }
            : await this.tenantAdminAuth.getAuthHeader();
        const res = await this.client.post<unknown>(`${DASHBOARD_PREFIX}/`, filters, { headers });
        if (!res.ok) {
            throw new Error(`POST ${DASHBOARD_PREFIX}/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(dashboardOverviewSchema, res.data, `POST ${DASHBOARD_PREFIX}/`);
    }

    async getOverviewViaGet(filters: DashboardFilterBody = {}, tokenOverride?: string): Promise<DashboardOverview> {
        const headers = tokenOverride
            ? { Authorization: `Bearer ${tokenOverride}` }
            : await this.tenantAdminAuth.getAuthHeader();
        const params = new URLSearchParams();
        if (filters.date_from) params.set('date_from', filters.date_from);
        if (filters.date_to) params.set('date_to', filters.date_to);
        for (const c of filters.client ?? []) {
            params.append('client', c);
        }
        const qs = params.toString();
        const endpoint = qs ? `${DASHBOARD_PREFIX}/?${qs}` : `${DASHBOARD_PREFIX}/`;
        const res = await this.client.get<unknown>(endpoint, { headers });
        if (!res.ok) {
            throw new Error(`GET ${DASHBOARD_PREFIX}/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(dashboardOverviewSchema, res.data, `GET ${DASHBOARD_PREFIX}/`);
    }

    async getLocations(filters: DashboardFilterBody = {}): Promise<DashboardLocationsResponse> {
        const headers = await this.tenantAdminAuth.getAuthHeader();
        const res = await this.client.post<unknown>(`${DASHBOARD_PREFIX}/locations/`, filters, { headers });
        if (!res.ok) {
            throw new Error(`POST ${DASHBOARD_PREFIX}/locations/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(dashboardLocationsResponseSchema, res.data, `POST ${DASHBOARD_PREFIX}/locations/`);
    }

    async getPeople(filters: DashboardFilterBody = {}): Promise<DashboardPeopleResponse> {
        const headers = await this.tenantAdminAuth.getAuthHeader();
        const res = await this.client.post<unknown>(`${DASHBOARD_PREFIX}/people/`, filters, { headers });
        if (!res.ok) {
            throw new Error(`POST ${DASHBOARD_PREFIX}/people/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(dashboardPeopleResponseSchema, res.data, `POST ${DASHBOARD_PREFIX}/people/`);
    }

    async getPeopleLocations(filters: DashboardFilterBody = {}): Promise<DashboardPeopleLocationsPage> {
        const headers = await this.tenantAdminAuth.getAuthHeader();
        const res = await this.client.post<unknown>(`${DASHBOARD_PREFIX}/people/locations/`, filters, { headers });
        if (!res.ok) {
            throw new Error(
                `POST ${DASHBOARD_PREFIX}/people/locations/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(dashboardPeopleLocationsPageSchema, res.data, `POST ${DASHBOARD_PREFIX}/people/locations/`);
    }

    async getPeopleCategories(filters: DashboardFilterBody = {}): Promise<DashboardPeopleCategoriesPage> {
        const headers = await this.tenantAdminAuth.getAuthHeader();
        const res = await this.client.post<unknown>(`${DASHBOARD_PREFIX}/people/categories/`, filters, { headers });
        if (!res.ok) {
            throw new Error(
                `POST ${DASHBOARD_PREFIX}/people/categories/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            dashboardPeopleCategoriesPageSchema,
            res.data,
            `POST ${DASHBOARD_PREFIX}/people/categories/`
        );
    }

    async getOutcomes(filters: DashboardFilterBody = {}): Promise<DashboardOutcomesPage> {
        const headers = await this.tenantAdminAuth.getAuthHeader();
        const res = await this.client.post<unknown>(`${DASHBOARD_PREFIX}/outcomes/`, filters, { headers });
        if (!res.ok) {
            throw new Error(`POST ${DASHBOARD_PREFIX}/outcomes/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(dashboardOutcomesPageSchema, res.data, `POST ${DASHBOARD_PREFIX}/outcomes/`);
    }

    async getPending(filters: DashboardFilterBody = {}, tokenOverride?: string): Promise<DashboardPendingPage> {
        const headers = tokenOverride
            ? { Authorization: `Bearer ${tokenOverride}` }
            : await this.tenantAdminAuth.getAuthHeader();
        const res = await this.client.post<unknown>(`${DASHBOARD_PREFIX}/pending/`, filters, { headers });
        if (!res.ok) {
            throw new Error(`POST ${DASHBOARD_PREFIX}/pending/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(dashboardPendingPageSchema, res.data, `POST ${DASHBOARD_PREFIX}/pending/`);
    }

    async getPendingViaGet(filters: DashboardFilterBody = {}, tokenOverride?: string): Promise<DashboardPendingPage> {
        const headers = tokenOverride
            ? { Authorization: `Bearer ${tokenOverride}` }
            : await this.tenantAdminAuth.getAuthHeader();
        const params = new URLSearchParams();
        if (filters.date_from) params.set('date_from', filters.date_from);
        if (filters.date_to) params.set('date_to', filters.date_to);
        if (filters.limit !== undefined) params.set('limit', String(filters.limit));
        if (filters.offset !== undefined) params.set('offset', String(filters.offset));
        if (filters.search) params.set('search', filters.search);
        if (filters.ordering) params.set('ordering', filters.ordering);
        for (const c of filters.client ?? []) {
            params.append('client', c);
        }
        const qs = params.toString();
        const endpoint = qs ? `${DASHBOARD_PREFIX}/pending/?${qs}` : `${DASHBOARD_PREFIX}/pending/`;
        const res = await this.client.get<unknown>(endpoint, { headers });
        if (!res.ok) {
            throw new Error(`GET ${DASHBOARD_PREFIX}/pending/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(dashboardPendingPageSchema, res.data, `GET ${DASHBOARD_PREFIX}/pending/`);
    }

    async downloadExport(
        exportPath: DashboardExportPath,
        filters: DashboardFilterBody = {},
        tokenOverride?: string,
        method: 'POST' | 'GET' = 'POST'
    ): Promise<DashboardXlsxDownload> {
        const authHeader = tokenOverride
            ? { Authorization: `Bearer ${tokenOverride}` }
            : await this.tenantAdminAuth.getAuthHeader();

        let url = `${this.baseUrl}${DASHBOARD_PREFIX}/${exportPath}`;
        const init: RequestInit = {
            method,
            headers: method === 'POST' ? { ...authHeader, 'Content-Type': 'application/json' } : { ...authHeader },
            signal: AbortSignal.timeout(30_000),
        };

        if (method === 'POST') {
            init.body = JSON.stringify(filters);
        } else {
            const params = new URLSearchParams();
            if (filters.date_from) params.set('date_from', filters.date_from);
            if (filters.date_to) params.set('date_to', filters.date_to);
            if (filters.search) params.set('search', filters.search);
            if (filters.ordering) params.set('ordering', filters.ordering);
            if (filters.limit !== undefined) params.set('limit', String(filters.limit));
            if (filters.offset !== undefined) params.set('offset', String(filters.offset));
            for (const c of filters.client ?? []) {
                params.append('client', c);
            }
            const qs = params.toString();
            if (qs) url = `${url}?${qs}`;
        }

        const response = await fetch(url, {
            ...init,
            signal: AbortSignal.timeout(30_000),
        });
        const arrayBuffer = await response.arrayBuffer();
        const contentDisposition = response.headers.get('content-disposition') ?? '';
        return {
            status: response.status,
            contentType: response.headers.get('content-type') ?? '',
            contentDisposition,
            filename: extractFilenameFromDisposition(contentDisposition),
            buffer: Buffer.from(arrayBuffer),
        };
    }

    async rawPost(subPath: string, body: Record<string, unknown> = {}, token?: string): Promise<HttpResponse<unknown>> {
        const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
        return this.client.post<unknown>(`${DASHBOARD_PREFIX}/${subPath}`, body, { headers });
    }

    async rawGet(
        subPath: string,
        query?: Record<string, string | number | boolean>,
        token?: string
    ): Promise<HttpResponse<unknown>> {
        const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
        return this.client.get<unknown>(`${DASHBOARD_PREFIX}/${subPath}`, { headers, query });
    }
}
