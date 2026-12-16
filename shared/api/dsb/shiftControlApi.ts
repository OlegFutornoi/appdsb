import { expect } from '@playwright/test';
import { getEnv } from '@config/env.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    shiftControlCitiesSchema,
    shiftControlDetailSchema,
    shiftControlOrdersPageSchema,
    type ShiftControlDetail,
    type ShiftControlOrder,
    type ShiftControlOrdersPage,
} from '@shared/api/dsb/schemas/shiftControl.schema.js';
import {
    HttpClient,
    maskSensitive,
    type HttpLogHook,
    type HttpMethod,
    type HttpQueryParamValue,
    type HttpResponse,
} from '@shared/api/httpClient.js';

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

export type ShiftControlActor = 'tenantAdmin' | 'agent' | 'hr' | 'contractor' | 'anon' | 'invalidJwt';

export interface ShiftControlOrdersQuery {
    limit?: number;
    offset?: number;
    tab?: 'all_active' | 'archive' | string;
    not_worked?: boolean | string;
    confirmation?: 'pending' | 'overdue' | string;
    created_at_from?: string;
    created_at_to?: string;
    client?: string;
    city?: string;
    contractor_shift_status_exclude?: string;
}

export interface ConfirmShiftStatusPayload {
    status: 'agreed' | 'compliance' | string;
    new_time?: string | null;
    date_start?: string;
    date_end?: string;
    break_time?: string;
    [key: string]: unknown;
}

/**
 * Typed DSB Shift Control API client supporting Tenant Admin, Agent, HR, Contractor, and unauthenticated probes.
 */
export class ShiftControlApi {
    private readonly client: HttpClient;
    private readonly authApi: ToworkAuthApi;
    private readonly tenantAdminAuth: AuthManager;
    private readonly agentAuth: AuthManager;
    private readonly hrAuth: AuthManager;
    private readonly contractorCredentials: { phone: string; otp: string };
    private cachedContractorToken: string | null = null;

