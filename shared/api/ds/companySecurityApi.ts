import { getEnv } from '@config/env.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    companyExternalBootstrapSchema,
    companySecurityDetailSchema,
    companySecurityUpdateSchema,
    orderHrSecurityDetailSchema,
    orderSecurityShiftListSchema,
    type CompanyExternalBootstrap,
    type CompanySecurityDetail,
    type CompanySecuritySnapshot,
    type CompanySecurityUpdate,
    type OrderHrSecurityDetail,
    type OrderSecurityShiftItem,
} from '@shared/api/ds/schemas/companySecurity.schema.js';
import { HttpClient, maskSensitive, type HttpLogHook, type HttpResponse } from '@shared/api/httpClient.js';

export type SecurityApiActor = 'agent' | 'hr' | 'contractor' | 'anon';

export interface SecurityActorOptions {
    actor?: SecurityApiActor;
    token?: string | null;
}

export interface PatchCompanySecurityFields {
    is_security_check_required?: boolean | string;
    security_name?: string;
    security_contact?: string;
    name?: string;
    description?: string;
}

const FORBIDDEN_SECURITY_KEYS = new Set(['security_name', 'security_contact']);

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

function parseJsonOrText(rawText: string): unknown {
    if (!rawText) return null;
    try {
        return JSON.parse(rawText);
    } catch {
        return rawText;
    }
}

/**
 * Recursively asserts that neither `security_name`/`security_contact` keys nor any
 * non-empty sentinel values appear anywhere in a public API payload (top-level or nested).
 */
export function assertNoSecurityContactLeak(payload: unknown, sentinels: readonly string[], context: string): void {
    const activeSentinels = sentinels.filter((s) => s.trim().length > 0);
    const visited = new WeakSet<object>();

    const walk = (node: unknown, currentPath: string): void => {
        if (typeof node === 'string') {
            for (const sentinel of activeSentinels) {
                if (node.includes(sentinel)) {
                    throw new Error(
                        `Security leak in ${context}: sentinel value found at ${currentPath} (redacted length=${sentinel.length})`
                    );
                }
            }
            return;
        }
        if (!node || typeof node !== 'object') {
            return;
        }
        if (visited.has(node)) {
            return;
        }
        visited.add(node);

        if (Array.isArray(node)) {
            for (let i = 0; i < node.length; i++) {
                walk(node[i], `${currentPath}[${i}]`);
            }
            return;
        }

        for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
            const nextPath = `${currentPath}.${key}`;
            if (FORBIDDEN_SECURITY_KEYS.has(key)) {
                throw new Error(`Security leak in ${context}: forbidden key "${key}" exposed at ${nextPath}`);
            }
            walk(value, nextPath);
        }
    };

    walk(payload, '$');
}

export class CompanySecurityApi {
    private readonly baseUrl: string;
    private readonly client: HttpClient;
    private readonly hrAuth: AuthManager;
    private readonly crmAuth: AuthManager;

