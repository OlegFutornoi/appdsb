import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { HttpClient, maskSensitive, type HttpLogHook, type HttpResponse } from '@shared/api/httpClient.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    clientTypesListResponseSchema,
    companyHotListItemSchema,
    companyHotListResponseSchema,
    createdCompanyLocationSchema,
    crmHotOrderSchema,
    storePromotionImportReportSchema,
    storePromotionsListResponseSchema,
    type CompanyHotListItem,
    type CompanyHotListResponse,
    type CreatedCompanyLocation,
    type CrmHotOrder,
    type StorePromotionImportReport,
    type StorePromotionsListResponse,
} from '@shared/api/dsb/schemas/storePromotions.schema.js';
import {
    mobileOpenOrdersPromoPageSchema,
    mobileOrderPromoSchema,
    mobileShiftPromoListSchema,
    type MobileOpenOrdersPromoPage,
    type MobileOrderPromo,
    type MobileShiftPromo,
} from '@shared/api/dsb/schemas/promoCampaigns.schema.js';

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

export interface StorePromotionShopInput {
    shop_number?: string;
    client_id?: string;
    is_active?: boolean;
}

export interface PutStorePromotionsPayload {
    promo_month: string;
    dry_run: boolean;
    replace?: boolean;
    shops: StorePromotionShopInput[];
}

export interface PutExternalStorePromotionsPayload {
    tenant: string;
    promo_month: string;
    dry_run: boolean;
    replace?: boolean;
    shops: Array<{ shop_number: string; is_active?: boolean }>;
}

export interface ImportStorePromotionsFileOptions {
    promoMonth: string;
    dryRun: boolean | string;
    replace?: boolean | string;
    filename: string;
    content: Buffer | string;
    contentType?: string;
    tokenOverride?: string;
}

export interface CreateCompanyLocationOptions {
    name: string;
    clientTypeId: string;
    shopNumber?: string;
    externalId?: string;
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    address?: { city: string; street: string; house_number: string };
    tokenOverride?: string;
}

export class StorePromotionsApi {
    private readonly baseUrl: string;
    private readonly client: HttpClient;
    private readonly adminAuth: AuthManager;
    private readonly partnerApiKey?: string;

    constructor(
        options?: {
            baseUrl?: string;
            adminEmail?: string;
            adminPassword?: string;
            partnerApiKey?: string;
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
        this.partnerApiKey = options?.partnerApiKey || env.DSB_PARTNER_API_KEY;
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
        return this.client.get<unknown>('/v1/orders/store-promotions/', { headers, query });
    }

    async list(promoMonth?: string, tokenOverride?: string): Promise<StorePromotionsListResponse> {
        const res = await this.listRaw(promoMonth ? { promo_month: promoMonth } : undefined, { tokenOverride });
        if (!res.ok) {
            throw new Error(`GET /v1/orders/store-promotions/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(storePromotionsListResponseSchema, res.data, 'GET /v1/orders/store-promotions/');
    }

    async putRaw(
        body: unknown,
        options?: { headers?: Record<string, string>; tokenOverride?: string }
    ): Promise<HttpResponse<unknown>> {
        const headers = options?.headers ?? (await this.getAuthHeader(options?.tokenOverride));
        return this.client.put<unknown>('/v1/orders/store-promotions/', body, { headers });
    }

    async put(payload: PutStorePromotionsPayload, tokenOverride?: string): Promise<StorePromotionImportReport> {
        const res = await this.putRaw(payload, { tokenOverride });
        if (!res.ok) {
            throw new Error(`PUT /v1/orders/store-promotions/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(storePromotionImportReportSchema, res.data, 'PUT /v1/orders/store-promotions/');
    }

    async importFileRaw(options: ImportStorePromotionsFileOptions): Promise<HttpResponse<unknown>> {
        const headers = await this.getAuthHeader(options.tokenOverride);
        const form = new FormData();
        form.append('promo_month', options.promoMonth);
        form.append('dry_run', String(options.dryRun));
        if (options.replace !== undefined) {
            form.append('replace', String(options.replace));
        }
        const bytes =
            typeof options.content === 'string'
                ? new TextEncoder().encode(options.content)
                : new Uint8Array(options.content);
        const blob = new Blob([bytes], { type: options.contentType || 'application/octet-stream' });
        form.append('file', blob, options.filename);

        const url = `${this.baseUrl}/v1/orders/store-promotions/import/`;
        const startedAt = Date.now();
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                ...headers,
            },
            body: form,
            signal: AbortSignal.timeout(30_000),
        });
        const text = await response.text();
        let data: unknown = text;
        if (text) {
            try {
                data = JSON.parse(text);
            } catch {
                data = text;
            }
        }
        return {
            status: response.status,
            ok: response.ok,
            data,
            headers: Object.fromEntries(response.headers.entries()),
            durationMs: Date.now() - startedAt,
        };
    }

