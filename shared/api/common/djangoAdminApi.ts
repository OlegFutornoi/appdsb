import { getEnv } from '@config/env.js';

export interface DjangoProductEventRow {
    id: number;
    eventName: string;
    source: string;
    installId: string;
    osType: string | null;
    userId: string | null;
    orderId: string | null;
    occurredAt: string | null;
}

export interface ListProductEventsOptions {
    installId?: string;
    eventName?: string;
    allowRelogin?: boolean;
}

export interface DjangoNotificationDeviceRow {
    id: string;
    deviceType: string;
    appVersion: string | null;
    active: boolean | null;
}

/**
 * Lightweight HTTP client for Django Admin (CSRF cookie + form POST, zero browser overhead).
 * On `TEST_ENV=prod`, strictly requires explicit `ALLOW_PROD_HARD_DELETE=true` (or `allowProdHardDelete: true`)
 * AND verified `expectedClientId === actualClientId` ownership match before hard-deleting any order.
 */
export class DjangoAdminApi {
    private readonly baseUrl: string;
    private readonly username: string;
    private readonly password: string;
    private readonly isProd: boolean;
    private readonly cookies = new Map<string, string>();
    private loggedIn = false;

    constructor(options?: {
        baseUrl?: string;
        username?: string;
        password?: string;
        product?: 'ds' | 'dsb';
        allowProdHardDelete?: boolean;
    }) {
        const env = getEnv();
        this.isProd = process.env.TEST_ENV === 'prod' || env.TEST_ENV === 'prod';
        const prodAllowed = options?.allowProdHardDelete === true || process.env.ALLOW_PROD_HARD_DELETE === 'true';
        if (this.isProd && !prodAllowed) {
            throw new Error(
                'DjangoAdminApi is blocked on TEST_ENV=prod unless ALLOW_PROD_HARD_DELETE=true (company-scoped cleanup only).'
            );
        }

        const isDsb = options?.product === 'dsb';
        const rawUrl = options?.baseUrl || (isDsb ? env.DSB_DJANGO_ADMIN_URL : env.DJANGO_ADMIN_URL) || '';
        const baseUrl = rawUrl.replace(/\/login\/?$/i, '').replace(/\/+$/, '');
        const username = options?.username || (isDsb ? env.DSB_DJANGO_ADMIN_USER : env.DJANGO_ADMIN_USER) || '';
        const password = options?.password || (isDsb ? env.DSB_DJANGO_ADMIN_PASSWORD : env.DJANGO_ADMIN_PASSWORD) || '';

        if (!baseUrl || !username || !password) {
            const prefix = isDsb ? 'DSB_DJANGO_ADMIN' : 'DJANGO_ADMIN';
            throw new Error(
                `Missing ${prefix}_URL, ${prefix}_USER, or ${prefix}_PASSWORD for TEST_ENV=${env.TEST_ENV}`
            );
        }

        this.baseUrl = baseUrl;
        this.username = username;
        this.password = password;
    }

    static isConfigured(product: 'ds' | 'dsb' = 'ds', options?: { allowProdHardDelete?: boolean }): boolean {
        const env = getEnv();
        const isProd = process.env.TEST_ENV === 'prod' || env.TEST_ENV === 'prod';
        if (isProd && options?.allowProdHardDelete !== true && process.env.ALLOW_PROD_HARD_DELETE !== 'true') {
            return false;
        }
        if (product === 'dsb') {
            return Boolean(env.DSB_DJANGO_ADMIN_URL && env.DSB_DJANGO_ADMIN_USER && env.DSB_DJANGO_ADMIN_PASSWORD);
        }
        return Boolean(env.DJANGO_ADMIN_URL && env.DJANGO_ADMIN_USER && env.DJANGO_ADMIN_PASSWORD);
    }

    private absorbCookies(res: Response): void {
        const list = res.headers.getSetCookie?.() ?? [];
        for (const c of list) {
            const [pair] = c.split(';');
            const idx = pair.indexOf('=');
            if (idx > 0) {
                this.cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
            }
        }
    }

    private getCookieHeader(): string {
        return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    }