    constructor(baseUrl?: string, onLog?: HttpLogHook, authOverrides?: ApiAuthOverrides) {
        const env = getEnv();
        const apiUrl = baseUrl || env.DSB_ADMIN_API_URL || env.ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error(`Missing DSB_ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
        }
        const adminEmail = env.DSB_FORA_ADMIN_EMAIL;
        const adminPassword = env.DSB_FORA_ADMIN_PASSWORD;
        const agentEmail = authOverrides?.agent?.email || env.DSB_FORA_AGENT_EMAIL;
        const agentPassword = authOverrides?.agent?.password || env.DSB_FORA_AGENT_PASSWORD;
        const hrPhone = authOverrides?.hr?.phone || env.DSB_FORA_HR_PHONE;
        const hrOtp = authOverrides?.hr?.otp || env.DSB_FORA_HR_OTP;
        const contractorPhone = env.DSB_CONTRACTOR_1_PHONE;
        const contractorOtp = env.DSB_CONTRACTOR_1_OTP;

        if (!adminEmail || !adminPassword) {
            throw new Error(`Missing DSB_FORA_ADMIN_EMAIL or DSB_FORA_ADMIN_PASSWORD for TEST_ENV=${env.TEST_ENV}`);
        }
        if (!agentEmail || !agentPassword) {
            throw new Error(`Missing DSB_FORA_AGENT_EMAIL or DSB_FORA_AGENT_PASSWORD for TEST_ENV=${env.TEST_ENV}`);
        }
        if (!hrPhone || !hrOtp) {
            throw new Error(`Missing DSB_FORA_HR_PHONE or DSB_FORA_HR_OTP for TEST_ENV=${env.TEST_ENV}`);
        }
        if (!contractorPhone || !contractorOtp) {
            throw new Error(`Missing DSB_CONTRACTOR_1_PHONE or DSB_CONTRACTOR_1_OTP for TEST_ENV=${env.TEST_ENV}`);
        }

        this.client = new HttpClient(apiUrl, { onLog });
        this.authApi = new ToworkAuthApi(apiUrl, onLog);
        this.tenantAdminAuth = this.authApi.createRoleAuthManager('agent', {
            email: adminEmail,
            password: adminPassword,
        });
        this.agentAuth = this.authApi.createRoleAuthManager('agent', {
            email: agentEmail,
            password: agentPassword,
        });
        this.hrAuth = this.authApi.createHrAuthManager({ phone: hrPhone, otp: hrOtp });
        this.contractorCredentials = { phone: contractorPhone, otp: contractorOtp };
    }

    async getActorHeaders(actor: ShiftControlActor): Promise<Record<string, string>> {
        if (actor === 'anon') return {};
        if (actor === 'invalidJwt') return { Authorization: 'Bearer invalid.jwt.token' };
        if (actor === 'tenantAdmin') return this.tenantAdminAuth.getAuthHeader();
        if (actor === 'agent') return this.agentAuth.getAuthHeader();
        if (actor === 'hr') return this.hrAuth.getAuthHeader();
        if (!this.cachedContractorToken) {
            const auth = await this.authApi.loginContractorWithOtp(
                this.contractorCredentials.phone,
                this.contractorCredentials.otp
            );
            this.cachedContractorToken = auth.token;
        }
        return { Authorization: `Bearer ${this.cachedContractorToken}` };
    }

    async listOrdersRaw(
        query: ShiftControlOrdersQuery = {},
        options: { actor?: ShiftControlActor; headers?: Record<string, string> } = {}
    ): Promise<HttpResponse<unknown>> {
        const actorHeaders = await this.getActorHeaders(options.actor ?? 'tenantAdmin');
        return this.client.get<unknown>('/v1/users/agent/orders/', {
            headers: { ...actorHeaders, ...options.headers },
            query: query as Record<string, HttpQueryParamValue>,
        });
    }

    async listOrders(
        query: ShiftControlOrdersQuery = {},
        actor: ShiftControlActor = 'tenantAdmin'
    ): Promise<ShiftControlOrdersPage> {
        const res = await this.listOrdersRaw(query, { actor });
        if (!res.ok) {
            throw new Error(`GET /v1/users/agent/orders/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(shiftControlOrdersPageSchema, res.data, 'GET /v1/users/agent/orders/');
    }

    async findOrderInList(
        orderId: string,
        query: ShiftControlOrdersQuery = {},
        actor: ShiftControlActor = 'tenantAdmin'
    ): Promise<ShiftControlOrder | undefined> {
        const page = await this.listOrders({ limit: 100, ...query }, actor);
        return page.results.find((o) => o.id === orderId);
    }

    async listCitiesRaw(actor: ShiftControlActor = 'tenantAdmin'): Promise<HttpResponse<unknown>> {
        const headers = await this.getActorHeaders(actor);
        return this.client.get<unknown>('/v1/users/agent/orders/cities/', { headers });
    }

    async listCities(actor: ShiftControlActor = 'tenantAdmin'): Promise<string[]> {
        const res = await this.listCitiesRaw(actor);
        if (!res.ok) {
            throw new Error(`GET /v1/users/agent/orders/cities/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(shiftControlCitiesSchema, res.data, 'GET /v1/users/agent/orders/cities/');
    }

    async getShiftDetailRaw(
        contractorShiftId: string,
        options: { actor?: ShiftControlActor; headers?: Record<string, string> } = {}
    ): Promise<HttpResponse<unknown>> {
        const actorHeaders = await this.getActorHeaders(options.actor ?? 'tenantAdmin');
        return this.client.get<unknown>(`/v1/users/agent/orders/contractor-shift/${contractorShiftId}/`, {
            headers: { ...actorHeaders, ...options.headers },
        });
    }

    async getShiftDetail(
        contractorShiftId: string,
        actor: ShiftControlActor = 'tenantAdmin'
    ): Promise<ShiftControlDetail> {
        const res = await this.getShiftDetailRaw(contractorShiftId, { actor });
        if (!res.ok) {
            throw new Error(
                `GET /v1/users/agent/orders/contractor-shift/${contractorShiftId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            shiftControlDetailSchema,
            res.data,
            `GET /v1/users/agent/orders/contractor-shift/${contractorShiftId}/`
        );
    }

    async confirmShiftRaw(
        contractorShiftId: string,
        body: ConfirmShiftStatusPayload,
        options: { actor?: ShiftControlActor; headers?: Record<string, string> } = {}
    ): Promise<HttpResponse<unknown>> {
        const actorHeaders = await this.getActorHeaders(options.actor ?? 'tenantAdmin');
        return this.client.post<unknown>(`/v1/users/agent/orders/contractor-shift/${contractorShiftId}/status/`, body, {
            headers: { ...actorHeaders, ...options.headers },
        });
    }

    async confirmShift(
        contractorShiftId: string,
        body: ConfirmShiftStatusPayload,
        actor: ShiftControlActor = 'tenantAdmin'
    ): Promise<ShiftControlDetail> {
        const res = await this.confirmShiftRaw(contractorShiftId, body, { actor });
        if (!res.ok) {
            throw new Error(
                `POST /v1/users/agent/orders/contractor-shift/${contractorShiftId}/status/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            shiftControlDetailSchema,
            res.data,
            `POST /v1/users/agent/orders/contractor-shift/${contractorShiftId}/status/`
        );
    }

    async probeRaw(
        method: HttpMethod,
        endpoint: string,
        options: { actor?: ShiftControlActor; body?: unknown; headers?: Record<string, string> } = {}
    ): Promise<HttpResponse<unknown>> {
        const actorHeaders = await this.getActorHeaders(options.actor ?? 'tenantAdmin');
        return this.client.request<unknown>(endpoint, {
            method,
            body: options.body,
            headers: { ...actorHeaders, ...options.headers },
        });
    }
}

/**
 * Verifies that all returned orders belong strictly to the expected active tenant / client scope
 * and contain zero foreign tenant identifiers.
 */
export function assertOrdersScopedToTenant(
    orders: ShiftControlOrder[],
    allowedClientIds: ReadonlySet<string>,
    context: string
): void {
    for (const order of orders) {
        expect(
            allowedClientIds.has(order.client.id),
            `${context}: order ${order.id} leaked foreign client ${order.client.id} (${order.client.name})`
        ).toBe(true);
    }
}
