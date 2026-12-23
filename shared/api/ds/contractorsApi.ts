import { faker } from '@faker-js/faker';
import { z } from 'zod';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { HttpClient, maskSensitive, type HttpLogHook, type HttpResponse } from '@shared/api/httpClient.js';
import {
    categoryNodeSchema,
    checkPhoneResponseSchema,
    contractorEntitySchema,
    paginatedContractorsSchema,
    selfRegisterContractorResponseSchema,
    type CategoryNode,
} from '@shared/api/ds/schemas/contractor.schema.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';

export interface LeafCategory {
    id: string;
    name: string;
    group: string;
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

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

export class ContractorsApi {
    private readonly client: HttpClient;
    private readonly crmAuth: AuthManager;

    constructor(baseUrl?: string, onLog?: HttpLogHook, authOverrides?: ApiAuthOverrides) {
        const apiUrl = baseUrl || getEnv().ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${getEnv().TEST_ENV}`);
        }
        this.client = new HttpClient(apiUrl, { onLog });
        this.crmAuth = new ToworkAuthApi(apiUrl, onLog).createRoleAuthManager('agent', authOverrides?.agent);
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
     * Fetches all approved leaf specializations from GET /v1/categories/categories/
     * and validates the recursive tree with Zod.
     */
    async getLeafCategories(options?: {
        excludeOtherGroup?: boolean;
        onlyCleanNames?: boolean;
    }): Promise<LeafCategory[]> {
        const excludeOther = options?.excludeOtherGroup ?? true;
        const onlyClean = options?.onlyCleanNames ?? true;

        const res = await this.client.get<unknown>('/v1/categories/categories/');
        if (!res.ok) {
            throw new Error(`Failed to fetch categories from GET /v1/categories/categories/ (${res.status})`);
        }
        const tree = assertSchema(z.array(categoryNodeSchema), res.data, 'GET /v1/categories/categories/');

        const leaves: LeafCategory[] = [];
        const seenNames = new Set<string>();

        const walk = (nodes: CategoryNode[], path: string[]): void => {
            for (const node of nodes) {
                const name = node.name.trim();
                if (Array.isArray(node.children) && node.children.length > 0) {
                    walk(node.children, name ? [...path, name] : path);
                    continue;
                }
                if (!name || node.is_approved === false || path.length !== 2) {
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

        walk(tree, []);
        if (leaves.length === 0) {
            throw new Error('No approved leaf categories found in GET /v1/categories/categories/');
        }
        return leaves;
    }

    /**
     * Picks N uniformly random distinct approved specializations (id + Ukrainian name).
     */
    async getRandomLeafCategories(count = 2): Promise<LeafCategory[]> {
        const leaves = await this.getLeafCategories();
        return faker.helpers.arrayElements(leaves, Math.min(count, leaves.length));
    }

    async getFirstLeafCategoryId(): Promise<string> {
        const leaves = await this.getLeafCategories({ excludeOtherGroup: false, onlyCleanNames: false });
        return leaves[0].id;
    }

    /**
     * Returns real Level-0 (root group) and Level-1 (subgroup) category UUIDs for negative level-validation tests.
     */
    async getNonLeafCategoryIds(): Promise<{ level0Id: string; level1Id: string }> {
        const res = await this.client.get<unknown>('/v1/categories/categories/');
        if (!res.ok) {
            throw new Error(`Failed to fetch categories from GET /v1/categories/categories/ (${res.status})`);
        }
        const tree = assertSchema(z.array(categoryNodeSchema), res.data, 'GET /v1/categories/categories/');
        const level0 = tree.find((g) => Array.isArray(g.children) && g.children.length > 0);
        const level1 = level0?.children?.[0];
        if (!level0 || !level1) {
            throw new Error('Could not find Level-0 and Level-1 category nodes in GET /v1/categories/categories/');
        }
        return { level0Id: level0.id, level1Id: level1.id };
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
            throw new Error(`POST /v1/users/contractor/ failed (${res.status}): ${safeErrorBody(res.data)}`);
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
            throw new Error(`POST /v1/users/crm/contractors/ failed (${res.status}): ${safeErrorBody(res.data)}`);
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
     * Enforces reserved DS_CONTRACTOR_PHONE protection and exact full-digit matching (never wildcard `.includes()`).
     */
    async deleteByPhoneIfExists(phone: string): Promise<boolean> {
        const targetDigits = phone.replace(/\D/g, '');
        if (targetDigits.length < 9) {
            throw new Error(`Refusing deleteByPhoneIfExists: invalid phone "${phone}" (< 9 digits).`);
        }
        const env = getEnv();
        const reservedPhone = process.env.DS_CONTRACTOR_PHONE || env.DS_CONTRACTOR_PHONE;
        if (reservedPhone && reservedPhone.replace(/\D/g, '') === targetDigits) {
            throw new Error(
                `SAFETY BLOCK: Refusing to delete reserved DS_CONTRACTOR_PHONE (***${targetDigits.slice(-4)}).`
            );
        }
        const ndPhone = process.env.DSB_CONTRACTOR_ND_PHONE || env.DSB_CONTRACTOR_ND_PHONE;
        if (ndPhone && ndPhone.replace(/\D/g, '') === targetDigits) {
            throw new Error(
                `SAFETY BLOCK: Refusing to delete protected DSB_CONTRACTOR_ND_PHONE (***${targetDigits.slice(-4)}).`
            );
        }

        const check = await this.checkPhone(phone);
        if (!check.exists) {
            return false;
        }
        let contractorId = check.contractor_id ?? null;
        if (!contractorId) {
            const search = await this.findByPhone(phone);
            const matched = search.results.find((c) => c.phone.replace(/\D/g, '') === targetDigits);
            contractorId = matched?.id ?? null;
        }
        if (!contractorId) {
            throw new Error(
                `Contractor ***${targetDigits.slice(-4)} exists according to check-phone, but exact ID could not be resolved`
            );
        }
        await this.deleteContractor(contractorId);
        return true;
    }

    /**
     * Ensures a contractor exists for the given phone+OTP: if not yet registered, creates it via CRM
     * with a valid leaf category and registers `deleteContractor(id)` in `CleanupRegistry` so tests
     * remain self-contained and leave zero test users behind.
     */
    async ensureContractorSession(
        phone: string,
        otp: string,
        cleanup: CleanupRegistry
    ): Promise<{ token: string; contractorId: string; created: boolean }> {
        const authApi = new ToworkAuthApi();
        const check = await this.checkPhone(phone);
        let created = false;
        let createdId: string | null = null;

        if (!check.exists) {
            const leafId = await this.getFirstLeafCategoryId();
            const { contractor: createdEntity } = await this.createViaCrm({
                phone,
                first_name: 'AQA',
                last_name: 'Test',
                city_desired: 'Київ',
                categories: [leafId],
            });
            created = true;
            createdId = createdEntity.id;
            cleanup.register(`delete temporary contractor ${createdEntity.id}`, async () => {
                await this.deleteContractor(createdEntity.id);
            });
        }

        const { token } = await authApi.loginContractorWithOtp(phone, otp);
        const profile = await authApi.getContractorProfile(token);
        return {
            token,
            contractorId: String(profile.id ?? createdId ?? check.contractor_id ?? ''),
            created,
        };
    }
}