    private extractCsrfToken(html: string): string {
        const match = html.match(/name="csrfmiddlewaretoken"\s+value="([^"]+)"/);
        return match?.[1] || this.cookies.get('csrftoken') || '';
    }

    private static readonly REQUEST_TIMEOUT_MS = 30_000;

    private async fetchWithNetworkRetry(url: string, init: RequestInit): Promise<Response> {
        try {
            return await fetch(url, {
                ...init,
                signal: AbortSignal.timeout(DjangoAdminApi.REQUEST_TIMEOUT_MS),
            });
        } catch {
            return fetch(url, {
                ...init,
                signal: AbortSignal.timeout(DjangoAdminApi.REQUEST_TIMEOUT_MS),
            });
        }
    }

    async login(): Promise<void> {
        if (this.loggedIn) return;

        const loginUrl = `${this.baseUrl}/login/`;
        const getRes = await this.fetchWithNetworkRetry(loginUrl, { redirect: 'manual' });
        this.absorbCookies(getRes);
        const getHtml = await getRes.text();
        const csrf = this.extractCsrfToken(getHtml);

        const postRes = await this.fetchWithNetworkRetry(loginUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                Cookie: this.getCookieHeader(),
                Referer: loginUrl,
            },
            body: new URLSearchParams({
                csrfmiddlewaretoken: csrf,
                username: this.username,
                password: this.password,
                next: '/',
            }).toString(),
            redirect: 'manual',
        });
        this.absorbCookies(postRes);

        if (postRes.status !== 302 || !this.cookies.has('sessionid')) {
            throw new Error(`Django Admin login failed (HTTP ${postRes.status}). Check DJANGO_ADMIN_USER/PASSWORD.`);
        }
        this.loggedIn = true;
    }

    private static readonly MAX_ORDER_PAGES = 50;

    private async collectPaginatedOrderIds(baseParams: URLSearchParams, allowRelogin = true): Promise<string[]> {
        await this.login();
        const collected = new Set<string>();

        for (let page = 0; page < DjangoAdminApi.MAX_ORDER_PAGES; page++) {
            const params = new URLSearchParams(baseParams);
            if (page > 0) {
                params.set('p', String(page));
            }
            const qs = params.toString();
            const url = `${this.baseUrl}/order/order/${qs ? `?${qs}` : ''}`;
            const res = await this.fetchWithNetworkRetry(url, {
                headers: { Cookie: this.getCookieHeader() },
                redirect: 'manual',
            });
            this.absorbCookies(res);
            if (res.status === 302) {
                const location = res.headers.get('location') ?? '';
                if (location.includes('/login/')) {
                    if (!allowRelogin) {
                        throw new Error(`Django Admin session expired during GET /order/order/?${qs}`);
                    }
                    this.loggedIn = false;
                    return this.collectPaginatedOrderIds(baseParams, false);
                }
                throw new Error(`Django Admin GET /order/order/?${qs} unexpected redirect (302 -> ${location})`);
            }
            if (!res.ok) {
                throw new Error(`Django Admin GET /order/order/?${qs} failed (HTTP ${res.status})`);
            }
            const html = await res.text();
            const pageIds = [...html.matchAll(/name="_selected_action"\s+value="([0-9a-f-]{36})"/gi)].map((m) => m[1]);
            const beforeCount = collected.size;
            for (const id of pageIds) {
                collected.add(id);
            }
            if (pageIds.length === 0 || collected.size === beforeCount) {
                break;
            }
            const paginatorHtml = html.match(/<p class="paginator">([\s\S]*?)<\/p>/i)?.[1] ?? '';
            const hasNextPage = new RegExp(`[?&]p=${page + 1}(?:[&"']|$)`).test(paginatorHtml);
            if (!hasNextPage) {
                break;
            }
        }

        return [...collected];
    }

    /**
     * Searches `/order/order/?q=<query>` across all pages in Django Admin and returns all matching
     * Order UUIDs (including soft-deleted `status=deleted` and `archived` orders).
     */
    async findOrderIdsByQuery(query: string, allowRelogin = true): Promise<string[]> {
        return this.collectPaginatedOrderIds(new URLSearchParams({ q: query }), allowRelogin);
    }

    /**
     * Lists all orders belonging to a specific client/company UUID via
     * `/order/order/?client__id__exact=<clientId>` across all pages in Django Admin
     * (catches orders even when `q=` search fields don't match).
     */
    async findOrderIdsByClientId(clientId: string, allowRelogin = true): Promise<string[]> {
        return this.collectPaginatedOrderIds(new URLSearchParams({ client__id__exact: clientId }), allowRelogin);
    }

    /**
     * Reads `analytics_user_installs` detail page (`/analytics/userinstall/<installId>/change/`)
     * in Django Admin and extracts `last_version` and `date_contract_status_signed`.
     */
    async getUserInstallFields(
        installId: string,
        allowRelogin = true
    ): Promise<{ exists: boolean; lastVersion: string | null; dateContractStatusSigned: string | null }> {
        await this.login();
        const url = `${this.baseUrl}/analytics/userinstall/${encodeURIComponent(installId)}/change/`;
        const res = await this.fetchWithNetworkRetry(url, {
            headers: { Cookie: this.getCookieHeader() },
            redirect: 'manual',
        });
        this.absorbCookies(res);

        if (res.status === 302) {
            const location = res.headers.get('location') ?? '';
            if (location.includes('/login/')) {
                if (!allowRelogin) {
                    throw new Error(`Django Admin session expired during GET /analytics/userinstall/${installId}/`);
                }
                this.loggedIn = false;
                return this.getUserInstallFields(installId, false);
            }
            return { exists: false, lastVersion: null, dateContractStatusSigned: null };
        }
        if (res.status === 404) {
            return { exists: false, lastVersion: null, dateContractStatusSigned: null };
        }
        if (!res.ok) {
            throw new Error(`Django Admin GET /analytics/userinstall/${installId}/ failed (HTTP ${res.status})`);
        }

        const html = await res.text();
        const extractField = (fieldName: string): string | null => {
            const inputMatch = html.match(new RegExp(`name="${fieldName}"[^>]*value="([^"]*)"`, 'i'));
            if (inputMatch) {
                const val = inputMatch[1].trim();
                return val.length > 0 ? val : null;
            }
            const readonlyMatch = html.match(
                new RegExp(`field-${fieldName}[\\s\\S]*?<div class="readonly">([\\s\\S]*?)<\\/div>`, 'i')
            );
            if (readonlyMatch) {
                const text = readonlyMatch[1].replace(/<[^>]+>/g, '').trim();
                return text && text !== '-' && text !== '—' ? text : null;
            }
            return null;
        };

        return {
            exists: true,
            lastVersion: extractField('last_version'),
            dateContractStatusSigned: extractField('date_contract_status_signed'),
        };
    }

    /**
     * Reads recent `analytics_productevent` rows from Django Admin (`/analytics/productevent/`)
     * into typed objects. Uses `fetchWithNetworkRetry()` (30s timeout) and handles expired sessions
     * via `redirect: 'manual'` re-login.
     */
    async listRecentProductEvents(options: ListProductEventsOptions = {}): Promise<DjangoProductEventRow[]> {
        const allowRelogin = options.allowRelogin ?? true;
        await this.login();

        const params = new URLSearchParams();
        if (options.installId) {
            params.set('install_id', options.installId);
        }
        if (options.eventName) {
            params.set('event_name', options.eventName);
        }
        const qs = params.toString();
        const url = `${this.baseUrl}/analytics/productevent/${qs ? `?${qs}` : ''}`;

        const res = await this.fetchWithNetworkRetry(url, {
            headers: { Cookie: this.getCookieHeader() },
            redirect: 'manual',
        });
        this.absorbCookies(res);

        if (res.status === 302) {
            const location = res.headers.get('location') ?? '';
            if (location.includes('/login/')) {
                if (!allowRelogin) {
                    throw new Error(`Django Admin session expired during GET /analytics/productevent/?${qs}`);
                }
                this.loggedIn = false;
                return this.listRecentProductEvents({ ...options, allowRelogin: false });
            }
            throw new Error(`Django Admin GET /analytics/productevent/ unexpected redirect (302 -> ${location})`);
        }
        if (!res.ok) {
            throw new Error(`Django Admin GET /analytics/productevent/ failed (HTTP ${res.status})`);
        }

        const html = await res.text();
        const tbodyMatch = html.match(/<tbody>([\s\S]*?)<\/tbody>/i);
        if (!tbodyMatch) {
            return [];
        }

        const stripHtml = (raw: string): string =>
            raw
                .replace(/<[^>]+>/g, '')
                .replace(/&nbsp;/g, ' ')
                .replace(/&amp;/g, '&')
                .trim();

        const normalizeOptional = (val: string): string | null => (!val || val === '-' || val === '—' ? null : val);

        const rows: DjangoProductEventRow[] = [];
        const trMatches = tbodyMatch[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi);
        for (const trMatch of trMatches) {
            const trHtml = trMatch[1];
            const readCell = (field: string): string => {
                const m = trHtml.match(
                    new RegExp(
                        `<(?:th|td)[^>]*class="[^"]*\\bfield-${field}\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/(?:th|td)>`,
                        'i'
                    )
                );
                return m ? stripHtml(m[1]) : '';
            };

            const idStr = readCell('id');
            const id = Number.parseInt(idStr, 10);
            const eventName = readCell('event_name');
            if (!Number.isFinite(id) || !eventName) {
                continue;
            }

            const installRaw = readCell('install');
            const installMatch = installRaw.match(/^([^\s(]+)(?:\s*\(([^)]+)\))?/);
            const installId = installMatch ? installMatch[1].trim() : installRaw;
            const osType = installMatch?.[2]?.trim() || null;

            rows.push({
                id,
                eventName,
                source: readCell('source'),
                installId,
                osType,
                userId: normalizeOptional(readCell('user_id')),
                orderId: normalizeOptional(readCell('order_id')),
                occurredAt: normalizeOptional(readCell('occurred_at')),
            });
        }

        return rows;
    }

    /**
     * Reads `analytics_productevent` rows strictly matching a specific `installId`.
     */
    async listProductEventsByInstallId(installId: string, allowRelogin = true): Promise<DjangoProductEventRow[]> {
        const rows = await this.listRecentProductEvents({ installId, allowRelogin });
        const target = installId.toLowerCase();
        return rows.filter((r) => r.installId.toLowerCase() === target);
    }

    /**
     * Searches Django Admin `/notification/device/?q=<query>` and returns whether the `app_version`
     * column is rendered along with parsed device rows (used to verify Redmine #23382 admin visibility).
     */
    async listNotificationDevices(
        query: string,
        allowRelogin = true
    ): Promise<{ hasAppVersionColumn: boolean; rows: DjangoNotificationDeviceRow[] }> {
        await this.login();
        const url = `${this.baseUrl}/notification/device/?q=${encodeURIComponent(query)}`;

        const res = await this.fetchWithNetworkRetry(url, {
            headers: { Cookie: this.getCookieHeader() },
            redirect: 'manual',
        });
        this.absorbCookies(res);

        if (res.status === 302) {
            const location = res.headers.get('location') ?? '';
            if (location.includes('/login/') && allowRelogin) {
                this.loggedIn = false;
                return this.listNotificationDevices(query, false);
            }
            throw new Error(`Django Admin GET /notification/device/ redirected unexpectedly to "${location}"`);
        }
        if (!res.ok) {
            throw new Error(`Django Admin GET /notification/device/ failed (HTTP ${res.status})`);
        }

        const html = await res.text();
        const hasAppVersionColumn = /class="[^"]*\bcolumn-app_version\b[^"]*"/i.test(html);
        const tbodyMatch = html.match(/<tbody>([\s\S]*?)<\/tbody>/i);
        if (!tbodyMatch) {
            return { hasAppVersionColumn, rows: [] };
        }

        const stripHtml = (raw: string): string =>
            raw
                .replace(/<[^>]+>/g, '')
                .replace(/&nbsp;/g, ' ')
                .replace(/&amp;/g, '&')
                .trim();

        const normalizeOptional = (val: string): string | null => (!val || val === '-' || val === '—' ? null : val);

        const rows: DjangoNotificationDeviceRow[] = [];
        const trMatches = tbodyMatch[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi);
        for (const trMatch of trMatches) {
            const trHtml = trMatch[1];
            const idMatch = trHtml.match(/\/notification\/device\/([0-9a-f-]{36})\/change\//i);
            if (!idMatch) {
                continue;
            }
            const readCell = (field: string): string => {
                const m = trHtml.match(
                    new RegExp(
                        `<(?:th|td)[^>]*class="[^"]*\\bfield-${field}\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/(?:th|td)>`,
                        'i'
                    )
                );
                return m ? stripHtml(m[1]) : '';
            };
            const activeMatch = trHtml.match(
                /<td[^>]*class="[^"]*\bfield-active\b[^"]*"[^>]*>[\s\S]*?alt="(True|False)"/i
            );
            rows.push({
                id: idMatch[1],
                deviceType: readCell('device_type'),
                appVersion: normalizeOptional(readCell('app_version')),
                active: activeMatch ? activeMatch[1].toLowerCase() === 'true' : null,
            });
        }

        return { hasAppVersionColumn, rows };
    }

    /**
     * Physically deletes an Order (and its cascaded shifts/logs) from the database via Django Admin's
     * `/order/order/<uuid>/delete/` confirmation POST.
     * On `TEST_ENV=prod`, strictly requires `ownership.expectedClientId` === `ownership.actualClientId`
     * so only orders belonging to the dedicated QA test company can ever be deleted.
     */
    async hardDeleteOrder(
        orderId: string,
        allowRelogin = true,
        ownership?: { expectedClientId?: string; actualClientId?: string }
    ): Promise<'hard_deleted' | 'not_found'> {
        if (this.isProd) {
            const expected = ownership?.expectedClientId?.trim();
            const actual = ownership?.actualClientId?.trim();
            if (!expected || !actual || expected !== actual) {
                throw new Error(
                    `Refusing PROD hard-delete of order ${orderId}: client ownership check failed ` +
                        `(expected=${expected || 'MISSING'}, actual=${actual || 'MISSING'})`
                );
            }
        }
        await this.login();
        const deleteUrl = `${this.baseUrl}/order/order/${orderId}/delete/`;

        const getRes = await fetch(deleteUrl, {
            headers: { Cookie: this.getCookieHeader() },
            redirect: 'manual',
            signal: AbortSignal.timeout(DjangoAdminApi.REQUEST_TIMEOUT_MS),
        });
        this.absorbCookies(getRes);

        if (getRes.status === 302) {
            const location = getRes.headers.get('location') ?? '';
            if (location.includes('/login/')) {
                if (!allowRelogin) {
                    throw new Error(`Django Admin session expired during GET delete confirmation for ${orderId}`);
                }
                this.loggedIn = false;
                return this.hardDeleteOrder(orderId, false, ownership);
            }
            return 'not_found';
        }
        if (getRes.status === 404) {
            return 'not_found';
        }
        if (!getRes.ok) {
            throw new Error(`Django Admin GET delete confirmation for ${orderId} failed (HTTP ${getRes.status})`);
        }

        const html = await getRes.text();
        const csrf = this.extractCsrfToken(html);

        const postRes = await fetch(deleteUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                Cookie: this.getCookieHeader(),
                Referer: deleteUrl,
            },
            body: new URLSearchParams({
                csrfmiddlewaretoken: csrf,
                post: 'yes',
            }).toString(),
            redirect: 'manual',
            signal: AbortSignal.timeout(DjangoAdminApi.REQUEST_TIMEOUT_MS),
        });
        this.absorbCookies(postRes);

        const postLocation = postRes.headers.get('location') ?? '';
        if (postRes.status !== 302 || postLocation.includes('/login/')) {
            throw new Error(
                `Django Admin POST hard-delete for ${orderId} failed (HTTP ${postRes.status}, location="${postLocation}")`
            );
        }
        return 'hard_deleted';
    }
}
