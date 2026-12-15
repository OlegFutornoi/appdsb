import { getEnv } from '@config/env.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { HttpClient, maskSensitive, type HttpLogHook, type HttpResponse } from '@shared/api/httpClient.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { openOrdersResponseSchema, type OpenOrderItem } from '@shared/api/common/schemas/order.schema.js';
import {
    applyShiftResponseSchema,
    contractorShiftDetailSchema,
    crmApplyRequestsListSchema,
    dismissApplyRequestResponseSchema,
    hrShiftStatusResponseSchema,
    shiftRefuseReasonsResponseSchema,
    shiftTransitResponseSchema,
    type ContractorShiftDetail,
    type CrmApplyRequestGroup,
    type DismissApplyRequestResponse,
    type HrShiftStatusResponse,
    type ShiftRefuseReason,
    type ShiftTransitResponse,
} from '@shared/api/common/schemas/shift.schema.js';

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

export class ShiftsApi {
    private readonly client: HttpClient;
    private readonly hrAuth: AuthManager;
    private readonly crmAuth: AuthManager;

    constructor(baseUrl?: string, onLog?: HttpLogHook, authOverrides?: ApiAuthOverrides) {
        const apiUrl = baseUrl || getEnv().ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${getEnv().TEST_ENV}`);
        }
        const authApi = new ToworkAuthApi(apiUrl, onLog);
        this.client = new HttpClient(apiUrl, { onLog });
        this.hrAuth = authApi.createHrAuthManager(authOverrides?.hr);
        this.crmAuth = authApi.createRoleAuthManager('agent', authOverrides?.agent);
    }

    async listOpenFeed(
        contractorToken: string,
        query?: Record<string, string | number | boolean>
    ): Promise<OpenOrderItem[]> {
        const res = await this.client.get<unknown>('/v2/orders/order/open/', {
            headers: { Authorization: `Bearer ${contractorToken}` },
            query: { limit: 100, ...query },
        });
        if (!res.ok) {
            throw new Error(`GET /v2/orders/order/open/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        const parsed = assertSchema(openOrdersResponseSchema, res.data, 'GET /v2/orders/order/open/');
        return Array.isArray(parsed) ? parsed : parsed.results;
    }

    async probeOpenFeedRaw(
        contractorToken: string | null,
        query?: Record<string, string | number | boolean>
    ): Promise<HttpResponse<unknown>> {
        const headers = contractorToken ? { Authorization: `Bearer ${contractorToken}` } : undefined;
        return this.client.get<unknown>('/v2/orders/order/open/', { headers, query });
    }

    async isOrderVisibleInOpenFeed(contractorToken: string, orderId: string): Promise<boolean> {
        const items = await this.listOpenFeed(contractorToken, { limit: 100 });
        return items.some((o) => o.id === orderId);
    }

