import { getEnv } from '@config/env.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    HttpClient,
    maskSensitive,
    type HttpLogHook,
    type HttpMethod,
    type HttpResponse,
} from '@shared/api/httpClient.js';
import {
    demoCompaniesPageSchema,
    demoCompanySummarySchema,
    demoContactCreatedSchema,
    demoContractorCreatedSchema,
    demoStaffCreatedSchema,
    demoSupervisorCreatedSchema,
    demoTenantRegistrationResponseSchema,
    type DemoCompanySummary,
    type DemoContactCreated,
    type DemoContractorCreated,
    type DemoStaffCreated,
    type DemoSupervisorCreated,
    type DemoTenantRegistrationResponse,
} from '@shared/api/dsb/schemas/demoTenant.schema.js';
import type { DemoStoreSpec } from '@shared/helpers/dsbDemoTenantDataset.js';

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

interface RawCategoryNode {
    id: string;
    name: string;
    children?: RawCategoryNode[];
}

export interface RegisterDemoTenantPayload {
    name: string;
    description: string;
    prefix_order_names: boolean;
    phone: string;
    admin_name: string;
    email: string;
    password: string;
    otp: string;
}

export interface CreateTenantStaffPayload {
    role: 'tenant_admin' | 'agent' | 'sales';
    name: string;
    phone: string;
    email: string;
    password: string;
}

export interface CreateDemoContactPayload {
    name: string;
    email: string;
    phone: string;
    is_primary?: boolean;
}

export interface CreateDemoContractorPayload {
    phone: string;
    first_name: string;
    last_name: string;
    city_desired?: string;
    location?: string;
    categories?: string[];
    initial_note?: string;
}

export class DemoTenantApi {
    private readonly baseUrl: string;
    private readonly client: HttpClient;

