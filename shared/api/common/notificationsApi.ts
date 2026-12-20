import { getEnv } from '@config/env.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import type { AuthManager } from '@shared/api/authManager.js';
import {
    HttpClient,
    maskSensitive,
    type HttpLogHook,
    type HttpMethod,
    type HttpResponse,
} from '@shared/api/httpClient.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    deviceUidListResponseSchema,
    deviceUidSchema,
    wsNotificationsResponseSchema,
    type DeviceType,
    type DeviceUid,
    type DeviceUidListResponse,
    type WsNotification,
} from '@shared/api/common/schemas/notification.schema.js';
import { pollUntil } from '@shared/helpers/polling.js';

export type NotificationActor = 'hr' | 'crm' | 'contractor';

export interface RegisterDeviceUidPayload {
    device_id: string;
    device_type: DeviceType;
    app_version?: string | null;
}

export class NotificationsApi {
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

    private async getHeaders(actor: NotificationActor, contractorToken?: string): Promise<Record<string, string>> {
        if (actor === 'hr') {
            return this.hrAuth.getAuthHeader();
        }
        if (actor === 'crm') {
            return this.crmAuth.getAuthHeader();
        }
        if (!contractorToken) {
            throw new Error('contractorToken is required when querying contractor notifications');
        }
        return { Authorization: `Bearer ${contractorToken}` };
    }

    /**
     * Fetches recent notifications from GET /v1/ws/notifications/ for the given actor.
     * Returns empty array (never crashes) if an actor role does not have access (403/404).
     */
    async listRecent(
        actor: NotificationActor,
        options?: { limit?: number; contractorToken?: string }
    ): Promise<{ status: number; items: WsNotification[] }> {
        const headers = await this.getHeaders(actor, options?.contractorToken);
        const res = await this.client.get<unknown>('/v1/ws/notifications/', {
            headers,
            query: { limit: options?.limit ?? 30 },
        });
        if (!res.ok) {
            return { status: res.status, items: [] };
        }
        const parsed = assertSchema(wsNotificationsResponseSchema, res.data, `GET /v1/ws/notifications/ (${actor})`);
        const items = Array.isArray(parsed) ? parsed : parsed.results;
        return { status: res.status, items };
    }

    /**
     * Polls until at least one new notification (not in seenIds) matching expectedTypes appears,
     * or returns whatever new notifications arrived within timeoutMs.
     */
    async collectNewNotifications(
        actor: NotificationActor,
        seenIds: Set<string>,
        options?: {
            expectedTypes?: string[];
            orderId?: string;
            timeoutMs?: number;
            contractorToken?: string;
        }
    ): Promise<WsNotification[]> {
        const expected = options?.expectedTypes ?? [];
        const timeoutMs = options?.timeoutMs ?? 8000;

        const filterNew = (items: WsNotification[]): WsNotification[] =>
            items.filter((n) => {
                if (seenIds.has(n.id)) return false;
                if (options?.orderId && n.data) {
                    const raw = JSON.stringify(n.data);
                    // Keep notifications referencing this order OR without order_id field
                    if (raw.includes('order_id') && !raw.includes(options.orderId)) {
                        return false;
                    }
                }
                return true;
            });

        let collected: WsNotification[];
        let lastStatus = 200;
        try {
            collected = await pollUntil(
                async () => {
                    const { status, items } = await this.listRecent(actor, {
                        limit: 30,
                        contractorToken: options?.contractorToken,
                    });
                    lastStatus = status;
                    if (status === 401 || status === 403 || status === 404) {
                        return [];
                    }
                    const fresh = filterNew(items);
                    if (expected.length === 0) {
                        return fresh.length > 0 ? fresh : null;
                    }
                    const foundTypes = new Set(fresh.map((n) => n.notification_type));
                    const allMatched = expected.every((t) => foundTypes.has(t));
                    return allMatched ? fresh : null;
                },
                {
                    timeoutMs,
                    intervalMs: 1000,
                    description: `${actor} notifications [${expected.join(', ') || 'any'}]`,
                }
            );
        } catch {
            if (lastStatus === 401 || lastStatus === 403 || lastStatus === 404) {
                collected = [];
            } else {
                const { items } = await this.listRecent(actor, {
                    limit: 30,
                    contractorToken: options?.contractorToken,
                });
                collected = filterNew(items);
            }
        }

        for (const n of collected) {
            seenIds.add(n.id);
        }
        return collected;
    }