    async applyToShiftsWithAnalytics(
        contractorToken: string,
        shiftIds: string[],
        options?: {
            jdpId?: string;
            installId?: string;
            sessionId?: string;
            appVersion?: string;
            osType?: 'ios' | 'android';
        }
    ): Promise<{
        status: number;
        detail: string[];
        applies: Array<{ shift_id: string; apply_id: string }>;
    }> {
        const headers: Record<string, string> = {
            Authorization: `Bearer ${contractorToken}`,
        };
        if (options?.installId) headers['X-Install-ID'] = options.installId;
        if (options?.sessionId) headers['X-Session-ID'] = options.sessionId;
        if (options?.appVersion) headers['X-App-Version'] = options.appVersion;
        if (options?.osType) headers['X-OS-Type'] = options.osType;

        const body: Record<string, unknown> = { shifts: shiftIds };
        if (options?.jdpId) body.jdp_id = options.jdpId;

        const res = await this.client.post<unknown>('/v1/orders/contractor/shifts/apply/', body, { headers });
        if (!res.ok) {
            throw new Error(
                `POST /v1/orders/contractor/shifts/apply/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        const parsed = assertSchema(applyShiftResponseSchema, res.data, 'POST /v1/orders/contractor/shifts/apply/');
        return {
            status: res.status,
            detail: Array.isArray(parsed.detail) ? parsed.detail : [],
            applies: Array.isArray(parsed.applies) ? parsed.applies : [],
        };
    }

    async applyToShiftAsContractor(contractorToken: string, shiftId: string, orderId?: string): Promise<string> {
        const res = await this.client.post<unknown>(
            '/v1/orders/contractor/shifts/apply/',
            { shifts: [shiftId] },
            { headers: { Authorization: `Bearer ${contractorToken}` } }
        );
        if (!res.ok) {
            throw new Error(
                `POST /v1/orders/contractor/shifts/apply/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        const parsed = assertSchema(applyShiftResponseSchema, res.data, 'POST /v1/orders/contractor/shifts/apply/');
        if (Array.isArray(parsed.applies)) {
            const applies = parsed.applies as Array<{ shift_id: string; apply_id: string }>;
            const applyId = applies.find((a) => a.shift_id === shiftId)?.apply_id ?? applies[0]?.apply_id;
            if (!applyId) {
                throw new Error(`Apply succeeded but apply_id not returned for shift ${shiftId}`);
            }
            return applyId;
        }
        // DSB returns { detail: ["<uuid>"] } (may be order shift UUID or contractor shift UUID)
        const detailIds = parsed.detail as string[];
        const returnedId = detailIds[0];
        if (returnedId !== shiftId) {
            return returnedId;
        }
        if (orderId) {
            const matched = await this.findContractorShiftForOrder(contractorToken, orderId);
            if (matched?.id) {
                return matched.id;
            }
        }
        throw new Error(`Apply succeeded for shift ${shiftId} but contractor shift ID could not be resolved`);
    }

    async getContractorShiftDetail(contractorToken: string, contractorShiftId: string): Promise<ContractorShiftDetail> {
        const res = await this.client.get<unknown>(`/v1/orders/contractor/shifts/${contractorShiftId}/`, {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
        if (!res.ok) {
            throw new Error(
                `GET /v1/orders/contractor/shifts/${contractorShiftId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            contractorShiftDetailSchema,
            res.data,
            `GET /v1/orders/contractor/shifts/${contractorShiftId}/`
        );
    }

    async listMyShiftsForOrder(contractorToken: string, orderId: string): Promise<ContractorShiftDetail[]> {
        const res = await this.client.get<unknown>('/v1/orders/contractor/shifts/my/', {
            headers: { Authorization: `Bearer ${contractorToken}` },
            query: { orders: orderId, limit: 50 },
        });
        if (!res.ok) {
            throw new Error(`GET /v1/orders/contractor/shifts/my/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        const raw = res.data as { results?: unknown[] } | unknown[];
        const list = Array.isArray(raw) ? raw : raw?.results || [];
        const matches: ContractorShiftDetail[] = [];
        for (const item of list) {
            const parsed = assertSchema(contractorShiftDetailSchema, item, 'GET /v1/orders/contractor/shifts/my/');
            const itemOrderId = typeof parsed.order === 'string' ? parsed.order : parsed.order?.id;
            if (itemOrderId === orderId) {
                matches.push(parsed);
            }
        }
        return matches;
    }

    async findContractorShiftForOrder(contractorToken: string, orderId: string): Promise<ContractorShiftDetail | null> {
        const matches = await this.listMyShiftsForOrder(contractorToken, orderId);
        return matches[0] ?? null;
    }

    async confirmSecurityCheckAsCrm(contractorShiftId: string): Promise<void> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.post<unknown>(
            `/v1/orders/contractor-shifts/${contractorShiftId}/confirm-security-check/`,
            {},
            { headers }
        );
        if (!res.ok) {
            throw new Error(
                `POST /v1/orders/contractor-shifts/${contractorShiftId}/confirm-security-check/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
    }

    async rejectSecurityCheckAsCrm(contractorShiftId: string): Promise<void> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.post<unknown>(
            `/v1/orders/contractor-shifts/${contractorShiftId}/reject-security-check/`,
            {},
            { headers }
        );
        if (!res.ok) {
            throw new Error(
                `POST /v1/orders/contractor-shifts/${contractorShiftId}/reject-security-check/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
    }

    async probeSecurityCheckActionRaw(
        contractorShiftId: string,
        action: string,
        options: { actor: 'anon' | 'badJwt' | 'contractor' | 'hr' | 'agent'; token?: string; body?: unknown } = {
            actor: 'agent',
        }
    ): Promise<HttpResponse<unknown>> {
        let headers: Record<string, string> = {};
        if (options.actor === 'badJwt') {
            headers = { Authorization: 'Bearer invalid.jwt.token' };
        } else if (options.actor === 'contractor') {
            if (!options.token) {
                throw new Error('probeSecurityCheckActionRaw: token is required when actor="contractor"');
            }
            headers = { Authorization: `Bearer ${options.token}` };
        } else if (options.actor === 'hr') {
            headers = await this.hrAuth.getAuthHeader();
        } else if (options.actor === 'agent') {
            headers = await this.crmAuth.getAuthHeader();
        }
        return this.client.post<unknown>(
            `/v1/orders/contractor-shifts/${contractorShiftId}/${action}-security-check/`,
            options.body ?? {},
            { headers }
        );
    }

    async assignContractorShiftRaw(
        contractorId: string,
        contractorShiftId: string,
        actor: { role: 'hr' | 'agent' } | { token: string } = { role: 'agent' }
    ): Promise<HttpResponse<unknown>> {
        let headers: Record<string, string>;
        if ('token' in actor) {
            headers = { Authorization: `Bearer ${actor.token}` };
        } else if (actor.role === 'agent') {
            headers = await this.crmAuth.getAuthHeader();
        } else {
            headers = await this.hrAuth.getAuthHeader();
        }
        return this.client.patch<unknown>(
            `/v1/orders/open-shift/${contractorId}/open/`,
            { assign: [contractorShiftId], refuse: [] },
            { headers }
        );
    }

    /**
     * Checks shift status after apply; if it landed in security_check (fresh unsigned contractor),
     * automatically confirms via CRM moderator and returns the updated shift detail + flag.
     */
    async resolveSecurityCheckIfNeeded(
        contractorToken: string,
        contractorShiftId: string
    ): Promise<{ detail: ContractorShiftDetail; requiredSecurityCheck: boolean }> {
        const initial = await this.getContractorShiftDetail(contractorToken, contractorShiftId);
        if (initial.status !== 'security_check') {
            return { detail: initial, requiredSecurityCheck: false };
        }
        await this.confirmSecurityCheckAsCrm(contractorShiftId);
        const updated = await this.getContractorShiftDetail(contractorToken, contractorShiftId);
        return { detail: updated, requiredSecurityCheck: true };
    }

    async assignContractorShiftAsHr(contractorId: string, contractorShiftId: string): Promise<void> {
        const headers = await this.hrAuth.getAuthHeader();
        const res = await this.client.patch<unknown>(
            `/v1/orders/open-shift/${contractorId}/open/`,
            { assign: [contractorShiftId], refuse: [] },
            { headers }
        );
        if (!res.ok) {
            throw new Error(
                `PATCH /v1/orders/open-shift/${contractorId}/open/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
    }

    async listShiftRefuseReasons(tokenOverride?: string): Promise<ShiftRefuseReason[]> {
        const headers = tokenOverride
            ? { Authorization: `Bearer ${tokenOverride}` }
            : await this.hrAuth.getAuthHeader();
        const res = await this.client.get<unknown>('/v1/orders/shift-refuse-reasons/', { headers });
        if (!res.ok) {
            throw new Error(`GET /v1/orders/shift-refuse-reasons/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        const parsed = assertSchema(shiftRefuseReasonsResponseSchema, res.data, 'GET /v1/orders/shift-refuse-reasons/');
        return Array.isArray(parsed) ? parsed : parsed.results;
    }

    async getFirstActiveRefuseReasonId(tokenOverride?: string): Promise<string> {
        const reasons = await this.listShiftRefuseReasons(tokenOverride);
        const picked = reasons.find((r) => r.is_active && !r.is_system);
        if (!picked) {
            throw new Error('No active non-system shift refuse reason found in GET /v1/orders/shift-refuse-reasons/');
        }
        return picked.id;
    }

    async refuseContractorShift(
        contractorId: string,
        contractorShiftId: string,
        refuseReasonId: string,
        actor: { role: 'hr' | 'agent' } | { token: string } = { role: 'hr' }
    ): Promise<void> {
        let headers: Record<string, string>;
        if ('token' in actor) {
            headers = { Authorization: `Bearer ${actor.token}` };
        } else if (actor.role === 'agent') {
            headers = await this.crmAuth.getAuthHeader();
        } else {
            headers = await this.hrAuth.getAuthHeader();
        }
        const res = await this.client.patch<unknown>(
            `/v1/orders/open-shift/${contractorId}/open/`,
            { refuse: [contractorShiftId], refuse_reason_id: refuseReasonId },
            { headers }
        );
        if (!res.ok) {
            throw new Error(
                `PATCH /v1/orders/open-shift/${contractorId}/open/ (refuse) failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
    }

    async getFirstPauseReasonId(contractorToken: string): Promise<string> {
        const res = await this.client.get<unknown>('/v1/orders/pause-reason/', {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
        if (!res.ok) {
            throw new Error(`GET /v1/orders/pause-reason/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        const raw = res.data as { results?: Array<{ id?: string }> } | Array<{ id?: string }>;
        const list = Array.isArray(raw) ? raw : (raw?.results ?? []);
        const firstId = list.find((item) => typeof item?.id === 'string' && item.id.length > 0)?.id;
        if (!firstId) {
            throw new Error('No pause reason found in GET /v1/orders/pause-reason/');
        }
        return firstId;
    }

    async transitShiftAsContractorRaw(
        contractorToken: string,
        contractorShiftId: string,
        trigger: 'start' | 'pause' | 'resume' | 'stop' | 'report' | 'reject',
        options?: { reasonId?: string }
    ): Promise<HttpResponse<unknown>> {
        const body: Record<string, unknown> = { trigger };
        if (trigger === 'pause') {
            body.reason_id = options?.reasonId ?? (await this.getFirstPauseReasonId(contractorToken));
        }
        return this.client.post<unknown>(`/v1/orders/contractor/shifts/${contractorShiftId}/transit/`, body, {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
    }

    async transitShiftAsContractor(
        contractorToken: string,
        contractorShiftId: string,
        trigger: 'start' | 'pause' | 'resume' | 'stop' | 'report' | 'reject',
        options?: { reasonId?: string }
    ): Promise<ShiftTransitResponse> {
        const res = await this.transitShiftAsContractorRaw(contractorToken, contractorShiftId, trigger, options);
        if (!res.ok) {
            throw new Error(
                `POST /v1/orders/contractor/shifts/${contractorShiftId}/transit/ (${trigger}) failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            shiftTransitResponseSchema,
            res.data,
            `POST /v1/orders/contractor/shifts/${contractorShiftId}/transit/`
        );
    }

    async rateShiftAsHr(
        contractorShiftId: string,
        controlRating: number,
        controlComment = ''
    ): Promise<HrShiftStatusResponse> {
        const headers = await this.hrAuth.getAuthHeader();
        const res = await this.client.post<unknown>(
            `/v1/users/contact-person/orders/contractor-shift/${contractorShiftId}/rate/`,
            { control_rating: controlRating, control_comment: controlComment },
            { headers }
        );
        if (!res.ok) {
            throw new Error(
                `POST /v1/users/contact-person/orders/contractor-shift/${contractorShiftId}/rate/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            hrShiftStatusResponseSchema,
            res.data,
            `POST /v1/users/contact-person/orders/contractor-shift/${contractorShiftId}/rate/`
        );
    }

    async rateShiftViaShiftRatingAsHrRaw(
        contractorShiftId: string,
        controlRating: number,
        controlComment = ''
    ): Promise<HttpResponse<unknown>> {
        const headers = await this.hrAuth.getAuthHeader();
        return this.client.post<unknown>(
            `/v1/users/contact-person/shift-rating/contractor-shift/${contractorShiftId}/rate/`,
            { control_rating: controlRating, control_comment: controlComment },
            { headers }
        );
    }

    async probeShiftRatingRaw(
        contractorShiftId: string,
        body: Record<string, unknown>,
        options?: {
            auth?: 'hr' | 'agent' | 'none' | 'invalid' | 'token';
            token?: string;
        }
    ): Promise<HttpResponse<unknown>> {
        const authMode = options?.auth ?? 'hr';
        let headers: Record<string, string> | undefined;
        if (authMode === 'hr') {
            headers = await this.hrAuth.getAuthHeader();
        } else if (authMode === 'agent') {
            headers = await this.crmAuth.getAuthHeader();
        } else if (authMode === 'invalid') {
            headers = { Authorization: 'Bearer invalid.jwt.token' };
        } else if (authMode === 'token' && options?.token) {
            headers = { Authorization: `Bearer ${options.token}` };
        }
        return this.client.post<unknown>(
            `/v1/users/contact-person/shift-rating/contractor-shift/${contractorShiftId}/rate/`,
            body,
            { headers }
        );
    }

    async rateShiftViaOrdersAsHrRaw(
        contractorShiftId: string,
        body: Record<string, unknown>
    ): Promise<HttpResponse<unknown>> {
        const headers = await this.hrAuth.getAuthHeader();
        return this.client.post<unknown>(
            `/v1/users/contact-person/orders/contractor-shift/${contractorShiftId}/rate/`,
            body,
            { headers }
        );
    }

    async rateShiftViaShiftRatingAsHr(
        contractorShiftId: string,
        controlRating: number,
        controlComment = ''
    ): Promise<HrShiftStatusResponse> {
        const res = await this.rateShiftViaShiftRatingAsHrRaw(contractorShiftId, controlRating, controlComment);
        if (!res.ok) {
            throw new Error(
                `POST /v1/users/contact-person/shift-rating/contractor-shift/${contractorShiftId}/rate/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            hrShiftStatusResponseSchema,
            res.data,
            `POST /v1/users/contact-person/shift-rating/contractor-shift/${contractorShiftId}/rate/`
        );
    }

    async confirmShiftAsHr(
        contractorShiftId: string,
        status: 'agreed' | 'compliance' = 'agreed',
        newTime?: string
    ): Promise<HrShiftStatusResponse> {
        const res = await this.confirmShiftAsHrRaw(contractorShiftId, status, newTime);
        if (!res.ok) {
            throw new Error(
                `POST /v1/users/contact-person/orders/contractor-shift/${contractorShiftId}/status/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            hrShiftStatusResponseSchema,
            res.data,
            `POST /v1/users/contact-person/orders/contractor-shift/${contractorShiftId}/status/`
        );
    }

    async confirmShiftAsHrRaw(
        contractorShiftId: string,
        status: 'agreed' | 'compliance' = 'agreed',
        newTime?: string
    ): Promise<HttpResponse<unknown>> {
        const headers = await this.hrAuth.getAuthHeader();
        const body: Record<string, unknown> = { status };
        if (newTime) {
            body.new_time = newTime;
        }
        return this.client.post<unknown>(
            `/v1/users/contact-person/orders/contractor-shift/${contractorShiftId}/status/`,
            body,
            { headers }
        );
    }

    async withdrawShiftRaw(
        contractorToken: string,
        contractorShiftId: string,
        body: Record<string, unknown>
    ): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>(`/v1/orders/contractor/shifts/${contractorShiftId}/withdraw/`, body, {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
    }

    async withdrawShiftAsContractor(
        contractorToken: string,
        contractorShiftId: string,
        reasonId: string
    ): Promise<ContractorShiftDetail> {
        const res = await this.withdrawShiftRaw(contractorToken, contractorShiftId, { reason_id: reasonId });
        if (!res.ok) {
            throw new Error(
                `POST /v1/orders/contractor/shifts/${contractorShiftId}/withdraw/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            contractorShiftDetailSchema,
            res.data,
            `POST /v1/orders/contractor/shifts/${contractorShiftId}/withdraw/`
        );
    }

    async withdrawApplyRequestRaw(
        contractorToken: string,
        body: Record<string, unknown>
    ): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>('/v1/orders/contractor/shifts/withdraw/', body, {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
    }

    async listApplyRequestsAsCrm(query?: Record<string, string | number | boolean>): Promise<unknown[]> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.get<unknown>('/v1/orders/apply-requests/', {
            headers,
            query: { limit: 100, ...query },
        });
        if (!res.ok) {
            throw new Error(`GET /v1/orders/apply-requests/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        if (Array.isArray(res.data)) return res.data;
        if (
            res.data &&
            typeof res.data === 'object' &&
            'results' in res.data &&
            Array.isArray((res.data as { results?: unknown }).results)
        ) {
            return (res.data as { results: unknown[] }).results;
        }
        return [];
    }

    async listApplyRequestsRaw(options?: {
        auth?: 'agent' | 'hr' | 'none' | 'invalid';
        query?: Record<string, string | number | boolean>;
    }): Promise<HttpResponse<unknown>> {
        const authMode = options?.auth ?? 'agent';
        let headers: Record<string, string> | undefined;
        if (authMode === 'agent') {
            headers = await this.crmAuth.getAuthHeader();
        } else if (authMode === 'hr') {
            headers = await this.hrAuth.getAuthHeader();
        } else if (authMode === 'invalid') {
            headers = { Authorization: 'Bearer invalid.jwt.token' };
        }
        return this.client.get<unknown>('/v1/orders/apply-requests/', {
            headers,
            query: options?.query,
        });
    }

    async listApplyRequestsTypedAsCrm(
        query?: Record<string, string | number | boolean>
    ): Promise<CrmApplyRequestGroup[]> {
        const res = await this.listApplyRequestsRaw({ auth: 'agent', query });
        if (!res.ok) {
            throw new Error(`GET /v1/orders/apply-requests/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(crmApplyRequestsListSchema, res.data, 'GET /v1/orders/apply-requests/');
    }

    async dismissApplyRequestRaw(
        applyRequestId: string,
        options?: { auth?: 'agent' | 'hr' | 'none' | 'invalid' }
    ): Promise<HttpResponse<unknown>> {
        const authMode = options?.auth ?? 'agent';
        let headers: Record<string, string> | undefined;
        if (authMode === 'agent') {
            headers = await this.crmAuth.getAuthHeader();
        } else if (authMode === 'hr') {
            headers = await this.hrAuth.getAuthHeader();
        } else if (authMode === 'invalid') {
            headers = { Authorization: 'Bearer invalid.jwt.token' };
        }
        return this.client.post<unknown>(`/v1/orders/apply-requests/${applyRequestId}/dismiss/`, undefined, {
            headers,
        });
    }

    async dismissApplyRequestAsCrm(applyRequestId: string): Promise<DismissApplyRequestResponse> {
        const res = await this.dismissApplyRequestRaw(applyRequestId, { auth: 'agent' });
        if (!res.ok) {
            throw new Error(
                `POST /v1/orders/apply-requests/${applyRequestId}/dismiss/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            dismissApplyRequestResponseSchema,
            res.data,
            `POST /v1/orders/apply-requests/${applyRequestId}/dismiss/`
        );
    }

    async getOpenShiftRaw(
        contractorId: string,
        options?: { auth?: 'agent' | 'hr'; query?: Record<string, string | number | boolean> }
    ): Promise<HttpResponse<unknown>> {
        const authMode = options?.auth ?? 'agent';
        const headers = authMode === 'hr' ? await this.hrAuth.getAuthHeader() : await this.crmAuth.getAuthHeader();
        return this.client.get<unknown>(`/v1/orders/open-shift/${contractorId}/open/`, {
            headers,
            query: options?.query,
        });
    }

    async patchOpenShiftRaw(
        contractorId: string,
        body: Record<string, unknown>,
        options?: { auth?: 'agent' | 'hr' }
    ): Promise<HttpResponse<unknown>> {
        const authMode = options?.auth ?? 'agent';
        const headers = authMode === 'hr' ? await this.hrAuth.getAuthHeader() : await this.crmAuth.getAuthHeader();
        return this.client.patch<unknown>(`/v1/orders/open-shift/${contractorId}/open/`, body, { headers });
    }

    async getHrShiftDetail(contractorShiftId: string): Promise<HrShiftStatusResponse> {
        const headers = await this.hrAuth.getAuthHeader();
        const res = await this.client.get<unknown>(
            `/v1/users/contact-person/orders/contractor-shift/${contractorShiftId}/`,
            { headers }
        );
        if (!res.ok) {
            throw new Error(
                `GET /v1/users/contact-person/orders/contractor-shift/${contractorShiftId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            hrShiftStatusResponseSchema,
            res.data,
            `GET /v1/users/contact-person/orders/contractor-shift/${contractorShiftId}/`
        );
    }
}
