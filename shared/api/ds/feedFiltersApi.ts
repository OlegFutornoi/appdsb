import { getEnv } from '@config/env.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    experienceRequirementsPageSchema,
    feedFiltersResponseSchema,
    feedOpenOrdersPageSchema,
    keyRequirementsPageSchema,
    orderAdvantagesPageSchema,
    type ExperienceRequirementItem,
    type FeedFiltersResponse,
    type FeedOpenOrdersPage,
    type KeyRequirementItem,
    type OrderAdvantageItem,
} from '@shared/api/ds/schemas/feedFilters.schema.js';
import {
    HttpClient,
    maskSensitive,
    type HttpLogHook,
    type HttpMethod,
    type HttpResponse,
} from '@shared/api/httpClient.js';

export interface OpenFeedFilterQuery {
    shift_date?: string;
    tags?: string | readonly string[];
    brands?: readonly string[];
    q?: string;
    search?: string;
    city?: string;
    street?: string;
    category?: string;
    limit?: number;
    offset?: number;
    ordering?: string;
    lat?: number;
    lng?: number;
}

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

function buildOpenFeedEndpoint(query?: OpenFeedFilterQuery): string {
    const params = new URLSearchParams();
    if (query) {
        if (query.shift_date !== undefined) params.append('shift_date', query.shift_date);
        if (query.tags !== undefined) {
            const tagsVal = Array.isArray(query.tags) ? query.tags.join(',') : (query.tags as string);
            params.append('tags', tagsVal);
        }
        if (query.brands) {
            for (const brand of query.brands) {
                params.append('brand', brand);
            }
        }
        if (query.q !== undefined) params.append('q', query.q);
        if (query.search !== undefined) params.append('search', query.search);
        if (query.city !== undefined) params.append('city', query.city);
        if (query.street !== undefined) params.append('street', query.street);
        if (query.category !== undefined) params.append('category', query.category);
        if (query.limit !== undefined) params.append('limit', String(query.limit));
        if (query.offset !== undefined) params.append('offset', String(query.offset));
        if (query.ordering !== undefined) params.append('ordering', query.ordering);
        if (query.lat !== undefined) params.append('lat', String(query.lat));
        if (query.lng !== undefined) params.append('lng', String(query.lng));
    }
    const qs = params.toString();
    return qs ? `/v2/orders/order/open/?${qs}` : '/v2/orders/order/open/';
}

export class FeedFiltersApi {
    private readonly client: HttpClient;
    private readonly crmAuth: AuthManager;
    private readonly hrAuth: AuthManager;

    constructor(baseUrl?: string, onLog?: HttpLogHook, authOverrides?: ApiAuthOverrides) {
        const env = getEnv();
        const apiUrl = baseUrl || env.ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
        }
        const authApi = new ToworkAuthApi(apiUrl, onLog);
        this.client = new HttpClient(apiUrl, { onLog });
        this.crmAuth = authApi.createRoleAuthManager('agent', authOverrides?.agent);
        this.hrAuth = authApi.createHrAuthManager(authOverrides?.hr);
    }

    /** GET /v2/orders/order/feed-filters/ (public endpoint, optional contractor token). */
    async getFeedFilters(tokenOverride?: string): Promise<FeedFiltersResponse> {
        const headers = tokenOverride ? { Authorization: `Bearer ${tokenOverride}` } : undefined;
        const res = await this.client.get<unknown>('/v2/orders/order/feed-filters/', { headers });
        if (!res.ok) {
            throw new Error(`GET /v2/orders/order/feed-filters/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(feedFiltersResponseSchema, res.data, 'GET /v2/orders/order/feed-filters/');
    }

    /** GET /v2/orders/order/open/ with full support for repeated `brand` params and `tags`. */
    async listOpenOrders(query?: OpenFeedFilterQuery, tokenOverride?: string): Promise<FeedOpenOrdersPage> {
        const endpoint = buildOpenFeedEndpoint(query);
        const headers = tokenOverride ? { Authorization: `Bearer ${tokenOverride}` } : undefined;
        const res = await this.client.get<unknown>(endpoint, { headers });
        if (!res.ok) {
            throw new Error(`GET ${endpoint} failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(feedOpenOrdersPageSchema, res.data, `GET ${endpoint}`);
    }

    /** Raw probe for negative/BVA/security tests against GET /v2/orders/order/open/. */
    async probeOpenOrdersRaw(query?: OpenFeedFilterQuery, tokenOverride?: string): Promise<HttpResponse<unknown>> {
        const endpoint = buildOpenFeedEndpoint(query);
        const headers = tokenOverride ? { Authorization: `Bearer ${tokenOverride}` } : undefined;
        return this.client.get<unknown>(endpoint, { headers });
    }

    /** Raw probe for arbitrary HTTP method on any feed-filters or dictionary endpoint. */
    async probeRaw(
        endpoint: string,
        options?: { method?: HttpMethod; body?: unknown; auth?: 'none' | 'crm' | 'hr'; token?: string }
    ): Promise<HttpResponse<unknown>> {
        let headers: Record<string, string> | undefined;
        if (options?.token !== undefined) {
            headers = { Authorization: `Bearer ${options.token}` };
        } else if (options?.auth === 'crm') {
            headers = await this.crmAuth.getAuthHeader();
        } else if (options?.auth === 'hr') {
            headers = await this.hrAuth.getAuthHeader();
        }
        return this.client.request<unknown>(endpoint, {
            method: options?.method ?? 'GET',
            body: options?.body,
            headers,
        });
    }

    /** GET /v1/orders/order-advantages/ (requires auth). */
    async listOrderAdvantages(auth: 'crm' | 'hr' = 'crm'): Promise<OrderAdvantageItem[]> {
        const headers = auth === 'hr' ? await this.hrAuth.getAuthHeader() : await this.crmAuth.getAuthHeader();
        const res = await this.client.get<unknown>('/v1/orders/order-advantages/?limit=100', { headers });
        if (!res.ok) {
            throw new Error(`GET /v1/orders/order-advantages/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(orderAdvantagesPageSchema, res.data, 'GET /v1/orders/order-advantages/').results;
    }

    /** GET /v1/orders/key-requirements/ (requires auth). */
    async listKeyRequirements(auth: 'crm' | 'hr' = 'crm'): Promise<KeyRequirementItem[]> {
        const headers = auth === 'hr' ? await this.hrAuth.getAuthHeader() : await this.crmAuth.getAuthHeader();
        const res = await this.client.get<unknown>('/v1/orders/key-requirements/?limit=100', { headers });
        if (!res.ok) {
            throw new Error(`GET /v1/orders/key-requirements/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(keyRequirementsPageSchema, res.data, 'GET /v1/orders/key-requirements/').results;
    }

    /** GET /v1/orders/expirience-requirements/ (requires auth). */
    async listExperienceRequirements(auth: 'crm' | 'hr' = 'crm'): Promise<ExperienceRequirementItem[]> {
        const headers = auth === 'hr' ? await this.hrAuth.getAuthHeader() : await this.crmAuth.getAuthHeader();
        const res = await this.client.get<unknown>('/v1/orders/expirience-requirements/?limit=100', { headers });
        if (!res.ok) {
            throw new Error(
                `GET /v1/orders/expirience-requirements/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(experienceRequirementsPageSchema, res.data, 'GET /v1/orders/expirience-requirements/')
            .results;
    }
}
