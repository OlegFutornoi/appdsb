import { getEnv } from '@config/env.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    createOrderInviteResponseSchema,
    crmOrderInviteListSchema,
    mobileInviteActionResponseSchema,
    mobileInviteDetailSchema,
    mobileInvitedOrdersListSchema,
    mobileInviteShiftsListSchema,
    mobileInvitesPageSchema,
    type CreateOrderInviteResponse,
    type CrmOrderInvite,
    type MobileInviteActionResponse,
    type MobileInviteDetail,
    type MobileInvitedOrderItem,
    type MobileInviteShift,
    type MobileInvitesPage,
} from '@shared/api/common/schemas/invite.schema.js';
import {
    HttpClient,
    maskSensitive,
    type HttpLogHook,
    type HttpMethod,
    type HttpResponse,
} from '@shared/api/httpClient.js';

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

export interface InviteProbeOptions {
    method?: HttpMethod;
    body?: unknown;
    query?: Record<string, string | number | boolean | undefined>;
    token?: string;
    role?: 'agent' | 'none';
}

export class InvitesApi {
    private readonly client: HttpClient;
    private readonly crmAuth: AuthManager;

    constructor(baseUrl?: string, onLog?: HttpLogHook, authOverrides?: ApiAuthOverrides) {
        const env = getEnv();
        const apiUrl = baseUrl || env.ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
        }
        const authApi = new ToworkAuthApi(apiUrl, onLog);
        this.client = new HttpClient(apiUrl, { onLog });
        this.crmAuth = authApi.createRoleAuthManager('agent', authOverrides?.agent);
    }

    async createInviteAsCrm(orderId: string, contractorId: string): Promise<CreateOrderInviteResponse> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.post<unknown>(
            `/v1/orders/order/${orderId}/invites/`,
            { contractor_id: contractorId },
            { headers }
        );
        if (res.status !== 202 && !res.ok) {
            throw new Error(
                `POST /v1/orders/order/${orderId}/invites/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(createOrderInviteResponseSchema, res.data, `POST /v1/orders/order/${orderId}/invites/`);
    }

    async listOrderInvitesAsCrm(orderId: string): Promise<CrmOrderInvite[]> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.get<unknown>(`/v1/orders/order/${orderId}/invites/`, { headers });
        if (!res.ok) {
            throw new Error(
                `GET /v1/orders/order/${orderId}/invites/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(crmOrderInviteListSchema, res.data, `GET /v1/orders/order/${orderId}/invites/`);
    }

    async listMobileInvites(
        contractorToken: string,
        query?: Record<string, string | number | boolean | undefined>
    ): Promise<MobileInvitesPage> {
        const res = await this.client.get<unknown>('/v1/mobile/invites/', {
            headers: { Authorization: `Bearer ${contractorToken}` },
            query,
        });
        if (!res.ok) {
            throw new Error(`GET /v1/mobile/invites/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(mobileInvitesPageSchema, res.data, 'GET /v1/mobile/invites/');
    }

    async listMobileInviteOrders(contractorToken: string): Promise<MobileInvitedOrderItem[]> {
        const res = await this.client.get<unknown>('/v1/mobile/invites/orders/', {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
        if (!res.ok) {
            throw new Error(`GET /v1/mobile/invites/orders/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(mobileInvitedOrdersListSchema, res.data, 'GET /v1/mobile/invites/orders/');
    }

    async getMobileInviteDetail(contractorToken: string, inviteId: string): Promise<MobileInviteDetail> {
        const res = await this.client.get<unknown>(`/v1/mobile/invites/${inviteId}/`, {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
        if (!res.ok) {
            throw new Error(`GET /v1/mobile/invites/${inviteId}/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(mobileInviteDetailSchema, res.data, `GET /v1/mobile/invites/${inviteId}/`);
    }

    async listMobileInviteShifts(
        contractorToken: string,
        inviteId: string,
        options?: { includePast?: boolean; dateStart?: string; dateEnd?: string }
    ): Promise<MobileInviteShift[]> {
        const query: Record<string, string | boolean | undefined> = {};
        if (options?.includePast !== undefined) {
            query.include_past = options.includePast;
        }
        if (options?.dateStart !== undefined) {
            query.date_start = options.dateStart;
        }
        if (options?.dateEnd !== undefined) {
            query.date_end = options.dateEnd;
        }
        const hasQuery = Object.keys(query).length > 0;
        const res = await this.client.get<unknown>(`/v1/mobile/invites/${inviteId}/shifts/`, {
            headers: { Authorization: `Bearer ${contractorToken}` },
            query: hasQuery ? query : undefined,
        });
        if (!res.ok) {
            throw new Error(
                `GET /v1/mobile/invites/${inviteId}/shifts/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(mobileInviteShiftsListSchema, res.data, `GET /v1/mobile/invites/${inviteId}/shifts/`);
    }

    async confirmInviteAsContractor(
        contractorToken: string,
        inviteId: string,
        shiftIds?: string[]
    ): Promise<MobileInviteActionResponse> {
        const body: Record<string, unknown> = { action: 'confirm' };
        if (shiftIds !== undefined) {
            body.shift_ids = shiftIds;
        }
        const res = await this.client.patch<unknown>(`/v1/mobile/invites/${inviteId}/`, body, {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
        if (!res.ok) {
            throw new Error(
                `PATCH /v1/mobile/invites/${inviteId}/ (confirm) failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            mobileInviteActionResponseSchema,
            res.data,
            `PATCH /v1/mobile/invites/${inviteId}/ (confirm)`
        );
    }

    async rejectInviteAsContractor(
        contractorToken: string,
        inviteId: string,
        rejectReason?: string
    ): Promise<MobileInviteActionResponse> {
        const body: Record<string, unknown> = { action: 'reject' };
        if (rejectReason !== undefined) {
            body.reject_reason = rejectReason;
        }
        const res = await this.client.patch<unknown>(`/v1/mobile/invites/${inviteId}/`, body, {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
        if (!res.ok) {
            throw new Error(
                `PATCH /v1/mobile/invites/${inviteId}/ (reject) failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            mobileInviteActionResponseSchema,
            res.data,
            `PATCH /v1/mobile/invites/${inviteId}/ (reject)`
        );
    }

    async probeRaw(endpoint: string, options: InviteProbeOptions = {}): Promise<HttpResponse<unknown>> {
        let headers: Record<string, string> | undefined;
        if (options.token) {
            headers = { Authorization: `Bearer ${options.token}` };
        } else if (options.role === 'agent') {
            headers = await this.crmAuth.getAuthHeader();
        }
        return this.client.request<unknown>(endpoint, {
            method: options.method ?? 'GET',
            body: options.body,
            query: options.query,
            headers,
        });
    }
}
