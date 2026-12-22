import { getEnv } from '@config/env.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    crmShiftQueueDetailSchema,
    crmShiftQueueListSchema,
    crmV1ShiftsListSchema,
    mobileShiftQueueListSchema,
    v1OrderDetailQueueShiftsSchema,
    v1ShiftQueueListSchema,
    type CrmShiftQueueDetail,
    type CrmShiftQueueItem,
    type CrmV1ShiftWithAccepted,
    type MobileShiftQueueItem,
    type V1OrderDetailQueueShifts,
    type V1ShiftQueueItem,
} from '@shared/api/ds/schemas/shiftQueue.schema.js';
import {
    HttpClient,
    maskSensitive,
    type HttpLogHook,
    type HttpQueryParamValue,
    type HttpResponse,
} from '@shared/api/httpClient.js';

export type ShiftQueueActor = 'contractor' | 'anon' | 'badJwt' | 'agent' | 'hr';

export interface ShiftQueueActorOptions {
    actor?: ShiftQueueActor;
    token?: string | null;
    query?: Record<string, HttpQueryParamValue>;
}

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

export class ShiftQueueApi {
    private readonly client: HttpClient;
    private readonly hrAuth: AuthManager;
    private readonly crmAuth: AuthManager;

    constructor(baseUrl?: string, onLog?: HttpLogHook, authOverrides?: ApiAuthOverrides) {
        const env = getEnv();
        const apiUrl = baseUrl || env.ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
        }
        const authApi = new ToworkAuthApi(apiUrl, onLog);
        this.client = new HttpClient(apiUrl, { onLog });
        this.hrAuth = authApi.createHrAuthManager(authOverrides?.hr);
        this.crmAuth = authApi.createRoleAuthManager('agent', authOverrides?.agent);
    }

    private async resolveHeaders(options: ShiftQueueActorOptions = {}): Promise<Record<string, string>> {
        const actor = options.actor ?? 'anon';
        if (actor === 'anon') {
            return {};
        }
        if (actor === 'badJwt') {
            return { Authorization: 'Bearer invalid.jwt.token' };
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

    async getV2OrderShiftsRaw(orderId: string, options: ShiftQueueActorOptions = {}): Promise<HttpResponse<unknown>> {
        const headers = await this.resolveHeaders(options);
        return this.client.get<unknown>(`/v2/orders/order/${orderId}/shifts/`, {
            headers,
            query: options.query,
        });
    }

    async getV2OrderShifts(orderId: string, options: ShiftQueueActorOptions = {}): Promise<MobileShiftQueueItem[]> {
        const res = await this.getV2OrderShiftsRaw(orderId, options);
        if (!res.ok) {
            throw new Error(
                `GET /v2/orders/order/${orderId}/shifts/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(mobileShiftQueueListSchema, res.data, `GET /v2/orders/order/${orderId}/shifts/`);
    }

    async getV1OrderShiftsRaw(orderId: string, options: ShiftQueueActorOptions = {}): Promise<HttpResponse<unknown>> {
        const headers = await this.resolveHeaders(options);
        return this.client.get<unknown>(`/v1/orders/order/${orderId}/shifts/`, {
            headers,
            query: options.query,
        });
    }

    async getV1OrderShifts(orderId: string, options: ShiftQueueActorOptions = {}): Promise<V1ShiftQueueItem[]> {
        const res = await this.getV1OrderShiftsRaw(orderId, options);
        if (!res.ok) {
            throw new Error(
                `GET /v1/orders/order/${orderId}/shifts/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(v1ShiftQueueListSchema, res.data, `GET /v1/orders/order/${orderId}/shifts/`);
    }

    async getV1OrderDetailRaw(orderId: string, options: ShiftQueueActorOptions = {}): Promise<HttpResponse<unknown>> {
        const headers = await this.resolveHeaders(options);
        return this.client.get<unknown>(`/v1/orders/order/${orderId}/`, {
            headers,
            query: options.query,
        });
    }

    async getV1OrderDetailShifts(
        orderId: string,
        options: ShiftQueueActorOptions = {}
    ): Promise<V1OrderDetailQueueShifts> {
        const res = await this.getV1OrderDetailRaw(orderId, options);
        if (!res.ok) {
            throw new Error(`GET /v1/orders/order/${orderId}/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(v1OrderDetailQueueShiftsSchema, res.data, `GET /v1/orders/order/${orderId}/`);
    }

    async applyToShiftsRaw(contractorToken: string, shiftIds: string[]): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>(
            '/v1/orders/contractor/shifts/apply/',
            { shifts: shiftIds },
            { headers: { Authorization: `Bearer ${contractorToken}` } }
        );
    }

    async getCrmV1OrderShiftsWithAccepted(
        orderId: string,
        options: ShiftQueueActorOptions = {}
    ): Promise<CrmV1ShiftWithAccepted[]> {
        const res = await this.getV1OrderShiftsRaw(orderId, { actor: 'agent', ...options });
        if (!res.ok) {
            throw new Error(
                `GET /v1/orders/order/${orderId}/shifts/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(crmV1ShiftsListSchema, res.data, `GET /v1/orders/order/${orderId}/shifts/`);
    }

    async getCrmShiftQueueRaw(orderId: string, options: ShiftQueueActorOptions = {}): Promise<HttpResponse<unknown>> {
        const headers = await this.resolveHeaders({ actor: 'agent', ...options });
        return this.client.get<unknown>(`/v1/orders/order/${orderId}/shift-queue/`, {
            headers,
            query: options.query,
        });
    }

    async getCrmShiftQueue(
        orderId: string,
        options: ShiftQueueActorOptions = { actor: 'agent' }
    ): Promise<CrmShiftQueueItem[]> {
        const res = await this.getCrmShiftQueueRaw(orderId, options);
        if (!res.ok) {
            throw new Error(
                `GET /v1/orders/order/${orderId}/shift-queue/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(crmShiftQueueListSchema, res.data, `GET /v1/orders/order/${orderId}/shift-queue/`);
    }

    async getCrmShiftQueueDetailRaw(
        orderId: string,
        shiftId: string,
        options: ShiftQueueActorOptions = {}
    ): Promise<HttpResponse<unknown>> {
        const headers = await this.resolveHeaders({ actor: 'agent', ...options });
        return this.client.get<unknown>(`/v1/orders/order/${orderId}/shift-queue/${shiftId}/`, {
            headers,
            query: options.query,
        });
    }

    async getCrmShiftQueueDetail(
        orderId: string,
        shiftId: string,
        options: ShiftQueueActorOptions = { actor: 'agent' }
    ): Promise<CrmShiftQueueDetail> {
        const res = await this.getCrmShiftQueueDetailRaw(orderId, shiftId, options);
        if (!res.ok) {
            throw new Error(
                `GET /v1/orders/order/${orderId}/shift-queue/${shiftId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            crmShiftQueueDetailSchema,
            res.data,
            `GET /v1/orders/order/${orderId}/shift-queue/${shiftId}/`
        );
    }
}