    /**
     * Fetches registered push notification device UIDs for a contractor (`GET /v1/notifications/uids/`).
     * Used as a forensic pre-check before triggering mobile push notifications.
     */
    async listDeviceUids(contractorToken: string): Promise<{ status: number; devices: unknown[] }> {
        const res = await this.client.get<unknown>('/v1/notifications/uids/', {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
        if (!res.ok) {
            return { status: res.status, devices: [] };
        }
        const raw = res.data as { results?: unknown[] } | unknown[];
        const devices = Array.isArray(raw) ? raw : Array.isArray(raw?.results) ? raw.results : [];
        return { status: res.status, devices };
    }

    /**
     * Fetches the validated paginated list of push notification devices (`GET /v1/notifications/uids/`).
     */
    async listDeviceUidsPage(contractorToken: string): Promise<{ status: number; page: DeviceUidListResponse }> {
        const res = await this.client.get<unknown>('/v1/notifications/uids/', {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
        if (!res.ok) {
            throw new Error(
                `GET /v1/notifications/uids/ failed (${res.status}): ${JSON.stringify(maskSensitive(res.data)).slice(0, 500)}`
            );
        }
        const page = assertSchema(deviceUidListResponseSchema, res.data, 'GET /v1/notifications/uids/');
        return { status: res.status, page };
    }

    /**
     * Fetches a single push notification device by UUID (`GET /v1/notifications/uids/{id}/`).
     */
    async getDeviceUid(contractorToken: string, id: string): Promise<{ status: number; device: DeviceUid }> {
        const res = await this.client.get<unknown>(`/v1/notifications/uids/${encodeURIComponent(id)}/`, {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
        if (!res.ok) {
            throw new Error(
                `GET /v1/notifications/uids/${id}/ failed (${res.status}): ${JSON.stringify(maskSensitive(res.data)).slice(0, 500)}`
            );
        }
        const device = assertSchema(deviceUidSchema, res.data, `GET /v1/notifications/uids/${id}/`);
        return { status: res.status, device };
    }

    /**
     * Registers a new push notification device (`201`) or updates `app_version` on an existing device (`200`)
     * via `POST /v1/notifications/uids/`.
     */
    async registerDeviceUid(
        contractorToken: string,
        payload: RegisterDeviceUidPayload
    ): Promise<{ status: number; device: DeviceUid }> {
        const res = await this.client.post<unknown>('/v1/notifications/uids/', payload, {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
        if (!res.ok) {
            throw new Error(
                `POST /v1/notifications/uids/ failed (${res.status}): ${JSON.stringify(maskSensitive(res.data)).slice(0, 500)}`
            );
        }
        const device = assertSchema(deviceUidSchema, res.data, 'POST /v1/notifications/uids/');
        return { status: res.status, device };
    }

    /**
     * Deletes a push notification device by UUID (`DELETE /v1/notifications/uids/{id}/`).
     */
    async deleteDeviceUid(contractorToken: string, id: string): Promise<{ status: number }> {
        const res = await this.client.delete<unknown>(`/v1/notifications/uids/${encodeURIComponent(id)}/`, {
            headers: { Authorization: `Bearer ${contractorToken}` },
        });
        if (res.status !== 204 && res.status !== 200) {
            throw new Error(
                `DELETE /v1/notifications/uids/${id}/ failed (${res.status}): ${JSON.stringify(maskSensitive(res.data)).slice(0, 500)}`
            );
        }
        return { status: res.status };
    }

    /**
     * Raw probe helper for negative, BVA, and OWASP security tests against `/v1/notifications/uids/`.
     */
    async probeDeviceUidsRaw(
        endpoint: string,
        options?: {
            method?: HttpMethod;
            token?: string;
            body?: unknown;
            query?: Record<string, string | number | boolean | undefined>;
        }
    ): Promise<HttpResponse<unknown>> {
        const headers: Record<string, string> = {};
        if (options?.token) {
            headers.Authorization = `Bearer ${options.token}`;
        }
        return this.client.request<unknown>(endpoint, {
            method: options?.method ?? 'GET',
            headers,
            body: options?.body,
            query: options?.query,
        });
    }
}