    async importFile(options: ImportStorePromotionsFileOptions): Promise<StorePromotionImportReport> {
        const res = await this.importFileRaw(options);
        if (!res.ok) {
            throw new Error(
                `POST /v1/orders/store-promotions/import/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(storePromotionImportReportSchema, res.data, 'POST /v1/orders/store-promotions/import/');
    }

    async putExternalRaw(
        body: unknown,
        options?: { headers?: Record<string, string>; apiKeyOverride?: string }
    ): Promise<HttpResponse<unknown>> {
        const key = options?.apiKeyOverride ?? this.partnerApiKey;
        const headers = options?.headers ?? (key ? { Authorization: `ApiKey ${key}` } : ({} as Record<string, string>));
        return this.client.put<unknown>('/v1/orders/external/store-promotions/', body, { headers });
    }

    async putExternal(
        payload: PutExternalStorePromotionsPayload,
        apiKeyOverride?: string
    ): Promise<StorePromotionImportReport> {
        const res = await this.putExternalRaw(payload, { apiKeyOverride });
        if (!res.ok) {
            throw new Error(
                `PUT /v1/orders/external/store-promotions/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(storePromotionImportReportSchema, res.data, 'PUT /v1/orders/external/store-promotions/');
    }

    async listCompanies(
        query?: { limit?: number; offset?: number; ordering?: string; search?: string },
        tokenOverride?: string
    ): Promise<CompanyHotListResponse> {
        const headers = await this.getAuthHeader(tokenOverride);
        const res = await this.client.get<unknown>('/v1/companies/company/', { headers, query });
        if (!res.ok) {
            throw new Error(`GET /v1/companies/company/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(companyHotListResponseSchema, res.data, 'GET /v1/companies/company/');
    }

    async getCompany(companyId: string, tokenOverride?: string): Promise<CompanyHotListItem> {
        const headers = await this.getAuthHeader(tokenOverride);
        const res = await this.client.get<unknown>(`/v1/companies/company/${companyId}/`, { headers });
        if (!res.ok) {
            throw new Error(
                `GET /v1/companies/company/${companyId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(companyHotListItemSchema, res.data, `GET /v1/companies/company/${companyId}/`);
    }

    async getFirstClientTypeId(tokenOverride?: string): Promise<string> {
        const headers = await this.getAuthHeader(tokenOverride);
        const res = await this.client.get<unknown>('/v1/companies/client-types/', { headers });
        if (!res.ok) {
            throw new Error(`GET /v1/companies/client-types/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        const parsed = assertSchema(clientTypesListResponseSchema, res.data, 'GET /v1/companies/client-types/');
        const items = Array.isArray(parsed) ? parsed : parsed.results;
        const firstId = items[0]?.id;
        if (!firstId) {
            throw new Error('GET /v1/companies/client-types/ returned no client types');
        }
        return firstId;
    }

    async createCompanyLocation(options: CreateCompanyLocationOptions): Promise<CreatedCompanyLocation> {
        const headers = await this.getAuthHeader(options.tokenOverride);
        const form = new FormData();
        form.append('name', options.name);
        form.append('client_type', options.clientTypeId);
        if (options.shopNumber !== undefined) {
            form.append('shop_number', options.shopNumber);
        }
        if (options.externalId !== undefined) {
            form.append('external_id', options.externalId);
        }
        form.append(
            'contacts',
            JSON.stringify([
                {
                    name: options.contactName,
                    email: options.contactEmail,
                    phone: options.contactPhone,
                },
            ])
        );
        if (options.address) {
            form.append('address', JSON.stringify(options.address));
        }

        const url = `${this.baseUrl}/v1/companies/company/`;
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                ...headers,
            },
            body: form,
            signal: AbortSignal.timeout(30_000),
        });
        const text = await response.text();
        let data: unknown = text;
        if (text) {
            try {
                data = JSON.parse(text);
            } catch {
                data = text;
            }
        }
        if (!response.ok) {
            throw new Error(`POST /v1/companies/company/ failed (${response.status}): ${safeErrorBody(data)}`);
        }
        return assertSchema(createdCompanyLocationSchema, data, 'POST /v1/companies/company/');
    }

    async softDeleteCompanyLocation(companyId: string, tokenOverride?: string): Promise<number> {
        const headers = await this.getAuthHeader(tokenOverride);
        const res = await this.client.delete<unknown>(`/v1/companies/company/${companyId}/`, { headers });
        return res.status;
    }

    async getCrmHotOrder(orderId: string, tokenOverride?: string): Promise<CrmHotOrder> {
        const headers = await this.getAuthHeader(tokenOverride);
        const res = await this.client.get<unknown>(`/v1/orders/order/${orderId}/`, { headers });
        if (!res.ok) {
            throw new Error(`GET /v1/orders/order/${orderId}/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(crmHotOrderSchema, res.data, `GET /v1/orders/order/${orderId}/`);
    }

    async listMobileOpenOrders(
        contractorToken: string,
        query?: Record<string, string | number | boolean | undefined>
    ): Promise<MobileOpenOrdersPromoPage> {
        const res = await this.client.get<unknown>('/v2/orders/order/open/', {
            headers: { Authorization: `Bearer ${contractorToken}` },
            query,
        });
        if (!res.ok) {
            throw new Error(`GET /v2/orders/order/open/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(mobileOpenOrdersPromoPageSchema, res.data, 'GET /v2/orders/order/open/');
    }

    async getMobileOrderDetail(contractorToken: string, orderId: string): Promise<MobileOrderPromo> {
        const res = await this.client.get<unknown>(`/v2/orders/order/${orderId}/`, {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
        if (!res.ok) {
            throw new Error(`GET /v2/orders/order/${orderId}/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(mobileOrderPromoSchema, res.data, `GET /v2/orders/order/${orderId}/`);
    }

    async listMobileOrderShifts(contractorToken: string, orderId: string): Promise<MobileShiftPromo[]> {
        const res = await this.client.get<unknown>(`/v2/orders/order/${orderId}/shifts/`, {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
        if (!res.ok) {
            throw new Error(
                `GET /v2/orders/order/${orderId}/shifts/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(mobileShiftPromoListSchema, res.data, `GET /v2/orders/order/${orderId}/shifts/`);
    }
}
