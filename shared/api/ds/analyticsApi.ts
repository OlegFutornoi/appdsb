import { getEnv } from '@config/env.js';
import { HttpClient, maskSensitive, type HttpLogHook, type HttpResponse } from '@shared/api/httpClient.js';
import {
    analyticsSessionEventsResponseSchema,
    productEventsResponseSchema,
    type AnalyticsEvent,
    type AnalyticsSessionEventsResponse,
    type ProductEventItem,
    type ProductEventsResponse,
} from '@shared/api/ds/schemas/analytics.schema.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';

export interface AnalyticsSessionHeaders {
    installId: string;
    sessionId: string;
    appVersion?: string;
    osType?: 'ios' | 'android';
    appsFlyerId?: string;
    token?: string;
}

export interface ProductEventsHeaders {
    installId: string;
    appVersion?: string;
    osType?: 'ios' | 'android';
    appsFlyerId?: string;
    token?: string;
}

function toHttpHeaders(h: AnalyticsSessionHeaders): Record<string, string> {
    const headers: Record<string, string> = {
        'X-Install-ID': h.installId,
        'X-Session-ID': h.sessionId,
        'X-App-Version': h.appVersion ?? '1.7.8',
        'X-OS-Type': h.osType ?? 'ios',
    };
    if (h.appsFlyerId) {
        headers['X-AppsFlyer-ID'] = h.appsFlyerId;
    }
    if (h.token) {
        headers.Authorization = `Bearer ${h.token}`;
    }
    return headers;
}

function toProductEventsHeaders(h: ProductEventsHeaders): Record<string, string> {
    const headers: Record<string, string> = {
        'X-Install-ID': h.installId,
        'X-App-Version': h.appVersion ?? '1.7.8',
        'X-OS-Type': h.osType ?? 'ios',
    };
    if (h.appsFlyerId) {
        headers['X-AppsFlyer-ID'] = h.appsFlyerId;
    }
    if (h.token) {
        headers.Authorization = `Bearer ${h.token}`;
    }
    return headers;
}

export class AnalyticsApi {
    private readonly client: HttpClient;

    constructor(baseUrl?: string, onLog?: HttpLogHook) {
        const apiUrl = (baseUrl || getEnv().ADMIN_API_URL || '').replace(/\/+$/, '');
        if (!apiUrl) {
            throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${getEnv().TEST_ENV}`);
        }
        this.client = new HttpClient(apiUrl, { onLog });
    }

    async sendSessionEvents(
        headers: AnalyticsSessionHeaders,
        events: Array<AnalyticsEvent | Record<string, unknown>>
    ): Promise<{ status: number; data: AnalyticsSessionEventsResponse }> {
        const res = await this.client.post<unknown>(
            '/v1/analytics/sessions/events/',
            { events },
            { headers: toHttpHeaders(headers) }
        );
        if (!res.ok) {
            throw new Error(
                `POST /v1/analytics/sessions/events/ failed (${res.status}): ${JSON.stringify(maskSensitive(res.data)).slice(0, 500)}`
            );
        }
        const parsed = assertSchema(
            analyticsSessionEventsResponseSchema,
            res.data,
            'POST /v1/analytics/sessions/events/'
        );
        return { status: res.status, data: parsed };
    }

    async probeRaw(headers: Record<string, string>, body: unknown): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>('/v1/analytics/sessions/events/', body, { headers });
    }

    async sendProductEvents(
        headers: ProductEventsHeaders,
        events: Array<ProductEventItem | Record<string, unknown>>
    ): Promise<{ status: number; data: ProductEventsResponse }> {
        const res = await this.client.post<unknown>(
            '/v1/analytics/events/',
            { events },
            { headers: toProductEventsHeaders(headers) }
        );
        if (!res.ok) {
            throw new Error(
                `POST /v1/analytics/events/ failed (${res.status}): ${JSON.stringify(maskSensitive(res.data)).slice(0, 500)}`
            );
        }
        const parsed = assertSchema(productEventsResponseSchema, res.data, 'POST /v1/analytics/events/');
        return { status: res.status, data: parsed };
    }

    async probeProductEventsRaw(headers: Record<string, string>, body: unknown): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>('/v1/analytics/events/', body, { headers });
    }
}
