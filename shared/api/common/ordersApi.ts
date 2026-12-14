import { getEnv } from '@config/env.js';
import { buildShiftSchedule, type ShiftTimingConfig } from '@config/shiftTestConfig.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { DjangoAdminApi } from '@shared/api/common/djangoAdminApi.js';
import type { AuthManager } from '@shared/api/authManager.js';
import {
    HttpClient,
    maskSensitive,
    sanitizeUrlForLog,
    type HttpLogHook,
    type HttpResponse,
} from '@shared/api/httpClient.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    crmOrderDetailSchema,
    crmOrdersListResponseSchema,
    hrProfileSchema,
    orderCloneResponseSchema,
    orderEntitySchema,
    type CrmOrderDetail,
    type HrProfile,
    type OrderCloneResponse,
    type OrderEntity,
} from '@shared/api/common/schemas/order.schema.js';
import { recordTrackedOrder, removeTrackedOrders } from '@shared/helpers/orderTracker.js';

export interface ExplicitShiftSchedule {
    dateStr: string;
    startTime: string;
    endTime: string;
}

export interface CreateVacancyOptions {
    categoryId: string;
    categoryName: string;
    testId: string;
    city?: string;
    street?: string;
    houseNumber?: string;
    hourlyRate?: string;
    amount?: number;
    timingOverrides?: Partial<ShiftTimingConfig>;
    explicitSchedule?: ExplicitShiftSchedule;
    extraShifts?: Array<{ start: string; end: string; amount?: number }>;
    trackOrder?: boolean;
    /** When true, omits explicit addresses so tenant location catalog snapshots ClientAddress. */
    omitAddresses?: boolean;
    /** Optional extra raw fields merged into POST /v1/orders/external/ payload (e.g., negative mass-assignment tests). */
    extraPayloadFields?: Record<string, unknown>;
}

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

/** Minimal RFC 4180 CSV parser supporting quoted fields, escaped quotes, and embedded newlines. */
function parseCsvRows(csvText: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < csvText.length; i++) {
        const ch = csvText[i];
        if (inQuotes) {
            if (ch === '"' && csvText[i + 1] === '"') {
                field += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                field += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === ',') {
            row.push(field);
            field = '';
        } else if (ch === '\r' || ch === '\n') {
            if (ch === '\r' && csvText[i + 1] === '\n') {
                i++;
            }
            row.push(field);
            field = '';
            if (row.some((c) => c.trim().length > 0)) {
                rows.push(row);
            }
            row = [];
        } else {
            field += ch;
        }
    }
    if (field.length > 0 || row.length > 0) {
        row.push(field);
        if (row.some((c) => c.trim().length > 0)) {
            rows.push(row);
        }
    }
    return rows;
}

export class OrdersApi {
    private readonly client: HttpClient;
    private readonly hrAuth: AuthManager;
    private readonly crmAuth: AuthManager;
    private readonly product: 'ds' | 'dsb';
    private djangoAdmin: DjangoAdminApi | null = null;
    private cachedTestCompanyId: string | null = null;