    constructor(baseUrl?: string, onLog?: HttpLogHook, authOverrides?: ApiAuthOverrides) {
        const env = getEnv();
        const apiUrl = baseUrl || env.ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
        }
        this.baseUrl = apiUrl.replace(/\/+$/, '');
        const authApi = new ToworkAuthApi(apiUrl, onLog);
        this.client = new HttpClient(apiUrl, { onLog });
        this.hrAuth = authApi.createHrAuthManager(authOverrides?.hr);
        this.crmAuth = authApi.createRoleAuthManager('agent', authOverrides?.agent);
    }

    private async resolveAuthHeader(options: SecurityActorOptions = {}): Promise<Record<string, string>> {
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

    async getCompanyRaw(companyId: string, options: SecurityActorOptions = {}): Promise<HttpResponse<unknown>> {
        const headers = await this.resolveAuthHeader(options);
        return this.client.get<unknown>(`/v1/companies/company/${companyId}/`, { headers });
    }

    async getCompany(companyId: string): Promise<CompanySecurityDetail> {
        const res = await this.getCompanyRaw(companyId, { actor: 'agent' });
        if (!res.ok) {
            throw new Error(
                `GET /v1/companies/company/${companyId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(companySecurityDetailSchema, res.data, `GET /v1/companies/company/${companyId}/`);
    }

    async snapshotCompanySecurity(companyId: string): Promise<CompanySecuritySnapshot> {
        const detail = await this.getCompany(companyId);
        return {
            is_security_check_required: detail.is_security_check_required,
            security_name: detail.security_name ?? '',
            security_contact: detail.security_contact ?? '',
        };
    }

    /**
     * Multipart PATCH `/v1/companies/company/{id}/` using FormData + AbortSignal.timeout(30_000).
     * Does not set Content-Type manually so fetch generates the proper multipart boundary.
     */
    async patchCompanyMultipart(
        companyId: string,
        fields: PatchCompanySecurityFields,
        options: SecurityActorOptions = { actor: 'agent' }
    ): Promise<HttpResponse<unknown>> {
        const authHeaders = await this.resolveAuthHeader(options);
        const formData = new FormData();
        for (const [key, value] of Object.entries(fields)) {
            if (value !== undefined) {
                formData.append(key, typeof value === 'boolean' ? String(value) : value);
            }
        }

        const url = `${this.baseUrl}/v1/companies/company/${companyId}/`;
        const startedAt = Date.now();
        const response = await fetch(url, {
            method: 'PATCH',
            headers: {
                Accept: 'application/json',
                ...authHeaders,
            },
            body: formData,
            signal: AbortSignal.timeout(30_000),
        });
        const durationMs = Date.now() - startedAt;
        const rawText = await response.text();
        const data = parseJsonOrText(rawText);

        return {
            status: response.status,
            ok: response.ok,
            headers: Object.fromEntries(response.headers.entries()),
            data,
            durationMs,
        };
    }

    async updateCompanySecurity(companyId: string, fields: PatchCompanySecurityFields): Promise<CompanySecurityUpdate> {
        const res = await this.patchCompanyMultipart(companyId, fields, { actor: 'agent' });
        if (!res.ok) {
            throw new Error(
                `PATCH /v1/companies/company/${companyId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(companySecurityUpdateSchema, res.data, `PATCH /v1/companies/company/${companyId}/`);
    }

    async restoreCompanySecurity(companyId: string, snapshot: CompanySecuritySnapshot): Promise<CompanySecurityUpdate> {
        return this.updateCompanySecurity(companyId, {
            is_security_check_required: snapshot.is_security_check_required,
            security_name: snapshot.security_name,
            security_contact: snapshot.security_contact,
        });
    }

    async getCompanyExternalBootstrapRaw(
        hrUserId: string,
        options: SecurityActorOptions = { actor: 'hr' }
    ): Promise<HttpResponse<unknown>> {
        const headers = await this.resolveAuthHeader(options);
        return this.client.get<unknown>(`/v1/companies/company/external/${hrUserId}/`, { headers });
    }

    async getCompanyExternalBootstrap(
        hrUserId: string,
        options: SecurityActorOptions = { actor: 'hr' }
    ): Promise<CompanyExternalBootstrap> {
        const res = await this.getCompanyExternalBootstrapRaw(hrUserId, options);
        if (!res.ok) {
            throw new Error(
                `GET /v1/companies/company/external/${hrUserId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            companyExternalBootstrapSchema,
            res.data,
            `GET /v1/companies/company/external/${hrUserId}/`
        );
    }

    async getOrderShiftsRaw(
        version: 'v1' | 'v2',
        orderId: string,
        contractorToken?: string | null
    ): Promise<HttpResponse<unknown>> {
        const headers = contractorToken ? { Authorization: `Bearer ${contractorToken}` } : undefined;
        return this.client.get<unknown>(`/${version}/orders/order/${orderId}/shifts/`, { headers });
    }

    async getOrderShifts(
        version: 'v1' | 'v2',
        orderId: string,
        contractorToken?: string | null
    ): Promise<OrderSecurityShiftItem[]> {
        const res = await this.getOrderShiftsRaw(version, orderId, contractorToken);
        if (!res.ok) {
            throw new Error(
                `GET /${version}/orders/order/${orderId}/shifts/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(orderSecurityShiftListSchema, res.data, `GET /${version}/orders/order/${orderId}/shifts/`);
    }

    async getPublicOrderDetail(
        version: 'v1' | 'v2',
        orderId: string,
        contractorToken?: string | null
    ): Promise<HttpResponse<unknown>> {
        const headers = contractorToken ? { Authorization: `Bearer ${contractorToken}` } : undefined;
        return this.client.get<unknown>(`/${version}/orders/order/${orderId}/`, { headers });
    }

    async getPublicOpenOrders(
        version: 'v1' | 'v2',
        contractorToken?: string | null,
        query?: Record<string, string | number | boolean>
    ): Promise<HttpResponse<unknown>> {
        const headers = contractorToken ? { Authorization: `Bearer ${contractorToken}` } : undefined;
        return this.client.get<unknown>(`/${version}/orders/order/open/`, {
            headers,
            query: { limit: 200, ...query },
        });
    }

    async findPublicOpenOrdersPageForOrder(
        version: 'v1' | 'v2',
        orderId: string,
        contractorToken?: string | null
    ): Promise<HttpResponse<unknown>> {
        const pageSize = 200;
        let lastRes: HttpResponse<unknown> | null = null;
        for (let page = 0; page < 5; page++) {
            const res = await this.getPublicOpenOrders(version, contractorToken, {
                limit: pageSize,
                offset: page * pageSize,
            });
            lastRes = res;
            if (!res.ok) {
                return res;
            }
            const items = Array.isArray(res.data)
                ? res.data
                : typeof res.data === 'object' &&
                    res.data !== null &&
                    'results' in res.data &&
                    Array.isArray((res.data as { results?: unknown }).results)
                  ? ((res.data as { results: unknown[] }).results ?? [])
                  : [];
            const found = items.some(
                (item) => typeof item === 'object' && item !== null && 'id' in item && item.id === orderId
            );
            if (found || items.length < pageSize) {
                return res;
            }
        }
        return lastRes!;
    }

    async getHrOrderDetail(orderId: string): Promise<OrderHrSecurityDetail> {
        const headers = await this.hrAuth.getAuthHeader();
        const res = await this.client.get<unknown>(`/v1/orders/external/${orderId}/`, { headers });
        if (!res.ok) {
            throw new Error(`GET /v1/orders/external/${orderId}/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(orderHrSecurityDetailSchema, res.data, `GET /v1/orders/external/${orderId}/`);
    }

    async patchOrderSecurity(
        orderId: string,
        body: Record<string, unknown>,
        options: SecurityActorOptions = { actor: 'agent' }
    ): Promise<HttpResponse<unknown>> {
        const headers = await this.resolveAuthHeader(options);
        return this.client.patch<unknown>(`/v1/orders/external/${orderId}/`, body, { headers });
    }

    async getCrmAgentOrderDetail(orderId: string): Promise<OrderHrSecurityDetail> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.get<unknown>(`/v1/orders/crm/agent/order/${orderId}/`, { headers });
        if (!res.ok) {
            throw new Error(
                `GET /v1/orders/crm/agent/order/${orderId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(orderHrSecurityDetailSchema, res.data, `GET /v1/orders/crm/agent/order/${orderId}/`);
    }

    async getHrUserId(): Promise<string> {
        const token = await this.hrAuth.getToken();
        const parts = token.split('.');
        if (parts.length < 2) {
            throw new Error('HR auth token is not a valid JWT');
        }
        const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
        const payload = JSON.parse(payloadJson) as { user_id?: string };
        if (!payload.user_id) {
            throw new Error('HR JWT payload missing user_id claim');
        }
        return payload.user_id;
    }

    async probePublicEndpoint(
        endpoint: { version: 'v1' | 'v2'; kind: 'detail' | 'shifts' | 'open' },
        orderId: string,
        contractorToken?: string | null
    ): Promise<HttpResponse<unknown>> {
        if (endpoint.kind === 'detail') {
            return this.getPublicOrderDetail(endpoint.version, orderId, contractorToken);
        }
        if (endpoint.kind === 'shifts') {
            return this.getOrderShiftsRaw(endpoint.version, orderId, contractorToken);
        }
        return this.findPublicOpenOrdersPageForOrder(endpoint.version, orderId, contractorToken);
    }

    async applyToShiftsRaw(contractorToken: string, shiftIds: string[]): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>(
            '/v1/orders/contractor/shifts/apply/',
            { shifts: shiftIds },
            { headers: { Authorization: `Bearer ${contractorToken}` } }
        );
    }
}

/**
 * Verifies a public endpoint response is non-vacuous and actually contains the seeded order or its shifts
 * before running `assertNoSecurityContactLeak()`.
 */
export function assertPublicEndpointContainsOrder(
    endpoint: { kind: 'detail' | 'shifts' | 'open' },
    data: unknown,
    orderId: string,
    context: string
): void {
    if (endpoint.kind === 'detail') {
        const hasId = typeof data === 'object' && data !== null && 'id' in data && data.id === orderId;
        if (!hasId) {
            throw new Error(`${context}: expected order detail payload with id=${orderId}`);
        }
        return;
    }
    if (endpoint.kind === 'shifts') {
        if (!Array.isArray(data) || data.length === 0) {
            throw new Error(`${context}: expected non-empty shifts array for order ${orderId}`);
        }
        return;
    }
    const openItems = Array.isArray(data)
        ? data
        : typeof data === 'object' &&
            data !== null &&
            'results' in data &&
            Array.isArray((data as { results?: unknown }).results)
          ? ((data as { results: unknown[] }).results ?? [])
          : [];
    const found = openItems.some(
        (item) => typeof item === 'object' && item !== null && 'id' in item && item.id === orderId
    );
    if (!found) {
        throw new Error(
            `${context}: seeded order ${orderId} was not found in open orders payload (len=${openItems.length})`
        );
    }
}
