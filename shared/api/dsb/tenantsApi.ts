import { getEnv } from '@config/env.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { HttpClient, maskSensitive, type HttpLogHook } from '@shared/api/httpClient.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    companyCategoryPricesResponseSchema,
    dsbCheckPhoneResponseSchema,
    dsbContractorCrmDetailSchema,
    tenantListSchema,
    tenantMeSchema,
    type CompanyCategoryPrice,
    type DsbContractorCrmDetail,
    type TenantMe,
    type TenantSummary,
} from '@shared/api/dsb/schemas/tenant.schema.js';

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

export interface MatchedStoreCategory {
    id: string;
    name: string;
    hourlyRate: string;
}

export class TenantsApi {
    private readonly client: HttpClient;
    private readonly hrAuth: AuthManager;
    private readonly agentAuth: AuthManager;

    constructor(baseUrl?: string, onLog?: HttpLogHook, authOverrides?: ApiAuthOverrides) {
        const apiUrl = baseUrl || getEnv().DSB_ADMIN_API_URL || getEnv().ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error(`Missing DSB_ADMIN_API_URL for TEST_ENV=${getEnv().TEST_ENV}`);
        }
        const authApi = new ToworkAuthApi(apiUrl, onLog);
        this.client = new HttpClient(apiUrl, { onLog });
        this.hrAuth = authApi.createHrAuthManager(authOverrides?.hr);
        this.agentAuth = authApi.createRoleAuthManager('agent', authOverrides?.agent);
    }

    async listTenantsForToken(token: string): Promise<TenantSummary[]> {
        const res = await this.client.get<unknown>('/v1/tenants/', {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
            throw new Error(`GET /v1/tenants/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(tenantListSchema, res.data, 'GET /v1/tenants/');
    }

    async listHrTenants(): Promise<TenantSummary[]> {
        const headers = await this.hrAuth.getAuthHeader();
        const res = await this.client.get<unknown>('/v1/tenants/', { headers });
        if (!res.ok) {
            throw new Error(`GET /v1/tenants/ (HR) failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(tenantListSchema, res.data, 'GET /v1/tenants/ (HR)');
    }

    async getTenantMe(tenantAdminToken: string): Promise<TenantMe> {
        const res = await this.client.get<unknown>('/v1/tenants/me/', {
            headers: { Authorization: `Bearer ${tenantAdminToken}` },
        });
        if (!res.ok) {
            throw new Error(`GET /v1/tenants/me/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(tenantMeSchema, res.data, 'GET /v1/tenants/me/');
    }

    async getCompanyCategoryPrices(companyId: string): Promise<CompanyCategoryPrice[]> {
        const headers = await this.agentAuth.getAuthHeader();
        const res = await this.client.get<unknown>(`/v1/companies/company/${companyId}/category-prices/`, {
            headers,
        });
        if (!res.ok) {
            throw new Error(
                `GET /v1/companies/company/${companyId}/category-prices/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            companyCategoryPricesResponseSchema,
            res.data,
            `GET /v1/companies/company/${companyId}/category-prices/`
        ).items;
    }

    async getContractorByPhoneAsAgent(phone: string): Promise<DsbContractorCrmDetail> {
        const headers = await this.agentAuth.getAuthHeader();
        const checkRes = await this.client.get<unknown>('/v1/users/crm/contractors/check-phone/', {
            headers,
            query: { phone },
        });
        if (!checkRes.ok) {
            throw new Error(
                `GET /v1/users/crm/contractors/check-phone/ failed (${checkRes.status}): ${safeErrorBody(checkRes.data)}`
            );
        }
        const check = assertSchema(
            dsbCheckPhoneResponseSchema,
            checkRes.data,
            'GET /v1/users/crm/contractors/check-phone/'
        );
        if (!check.exists || !check.contractor_id) {
            throw new Error(`Contractor ${phone} was not found in active DSB tenant`);
        }

        const detailRes = await this.client.get<unknown>(`/v1/users/crm/contractors/${check.contractor_id}/`, {
            headers,
        });
        if (!detailRes.ok) {
            throw new Error(
                `GET /v1/users/crm/contractors/${check.contractor_id}/ failed (${detailRes.status}): ${safeErrorBody(detailRes.data)}`
            );
        }
        return assertSchema(
            dsbContractorCrmDetailSchema,
            detailRes.data,
            `GET /v1/users/crm/contractors/${check.contractor_id}/`
        );
    }

    /**
     * Resolves categories that BOTH belong to the contractor's existing specialties
     * AND are configured as active in the store's category-prices catalog.
     */
    async resolveStoreMatchingCategories(
        contractorCategories: Array<{ id: string; name: string }>,
        companyId: string,
        fallbackHourlyRate = '200',
        allowedCategoryNames?: string[]
    ): Promise<MatchedStoreCategory[]> {
        if (contractorCategories.length === 0) {
            throw new Error('Contractor has no configured categories/specialties');
        }
        const envVacancies = getEnv()
            .DSB_ALLOWED_VACANCIES?.split(',')
            .map((n) => n.trim())
            .filter(Boolean);
        const effectiveAllowed =
            allowedCategoryNames ?? (envVacancies && envVacancies.length > 0 ? envVacancies : undefined);
        const allowedSet = effectiveAllowed ? new Set(effectiveAllowed.map((n) => n.trim().toLowerCase())) : null;
        const filteredContractorCategories = allowedSet
            ? contractorCategories.filter((c) => allowedSet.has(c.name.trim().toLowerCase()))
            : contractorCategories;

        if (filteredContractorCategories.length === 0) {
            throw new Error(
                `Contractor categories [${contractorCategories.map((c) => c.name).join(', ')}] do not match allowed list [${(effectiveAllowed ?? []).join(', ')}]`
            );
        }

        const storePrices = await this.getCompanyCategoryPrices(companyId);
        const activePriceByCategoryId = new Map<string, CompanyCategoryPrice>();
        for (const item of storePrices) {
            if (item.is_active) {
                activePriceByCategoryId.set(item.category, item);
            }
        }

        const matched: MatchedStoreCategory[] = [];
        for (const cat of filteredContractorCategories) {
            const price = activePriceByCategoryId.get(cat.id);
            if (price) {
                const rawRate =
                    price.hourly_rate !== null && price.hourly_rate !== undefined
                        ? String(price.hourly_rate)
                        : fallbackHourlyRate;
                matched.push({
                    id: cat.id,
                    name: cat.name,
                    hourlyRate: rawRate,
                });
            }
        }

        if (matched.length === 0) {
            throw new Error(
                `No active store category-prices matched allowed contractor categories [${filteredContractorCategories.map((c) => c.name).join(', ')}] for store ${companyId}`
            );
        }
        return matched;
    }
}
