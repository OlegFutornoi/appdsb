import { z } from 'zod';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/admin/authApi.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { HttpClient, type HttpLogHook, type HttpResponse } from '@shared/api/httpClient.js';
import {
    checkPhoneResponseSchema,
    contractorEntitySchema,
    paginatedContractorsSchema,
    selfRegisterContractorResponseSchema,
} from '@shared/api/schemas/contractor.schema.js';
import { assertSchema } from '@shared/api/schemas/core.schema.js';

export interface LeafCategory {
    id: string;
    name: string;
    group: string;
}

interface RawCategoryNode {
    id?: string;
    name?: string;
    is_approved?: boolean;
    children?: RawCategoryNode[];
}

export interface SelfRegisterContractorPayload {
    phone: string;
    name: string;
    city_desired: string;
    categories: string[];
    gender?: 'any' | 'male' | 'female';
    registration_entry_point?: number;
    source?: string;
}

export interface CrmCreateContractorPayload {
    phone: string;
    first_name: string;
    last_name?: string;
    middle_name?: string;
    city_desired?: string;
    categories?: string[];
    gender?: 'any' | 'male' | 'female';
    source?: string;
}

export class ContractorsApi {
    private readonly client: HttpClient;
    private readonly crmAuth: AuthManager;

    constructor(baseUrl?: string, onLog?: HttpLogHook) {
        const apiUrl = baseUrl || getEnv().ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${getEnv().TEST_ENV}`);
        }
        this.client = new HttpClient(apiUrl, { onLog });
        this.crmAuth = new ToworkAuthApi(apiUrl, onLog).createRoleAuthManager('agent');
    }

    async checkPhone(phone: string): Promise<z.infer<typeof checkPhoneResponseSchema>> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.get<unknown>('/v1/users/crm/contractors/check-phone/', {
            headers,
            query: { phone },
        });
        if (!res.ok) {
            throw new Error(`check-phone failed (${res.status}) for ${phone}`);
        }
        return assertSchema(checkPhoneResponseSchema, res.data, 'GET /v1/users/crm/contractors/check-phone/');
    }

    async findByPhone(phone: string): Promise<z.infer<typeof paginatedContractorsSchema>> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.get<unknown>('/v1/users/crm/contractors/', {
            headers,
            query: { search: phone },
        });
        if (!res.ok) {
            throw new Error(`CRM contractors search failed (${res.status}) for ${phone}`);
        }
        return assertSchema(paginatedContractorsSchema, res.data, 'GET /v1/users/crm/contractors/');
    }

    /**
     * Fetches all approved leaf specializations from GET /v1/categories/categories/.
     * Endpoint is public (returns a 3-level tree where leaf nodes have children: []).
     */
    async getLeafCategories(options?: {
        excludeOtherGroup?: boolean;
        onlyCleanNames?: boolean;
    }): Promise<LeafCategory[]> {
        const excludeOther = options?.excludeOtherGroup ?? true;
        const onlyClean = options?.onlyCleanNames ?? true;

        const res = await this.client.get<unknown>('/v1/categories/categories/');
        if (!res.ok || !Array.isArray(res.data)) {
            throw new Error(`Failed to fetch categories from GET /v1/categories/categories/ (${res.status})`);
        }

        const leaves: LeafCategory[] = [];
        const seenNames = new Set<string>();

        const walk = (nodes: RawCategoryNode[], path: string[]): void => {
            for (const node of nodes) {
                const name = typeof node.name === 'string' ? node.name.trim() : '';
                if (Array.isArray(node.children) && node.children.length > 0) {
                    walk(node.children, name ? [...path, name] : path);
                    continue;
                }
                if (typeof node.id !== 'string' || !name || node.is_approved === false) {
                    continue;
                }
                const group = path.join(' > ');
                if (excludeOther && path[0]?.toLowerCase() === 'other') {
                    continue;
                }
                if (onlyClean && !/^[А-ЯІЇЄҐ][а-яіїєґА-ЯІЇЄҐ\s-]{3,35}$/.test(name)) {
                    continue;
                }
                const normalized = name.toLowerCase();
                if (seenNames.has(normalized)) {
                    continue;
                }
                seenNames.add(normalized);
                leaves.push({ id: node.id, name, group });
            }
        };

        walk(res.data as RawCategoryNode[], []);
        if (leaves.length === 0) {
            throw new Error('No approved leaf categories found in GET /v1/categories/categories/');
        }
        return leaves;
    }

    /**
     * Picks N random distinct approved specializations (id + Ukrainian name) for API & Mobile UI tests.
     */
    async getRandomLeafCategories(count = 2): Promise<LeafCategory[]> {
        const leaves = await this.getLeafCategories();
        const shuffled = [...leaves].sort(() => Math.random() - 0.5);
        return shuffled.slice(0, Math.min(count, shuffled.length));
    }

    async getFirstLeafCategoryId(): Promise<string> {
        const leaves = await this.getLeafCategories({ excludeOtherGroup: false, onlyCleanNames: false });
        return leaves[0].id;
    }

    /**
     * Self-registration endpoint used by the DS mobile app (POST /v1/users/contractor/).
     */
    async registerSelf(payload: SelfRegisterContractorPayload): Promise<{
        status: number;
        data: z.infer<typeof selfRegisterContractorResponseSchema>;
    }> {
        const res = await this.client.post<unknown>('/v1/users/contractor/', payload);
        if (!res.ok) {
            throw new Error(`POST /v1/users/contractor/ failed (${res.status}): ${JSON.stringify(res.data)}`);
        }
        return {
            status: res.status,
            data: assertSchema(selfRegisterContractorResponseSchema, res.data, 'POST /v1/users/contractor/'),
        };
    }

    async registerSelfRaw(payload: Record<string, unknown>): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>('/v1/users/contractor/', payload);
    }

    /**
     * Manual contractor creation via CRM (POST /v1/users/crm/contractors/).
     */
    async createViaCrm(payload: CrmCreateContractorPayload): Promise<{
        status: number;
        contractor: z.infer<typeof contractorEntitySchema>;
    }> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.post<unknown>('/v1/users/crm/contractors/', payload, { headers });
        if (!res.ok) {
            throw new Error(`POST /v1/users/crm/contractors/ failed (${res.status}): ${JSON.stringify(res.data)}`);
        }
        return {
            status: res.status,
            contractor: assertSchema(contractorEntitySchema, res.data, 'POST /v1/users/crm/contractors/'),
        };
    }

    async createViaCrmRaw(payload: Record<string, unknown>): Promise<HttpResponse<unknown>> {
        const headers = await this.crmAuth.getAuthHeader();
        return this.client.post<unknown>('/v1/users/crm/contractors/', payload, { headers });
    }

    /**
     * Permanently deletes a contractor and their associated user account (DELETE /v1/users/crm/contractors/{id}/).
     */
    async deleteContractor(contractorId: string): Promise<number> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.delete<unknown>(`/v1/users/crm/contractors/${contractorId}/`, { headers });
        if (res.status !== 204 && res.status !== 200) {
            throw new Error(`DELETE /v1/users/crm/contractors/${contractorId}/ failed (${res.status})`);
        }
        return res.status;
    }

    /**
     * Idempotent helper for test pre-cleanup and teardown: deletes contractor by phone if present.
     */
    async deleteByPhoneIfExists(phone: string): Promise<boolean> {
        const check = await this.checkPhone(phone);
        if (!check.exists || !check.contractor_id) {
            return false;
        }
        await this.deleteContractor(check.contractor_id);
        return true;
    }
}