    constructor(baseUrl?: string, onLog?: HttpLogHook, authOverrides?: ApiAuthOverrides) {
        const env = getEnv();
        const apiUrl = baseUrl || env.ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
        }
        const normalizeUrl = (u?: string): string => (u ?? '').replace(/\/+$/, '').toLowerCase();
        this.product =
            env.DSB_ADMIN_API_URL && normalizeUrl(apiUrl) === normalizeUrl(env.DSB_ADMIN_API_URL) ? 'dsb' : 'ds';
        const authApi = new ToworkAuthApi(apiUrl, onLog);
        this.client = new HttpClient(apiUrl, { onLog });
        this.hrAuth = authApi.createHrAuthManager(authOverrides?.hr);
        this.crmAuth = authApi.createRoleAuthManager('agent', authOverrides?.agent);
    }

    async getHrProfile(): Promise<HrProfile> {
        const headers = await this.hrAuth.getAuthHeader();
        const res = await this.client.get<unknown>('/v1/users/contact-person/me/', { headers });
        if (!res.ok) {
            throw new Error(`GET /v1/users/contact-person/me/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(hrProfileSchema, res.data, 'GET /v1/users/contact-person/me/');
    }

    async createVacancyAsHr(options: CreateVacancyOptions): Promise<{
        order: OrderEntity;
        shiftId: string;
        schedule: ReturnType<typeof buildShiftSchedule>;
    }> {
        const env = getEnv();
        const hrProfile = await this.getHrProfile();
        const baseSchedule = buildShiftSchedule(options.timingOverrides);
        const schedule = options.explicitSchedule
            ? {
                  ...baseSchedule,
                  startDate: options.explicitSchedule.dateStr,
                  endDate: options.explicitSchedule.dateStr,
                  shiftPeriod: [options.explicitSchedule.dateStr, options.explicitSchedule.dateStr] as [string, string],
                  startTime: options.explicitSchedule.startTime,
                  endTime: options.explicitSchedule.endTime,
              }
            : baseSchedule;
        const hourlyRate = options.hourlyRate ?? '200';
        // Order name matches the real specialization/vacancy name; dedicated company identifies AQA runs
        const name = options.categoryName;

        const payload: Record<string, unknown> = {
            client: hrProfile.company.id,
            category: options.categoryId,
            name,
            short_description: `AQATEST ${options.testId}`,
            job_responsibilities: 'AQATEST shift lifecycle verification',
            gender: 'any',
            age_from: 18,
            age_to: 60,
            hourly_rate: hourlyRate,
            is_open: true,
            ...(options.omitAddresses
                ? {}
                : {
                      addresses: [
                          {
                              city: options.city ?? 'Київ',
                              street: options.street ?? 'Хрещатик',
                              house_number: options.houseNumber ?? '1',
                          },
                      ],
                  }),
            order_time: [
                {
                    shift_period: schedule.shiftPeriod,
                    shifts: [
                        {
                            start: schedule.startTime,
                            end: schedule.endTime,
                            amount: options.amount ?? 1,
                        },
                        ...(options.extraShifts ?? []).map((s) => ({
                            start: s.start,
                            end: s.end,
                            amount: s.amount ?? 1,
                        })),
                    ],
                    hourly_rate: hourlyRate,
                },
            ],
            ...(options.extraPayloadFields ?? {}),
        };

        const headers = await this.hrAuth.getAuthHeader();
        const res = await this.client.post<unknown>('/v1/orders/external/', payload, { headers });
        if (!res.ok) {
            throw new Error(`POST /v1/orders/external/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }

        const order = assertSchema(orderEntitySchema, res.data, 'POST /v1/orders/external/');
        const shiftId = order.shifts?.[0]?.id;
        if (!shiftId) {
            throw new Error(`Order ${order.id} created without any shifts`);
        }

        if (options.trackOrder !== false) {
            recordTrackedOrder({
                orderId: order.id,
                env: env.TEST_ENV,
                name: order.name,
                testId: options.testId,
                createdAt: new Date().toISOString(),
                shiftStart: `${schedule.startDate} ${schedule.startTime}`,
                shiftEnd: `${schedule.endDate} ${schedule.endTime}`,
                status: order.status,
            });
        }

        return { order, shiftId, schedule };
    }

    async changeOrderStatusAsCrm(
        orderId: string,
        status: 'active' | 'archived' | 'cancelled' | 'deactivated' | 'declined' | 'paused' | 'deleted',
        confirm?: boolean
    ): Promise<OrderEntity> {
        const res = await this.changeOrderStatusAsCrmRaw(orderId, status, confirm);
        if (!res.ok) {
            throw new Error(
                `POST /v1/orders/external/${orderId}/change-status/ (${status}) failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(orderEntitySchema, res.data, `POST /v1/orders/external/${orderId}/change-status/`);
    }

    async changeOrderStatusAsCrmRaw(
        orderId: string,
        status: string,
        confirm?: boolean
    ): Promise<HttpResponse<unknown>> {
        const body: Record<string, unknown> = { status };
        if (confirm !== undefined) {
            body.confirm = confirm;
        }
        return this.changeOrderStatusRaw(orderId, body, 'crm');
    }

    async changeOrderStatusRaw(
        orderId: string,
        body: Record<string, unknown>,
        actor: 'crm' | 'hr' | 'none' | { token: string } = 'crm'
    ): Promise<HttpResponse<unknown>> {
        let headers: Record<string, string> | undefined;
        if (actor === 'crm') {
            headers = await this.crmAuth.getAuthHeader();
        } else if (actor === 'hr') {
            headers = await this.hrAuth.getAuthHeader();
        } else if (typeof actor === 'object') {
            headers = { Authorization: `Bearer ${actor.token}` };
        }
        return this.client.post<unknown>(`/v1/orders/external/${orderId}/change-status/`, body, { headers });
    }

    async deleteShiftAsCrm(orderId: string, shiftId: string): Promise<HttpResponse<unknown>> {
        return this.deleteShiftRaw(orderId, shiftId, 'crm');
    }

    async deleteShiftRaw(
        orderId: string,
        shiftId: string,
        actor: 'crm' | 'hr' | 'none' | { token: string } = 'crm'
    ): Promise<HttpResponse<unknown>> {
        let headers: Record<string, string> | undefined;
        if (actor === 'crm') {
            headers = await this.crmAuth.getAuthHeader();
        } else if (actor === 'hr') {
            headers = await this.hrAuth.getAuthHeader();
        } else if (typeof actor === 'object') {
            headers = { Authorization: `Bearer ${actor.token}` };
        }
        return this.client.delete<unknown>(`/v1/orders/external/${orderId}/shifts/${shiftId}/`, { headers });
    }

    async updateShiftTimesAsCrm(
        orderId: string,
        shiftId: string,
        dateStartIso: string,
        dateEndIso: string
    ): Promise<void> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.put<unknown>(
            `/v1/orders/external/${orderId}/shifts/${shiftId}/`,
            { date_start: dateStartIso, date_end: dateEndIso },
            { headers }
        );
        if (!res.ok) {
            throw new Error(
                `PUT /v1/orders/external/${orderId}/shifts/${shiftId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
    }

    async getOrderAsHr(orderId: string): Promise<OrderEntity> {
        const headers = await this.hrAuth.getAuthHeader();
        const res = await this.client.get<unknown>(`/v1/orders/external/${orderId}/`, { headers });
        if (!res.ok) {
            throw new Error(`GET /v1/orders/external/${orderId}/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(orderEntitySchema, res.data, `GET /v1/orders/external/${orderId}/`);
    }

    async listCrmOrders(
        query?: Record<string, string | number | boolean | readonly (string | number | boolean)[] | undefined>
    ): Promise<CrmOrderDetail[]> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.get<unknown>('/v1/orders/order/', { headers, query });
        if (!res.ok) {
            throw new Error(`GET /v1/orders/order/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        const parsed = assertSchema(crmOrdersListResponseSchema, res.data, 'GET /v1/orders/order/');
        return Array.isArray(parsed) ? parsed : parsed.results;
    }

    async getCrmOrderDetail(orderId: string): Promise<CrmOrderDetail> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.get<unknown>(`/v1/orders/order/${orderId}/`, { headers });
        if (!res.ok) {
            throw new Error(`GET /v1/orders/order/${orderId}/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(crmOrderDetailSchema, res.data, `GET /v1/orders/order/${orderId}/`);
    }

    async cloneOrderAsCrm(orderId: string): Promise<OrderCloneResponse> {
        const headers = await this.crmAuth.getAuthHeader();
        const res = await this.client.post<unknown>(`/v1/orders/order/${orderId}/clone/`, {}, { headers });
        if (!res.ok) {
            throw new Error(
                `POST /v1/orders/order/${orderId}/clone/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(orderCloneResponseSchema, res.data, `POST /v1/orders/order/${orderId}/clone/`);
    }

    async cloneOrderRaw(
        orderId: string,
        actor: 'crm' | 'hr' | 'none' | { token: string } = 'crm',
        body: Record<string, unknown> = {}
    ): Promise<HttpResponse<unknown>> {
        let headers: Record<string, string> | undefined;
        if (actor === 'crm') {
            headers = await this.crmAuth.getAuthHeader();
        } else if (actor === 'hr') {
            headers = await this.hrAuth.getAuthHeader();
        } else if (typeof actor === 'object') {
            headers = { Authorization: `Bearer ${actor.token}` };
        }
        return this.client.post<unknown>(`/v1/orders/order/${orderId}/clone/`, body, { headers });
    }

    async createExternalOrderRaw(
        payload: Record<string, unknown>,
        actor: 'hr' | 'agent' | 'none' | { token: string } = 'hr'
    ): Promise<HttpResponse<unknown>> {
        let headers: Record<string, string> | undefined;
        if (actor === 'agent') {
            headers = await this.crmAuth.getAuthHeader();
        } else if (actor === 'hr') {
            headers = await this.hrAuth.getAuthHeader();
        } else if (typeof actor === 'object') {
            headers = { Authorization: `Bearer ${actor.token}` };
        }
        return this.client.post<unknown>('/v1/orders/external/', payload, { headers });
    }

    async patchExternalOrderRaw(
        orderId: string,
        body: Record<string, unknown>,
        actor: 'hr' | 'agent' | 'none' | { token: string } = 'hr'
    ): Promise<HttpResponse<unknown>> {
        let headers: Record<string, string> | undefined;
        if (actor === 'agent') {
            headers = await this.crmAuth.getAuthHeader();
        } else if (actor === 'hr') {
            headers = await this.hrAuth.getAuthHeader();
        } else if (typeof actor === 'object') {
            headers = { Authorization: `Bearer ${actor.token}` };
        }
        return this.client.patch<unknown>(`/v1/orders/external/${orderId}/`, body, { headers });
    }

    async probeCrmOrderRaw(
        endpoint: string,
        options?: {
            query?: Record<string, string | number | boolean | readonly (string | number | boolean)[] | undefined>;
            tokenOverride?: string | null;
        }
    ): Promise<HttpResponse<unknown>> {
        let headers: Record<string, string> | undefined;
        if (options?.tokenOverride === null) {
            headers = undefined;
        } else if (typeof options?.tokenOverride === 'string') {
            headers = { Authorization: `Bearer ${options.tokenOverride}` };
        } else {
            headers = await this.crmAuth.getAuthHeader();
        }
        return this.client.get<unknown>(endpoint, { headers, query: options?.query });
    }

    /**
     * Triggers the Netpeak CSV export endpoint configured via NETPEAK_ORDERS_CSV_URL
     * and returns the matching row + deeplink column parsed strictly by header index.
     * Blocked on prod because triggering the feed mutates unexported active orders.
     */
    async triggerNetpeakExportAndFindOrder(orderId: string): Promise<{
        csvRowFound: boolean;
        csvDeeplink: string;
        totalRows: number;
    }> {
        const env = getEnv();
        if (env.TEST_ENV === 'prod') {
            throw new Error('Blocked: triggerNetpeakExportAndFindOrder() is not allowed on TEST_ENV=prod');
        }
        const csvUrl = env.NETPEAK_ORDERS_CSV_URL;
        if (!csvUrl) {
            throw new Error(`Missing NETPEAK_ORDERS_CSV_URL for TEST_ENV=${env.TEST_ENV}`);
        }
        const safeUrl = sanitizeUrlForLog(csvUrl);
        let res: Response;
        try {
            res = await fetch(csvUrl, { signal: AbortSignal.timeout(30_000) });
        } catch (err) {
            const rawMsg = err instanceof Error ? err.message : String(err);
            const sanitizedMsg = rawMsg.replace(/token=[^&\s]+/gi, 'token=***');
            // eslint-disable-next-line preserve-caught-error -- intentionally omit raw cause to avoid leaking query tokens
            throw new Error(`GET ${safeUrl} network error: ${sanitizedMsg}`);
        }
        if (!res.ok) {
            throw new Error(`GET ${safeUrl} failed with HTTP ${res.status}`);
        }
        const csvText = await res.text();
        const rows = parseCsvRows(csvText);
        if (rows.length === 0) {
            throw new Error(`Netpeak CSV from ${safeUrl} is empty`);
        }
        const headerCols = rows[0].map((c) => c.trim());
        const orderIdIdx = headerCols.indexOf('order_id');
        const deeplinkIdx = headerCols.indexOf('deeplink');
        if (orderIdIdx === -1 || deeplinkIdx === -1) {
            throw new Error(
                `Netpeak CSV from ${safeUrl} is missing required columns (order_id, deeplink): ${headerCols.join(',')}`
            );
        }
        const dataRows = rows.slice(1);
        const matchingRow = dataRows.find((cols) => (cols[orderIdIdx] ?? '').trim() === orderId);
        if (!matchingRow) {
            return { csvRowFound: false, csvDeeplink: '', totalRows: dataRows.length };
        }
        return {
            csvRowFound: true,
            csvDeeplink: (matchingRow[deeplinkIdx] ?? '').trim(),
            totalRows: dataRows.length,
        };
    }

    /**
     * Discovers all non-deleted / non-archived orders belonging to the HR test company (`hrProfile.company.id`)
     * across HR orders, HR pre-moderation, and CRM orders list — works even when contractors are already deleted.
     */
    async listActiveTestCompanyOrderIds(): Promise<{ companyId: string; companyName: string; orderIds: string[] }> {
        const hrProfile = await this.getHrProfile();
        const companyId = hrProfile.company.id;
        const companyName = hrProfile.company.name;
        const hrHeaders = await this.hrAuth.getAuthHeader();
        const crmHeaders = await this.crmAuth.getAuthHeader();
        const found = new Set<string>();
        const terminalStatuses = new Set(['deleted', 'archived']);

        type RawOrderItem = {
            id?: string;
            status?: string;
            client?: string | { id?: string };
            company?: string | { id?: string };
        };

        const extractItems = (data: unknown): RawOrderItem[] => {
            if (Array.isArray(data)) return data as RawOrderItem[];
            if (
                data &&
                typeof data === 'object' &&
                'results' in data &&
                Array.isArray((data as { results?: unknown }).results)
            ) {
                return (data as { results: RawOrderItem[] }).results;
            }
            return [];
        };

        // 1. HR portal orders & pre-moderation orders
        for (const path of ['/v1/users/contact-person/orders/', '/v1/users/contact-person/orders/pre-moderation/']) {
            const res = await this.client.get<unknown>(path, { headers: hrHeaders, query: { limit: 100 } });
            if (res.ok) {
                for (const item of extractItems(res.data)) {
                    if (item.id && !terminalStatuses.has((item.status ?? '').toLowerCase())) {
                        found.add(item.id);
                    }
                }
            }
        }

        // 2. CRM orders filtered strictly to our HR test company
        const crmRes = await this.client.get<unknown>('/v1/orders/order/', {
            headers: crmHeaders,
            query: { limit: 100 },
        });
        if (crmRes.ok) {
            for (const item of extractItems(crmRes.data)) {
                const itemClientId = typeof item.client === 'string' ? item.client : item.client?.id;
                const itemCompanyId = typeof item.company === 'string' ? item.company : item.company?.id;
                if (
                    item.id &&
                    (itemClientId === companyId || itemCompanyId === companyId) &&
                    !terminalStatuses.has((item.status ?? '').toLowerCase())
                ) {
                    found.add(item.id);
                }
            }
        }

        return { companyId, companyName, orderIds: [...found] };
    }

    /**
     * Cleans up a test order:
     * - On non-prod (`dev`/`staging`) when Django Admin is configured, physically hard-deletes the order
     *   from the database via `DjangoAdminApi.hardDeleteOrder()` so soft-deleted records never accumulate.
     * - Falls back to CRM soft-delete (`deleted` -> `archived`) on `prod` or if Django Admin is unavailable.
     * Removes the order from `logs/created-test-orders.json` once cleaned.
     */
    async cleanupOrderAsCrm(
        orderId: string,
        options?: { softOnly?: boolean }
    ): Promise<'hard_deleted' | 'deleted' | 'archived'> {
        const isProd = getEnv().TEST_ENV === 'prod';
        if (!options?.softOnly && DjangoAdminApi.isConfigured(this.product)) {
            try {
                if (!this.djangoAdmin) {
                    this.djangoAdmin = new DjangoAdminApi({ product: this.product });
                }
                let ownership: { expectedClientId?: string; actualClientId?: string } | undefined;
                if (isProd) {
                    if (!this.cachedTestCompanyId) {
                        const hrProfile = await this.getHrProfile();
                        this.cachedTestCompanyId = hrProfile.company.id;
                    }
                    const detail = await this.getCrmOrderDetail(orderId);
                    const actualClientId = typeof detail.client === 'string' ? detail.client : detail.client?.id;
                    ownership = {
                        expectedClientId: this.cachedTestCompanyId,
                        actualClientId,
                    };
                }
                await this.djangoAdmin.hardDeleteOrder(orderId, true, ownership);
                removeTrackedOrders([orderId]);
                return 'hard_deleted';
            } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                console.warn(
                    `[OrdersApi] Django Admin hard-delete failed for ${orderId} (${this.product}), falling back to CRM soft-delete: ${msg}`
                );
            }
        }
        try {
            await this.changeOrderStatusAsCrm(orderId, 'deleted', true);
            removeTrackedOrders([orderId]);
            return 'deleted';
        } catch {
            await this.changeOrderStatusAsCrm(orderId, 'archived', true);
            removeTrackedOrders([orderId]);
            return 'archived';
        }
    }

    async cleanupOrderIfEnabled(orderId: string, enabled: boolean, onCleaned?: () => void): Promise<string> {
        if (!enabled) {
            return 'skipped (default keep; pass --cleanup to auto-delete/archive order)';
        }
        const action = await this.cleanupOrderAsCrm(orderId);
        onCleaned?.();
        return `order ${action} (${orderId})`;
    }
}