    constructor(baseUrl?: string, onLog?: HttpLogHook) {
        const apiUrl = baseUrl || getEnv().DSB_ADMIN_API_URL || getEnv().ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error(`Missing DSB_ADMIN_API_URL for TEST_ENV=${getEnv().TEST_ENV}`);
        }
        this.baseUrl = apiUrl.replace(/\/+$/, '');
        this.client = new HttpClient(this.baseUrl, { onLog });
    }

    async requestTenantAdminOtp(phone: string): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>('/v1/users/tenant-admin/otp/request/', { phone });
    }

    async registerTenantRaw(payload: RegisterDemoTenantPayload): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>('/v1/tenants/', payload);
    }

    async registerTenant(payload: RegisterDemoTenantPayload): Promise<DemoTenantRegistrationResponse> {
        const res = await this.registerTenantRaw(payload);
        if (!res.ok) {
            throw new Error(`POST /v1/tenants/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(demoTenantRegistrationResponseSchema, res.data, 'POST /v1/tenants/');
    }

    async createTenantStaffRaw(token: string, payload: CreateTenantStaffPayload): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>('/v1/tenants/staff/', payload, {
            headers: { Authorization: `Bearer ${token}` },
        });
    }

    async createTenantStaff(token: string, payload: CreateTenantStaffPayload): Promise<DemoStaffCreated> {
        const res = await this.createTenantStaffRaw(token, payload);
        if (!res.ok) {
            throw new Error(`POST /v1/tenants/staff/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(demoStaffCreatedSchema, res.data, 'POST /v1/tenants/staff/');
    }

    async requireCampaignTestStore(token: string): Promise<string> {
        const prod = getEnv().TEST_ENV === 'prod';
        const id = process.env.DSB_AQTEST_COMPANY_ID?.trim();
        if (!id && prod) throw new Error('DSB_AQTEST_COMPANY_ID is required on prod');
        const matches = id
            ? [await this.getCampaignStore(token, id)]
            : (await this.listCompanies(token)).filter((store) => ['AQTEST', 'AQATEST'].includes(store.name));
        const store = matches[0];
        if (
            matches.length !== 1 ||
            !store ||
            (id && store.id !== id) ||
            store.is_active !== true ||
            !(prod ? store.name === 'AQTEST' : ['AQTEST', 'AQATEST'].includes(store.name))
        ) {
            throw new Error('Expected exactly one active campaign test store');
        }
        return store.id;
    }

    private async getCampaignStore(token: string, id: string): Promise<DemoCompanySummary> {
        const res = await this.client.get<unknown>(`/v1/companies/company/${encodeURIComponent(id)}/`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status !== 200) throw new Error(`Campaign test store lookup failed (${res.status})`);
        return assertSchema(demoCompanySummarySchema, res.data, 'Campaign test store');
    }

    async listCompanies(token: string): Promise<DemoCompanySummary[]> {
        const res = await this.client.get<unknown>('/v1/companies/company/', {
            headers: { Authorization: `Bearer ${token}` },
            query: { page_size: 100 },
        });
        if (!res.ok) {
            throw new Error(`GET /v1/companies/company/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        if (Array.isArray(res.data)) {
            return res.data.map((row) => assertSchema(demoCompanySummarySchema, row, 'GET /v1/companies/company/[]'));
        }
        return assertSchema(demoCompaniesPageSchema, res.data, 'GET /v1/companies/company/').results;
    }

    async getLeafCategoryIdsByName(token: string): Promise<Map<string, string>> {
        const res = await this.client.get<RawCategoryNode[]>('/v1/categories/categories/', {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || !Array.isArray(res.data)) {
            throw new Error(`GET /v1/categories/categories/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        const map = new Map<string, string>();
        const walk = (nodes: RawCategoryNode[]): void => {
            for (const node of nodes) {
                if (!node.children || node.children.length === 0) {
                    map.set(node.name.trim(), node.id);
                } else {
                    walk(node.children);
                }
            }
        };
        walk(res.data);
        return map;
    }

    async createCompanyMultipartRaw(
        token: string,
        store: DemoStoreSpec,
        clientTypeId: string,
        primaryContact: { name: string; email: string; phone: string }
    ): Promise<HttpResponse<unknown>> {
        const formData = new FormData();
        formData.append('name', store.name);
        formData.append('client_type', clientTypeId);
        formData.append('shop_number', store.shopNumber);
        formData.append('short_description', `${store.city} (${store.shopNumber})`);
        formData.append('description', `${store.name} — демонстраційна локація`);
        formData.append('is_active', String(store.isActive));
        formData.append('hr_moderation', String(store.hrModeration));
        formData.append(
            'contacts',
            JSON.stringify([
                {
                    name: primaryContact.name,
                    email: primaryContact.email,
                    phone: primaryContact.phone,
                    is_primary: true,
                },
            ])
        );
        formData.append(
            'address',
            JSON.stringify({
                name: store.name,
                country: 'Ukraine',
                city: store.city,
                region: store.region,
                street: store.street,
                house_number: store.houseNumber,
            })
        );
        for (const day of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']) {
            formData.append(`hours_${day}_open`, store.openTime);
            formData.append(`hours_${day}_close`, store.closeTime);
        }

        const startedAt = Date.now();
        const response = await fetch(`${this.baseUrl}/v1/companies/company/`, {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: formData,
            signal: AbortSignal.timeout(30_000),
        });
        const durationMs = Date.now() - startedAt;
        const rawText = await response.text();
        let data: unknown = rawText;
        try {
            data = rawText ? JSON.parse(rawText) : null;
        } catch (err) {
            console.warn(
                '[DemoTenantApi] Non-JSON response from POST /v1/companies/company/:',
                err instanceof Error ? err.message : String(err)
            );
        }
        return {
            status: response.status,
            ok: response.ok,
            headers: Object.fromEntries(response.headers.entries()),
            data,
            durationMs,
        };
    }

    async createCompanyMultipart(
        token: string,
        store: DemoStoreSpec,
        clientTypeId: string,
        primaryContact: { name: string; email: string; phone: string }
    ): Promise<DemoCompanySummary> {
        const res = await this.createCompanyMultipartRaw(token, store, clientTypeId, primaryContact);
        if (!res.ok) {
            throw new Error(`POST /v1/companies/company/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(demoCompanySummarySchema, res.data, 'POST /v1/companies/company/');
    }

    async setAllowlistCategories(token: string, categoryIds: string[]): Promise<void> {
        const res = await this.client.put<unknown>(
            '/v1/tenants/categories/allowlist/',
            { category_ids: categoryIds },
            { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!res.ok) {
            throw new Error(`PUT /v1/tenants/categories/allowlist/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
    }

    async setCompanyCategoryPrices(
        token: string,
        companyId: string,
        items: Array<{ category: string; hourly_rate: string; is_active: boolean }>
    ): Promise<void> {
        const res = await this.client.put<unknown>(
            `/v1/companies/company/${companyId}/category-prices/`,
            { items },
            { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!res.ok) {
            throw new Error(
                `PUT /v1/companies/company/${companyId}/category-prices/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
    }

    async createCompanyContact(
        token: string,
        companyId: string,
        payload: CreateDemoContactPayload
    ): Promise<DemoContactCreated> {
        const res = await this.client.post<unknown>(`/v1/companies/company/${companyId}/contacts/`, payload, {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
            throw new Error(
                `POST /v1/companies/company/${companyId}/contacts/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(demoContactCreatedSchema, res.data, `POST /v1/companies/company/${companyId}/contacts/`);
    }

    async createSupervisor(
        hrToken: string,
        payload: { name: string; email: string; phone: string }
    ): Promise<DemoSupervisorCreated> {
        const res = await this.client.post<unknown>('/v1/users/contact-person/supervisors/', payload, {
            headers: { Authorization: `Bearer ${hrToken}` },
        });
        if (!res.ok) {
            throw new Error(
                `POST /v1/users/contact-person/supervisors/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(demoSupervisorCreatedSchema, res.data, 'POST /v1/users/contact-person/supervisors/');
    }

    async createContractorAsCrmRaw(
        agentToken: string,
        payload: CreateDemoContractorPayload
    ): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>('/v1/users/crm/contractors/', payload, {
            headers: { Authorization: `Bearer ${agentToken}` },
        });
    }

    async createContractorAsCrm(
        agentToken: string,
        payload: CreateDemoContractorPayload
    ): Promise<DemoContractorCreated> {
        const res = await this.createContractorAsCrmRaw(agentToken, payload);
        if (!res.ok) {
            throw new Error(`POST /v1/users/crm/contractors/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(demoContractorCreatedSchema, res.data, 'POST /v1/users/crm/contractors/');
    }

    async probeRaw(
        method: HttpMethod,
        endpoint: string,
        options?: { token?: string; body?: unknown; query?: Record<string, string | number | boolean | undefined> }
    ): Promise<HttpResponse<unknown>> {
        const headers: Record<string, string> = {};
        if (options?.token) {
            headers.Authorization = `Bearer ${options.token}`;
        }
        return this.client.request<unknown>(endpoint, {
            method,
            headers,
            body: options?.body,
            query: options?.query,
        });
    }

    private static readonly contactTokenCache = new Map<string, string>();

    async loginContactPersonWithEmail(email: string, password: string): Promise<{ token: string }> {
        const cacheKey = `${email}:${password}`;
        const cached = DemoTenantApi.contactTokenCache.get(cacheKey);
        if (cached) {
            return { token: cached };
        }
        let res = await this.client.post<unknown>('/v1/users/contact-person/login/', { email, password });
        if (res.status === 429) {
            const match = JSON.stringify(res.data).match(/(\d+)\s*second/i);
            const waitSec = Math.min(Math.max(Number(match?.[1] ?? 10) + 1, 2), 45);
            await new Promise((resolve) => setTimeout(resolve, waitSec * 1000));
            res = await this.client.post<unknown>('/v1/users/contact-person/login/', { email, password });
        }
        if (!res.ok) {
            throw new Error(`POST /v1/users/contact-person/login/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        const data = res.data as { access?: string; token?: string; access_token?: string };
        const token = data.access || data.token || data.access_token;
        if (!token) {
            throw new Error(`Missing access token in POST /v1/users/contact-person/login/ response`);
        }
        DemoTenantApi.contactTokenCache.set(cacheKey, token);
        return { token };
    }
}
