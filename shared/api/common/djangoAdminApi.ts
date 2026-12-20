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

export interface DjangoContractorShiftTransitionRow {
    id: string;
    trigger: string;
    fromState: string;
    toState: string;
    description: string;
    createdAt: string;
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
     * Reads `ContractorShiftTransition` rows from Django Admin for a given `contractor_shift` UUID.
     * Used in non-prod tests to verify audit trail integrity (#23615).
     */
    async listContractorShiftTransitions(
        contractorShiftId: string,
        allowRelogin = true
    ): Promise<DjangoContractorShiftTransitionRow[]> {
        await this.login();
        const url = `${this.baseUrl}/contractor/contractorshifttransition/?contractor_shift__id__exact=${encodeURIComponent(contractorShiftId)}`;
        const res = await this.fetchWithNetworkRetry(url, {
            headers: { Cookie: this.getCookieHeader() },
            redirect: 'manual',
        });
        this.absorbCookies(res);

        if (res.status === 302) {
            const location = res.headers.get('location') ?? '';
            if (location.includes('/login/')) {
                if (!allowRelogin) {
                    throw new Error(
                        `Django Admin session expired during GET /contractor/contractorshifttransition/?contractor_shift__id__exact=${contractorShiftId}`
                    );
                }
                this.loggedIn = false;
                return this.listContractorShiftTransitions(contractorShiftId, false);
            }
            throw new Error(`Django Admin unexpected redirect (302 -> ${location})`);
        }
        if (!res.ok) {
            throw new Error(`Django Admin GET /contractor/contractorshifttransition/ failed (HTTP ${res.status})`);
        }

        const html = await res.text();
        const tbodyMatch = html.match(/<table id="result_list"[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/i);
        if (!tbodyMatch) {
            return [];
        }
        const rows: DjangoContractorShiftTransitionRow[] = [];
        for (const trMatch of tbodyMatch[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
            const trHtml = trMatch[1];
            const idMatch = trHtml.match(/name="_selected_action"\s+value="([^"]+)"/i);
            const cellValues = [
                ...trHtml.matchAll(/<(?:td|th)\b[^>]*class="[^"]*field-([^"\s]+)[^"]*"[^>]*>([\s\S]*?)<\/(?:td|th)>/gi),
            ].reduce<Record<string, string>>((acc, m) => {
                acc[m[1]] = DjangoAdminApi.decodeHtmlEntities(
                    m[2]
                        .replace(/<[^>]+>/g, ' ')
                        .replace(/\s+/g, ' ')
                        .trim()
                );
                return acc;
            }, {});
            rows.push({
                id: idMatch?.[1] ?? '',
                trigger: cellValues.trigger ?? '',
                fromState: cellValues.from_state ?? '',
                toState: cellValues.to_state ?? '',
                description: cellValues.description ?? '',
                createdAt: cellValues.created_at ?? '',
            });
        }
        return rows;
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
     * column is rendered along with parsed device rows (Redmine #23382).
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

    private static decodeHtmlEntities(value: string): string {
        return value
            .replace(/&quot;/g, '"')
            .replace(/&#x27;|&#39;/g, "'")
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&amp;/g, '&');
    }

    static parseHtmlFormFields(formHtml: string): URLSearchParams {
        const params = new URLSearchParams();

        const readAttr = (tag: string, attr: string): string | null => {
            const match = tag.match(new RegExp(`\\b${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
            if (!match) return null;
            return DjangoAdminApi.decodeHtmlEntities(match[1] ?? match[2] ?? match[3] ?? '');
        };

        const hasBoolAttr = (tag: string, attr: string): boolean =>
            new RegExp(`\\b${attr}(?:\\s*=|\\s|>|\\/|$)`, 'i').test(tag);

        for (const match of formHtml.matchAll(/<input\b[^>]*>/gi)) {
            const tag = match[0];
            if (hasBoolAttr(tag, 'disabled')) continue;
            const name = readAttr(tag, 'name');
            if (!name || name.includes('__prefix__')) continue;
            const type = (readAttr(tag, 'type') ?? 'text').toLowerCase();
            if (type === 'submit' || type === 'button' || type === 'image' || type === 'reset' || type === 'file') {
                continue;
            }
            if (type === 'checkbox' || type === 'radio') {
                if (!hasBoolAttr(tag, 'checked')) continue;
                params.append(name, readAttr(tag, 'value') ?? 'on');
                continue;
            }
            params.append(name, readAttr(tag, 'value') ?? '');
        }

        for (const match of formHtml.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi)) {
            const attrs = match[1];
            const inner = match[2];
            if (hasBoolAttr(attrs, 'disabled')) continue;
            const name = readAttr(attrs, 'name');
            if (!name || name.includes('__prefix__')) continue;
            const isMultiple = hasBoolAttr(attrs, 'multiple');
            const selectedValues: string[] = [];
            for (const optMatch of inner.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)) {
                const optAttrs = optMatch[1];
                if (!hasBoolAttr(optAttrs, 'selected')) continue;
                const val = readAttr(optAttrs, 'value');
                selectedValues.push(val !== null ? val : DjangoAdminApi.decodeHtmlEntities(optMatch[2].trim()));
            }
            if (selectedValues.length > 0) {
                for (const val of isMultiple ? selectedValues : [selectedValues[0]]) {
                    params.append(name, val);
                }
            } else if (!isMultiple) {
                const firstOpt = inner.match(/<option\b([^>]*)>([\s\S]*?)<\/option>/i);
                if (firstOpt) {
                    const val = readAttr(firstOpt[1], 'value');
                    params.append(name, val !== null ? val : DjangoAdminApi.decodeHtmlEntities(firstOpt[2].trim()));
                }
            }
        }

        for (const match of formHtml.matchAll(/<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi)) {
            const attrs = match[1];
            const inner = match[2];
            if (hasBoolAttr(attrs, 'disabled')) continue;
            const name = readAttr(attrs, 'name');
            if (!name || name.includes('__prefix__')) continue;
            params.append(name, DjangoAdminApi.decodeHtmlEntities(inner));
        }

        return params;
    }

    /**
     * Updates arbitrary form fields on any Django Admin model change page (non-prod only).
     * Unconditionally blocked on `TEST_ENV=prod` regardless of `ALLOW_PROD_HARD_DELETE`.
     */
    async updateAdminObjectFields(
        modelPath: string,
        objectId: string,
        fieldOverrides: Record<string, string>,
        allowRelogin = true
    ): Promise<void> {
        if (this.isProd) {
            throw new Error(`Refusing updateAdminObjectFields(${modelPath}/${objectId}) on TEST_ENV=prod`);
        }

        await this.login();
        const normalizedPath = modelPath.replace(/^\/+|\/+$/g, '');
        const changeUrl = `${this.baseUrl}/${normalizedPath}/${encodeURIComponent(objectId)}/change/`;
        const getRes = await this.fetchWithNetworkRetry(changeUrl, {
            headers: { Cookie: this.getCookieHeader() },
            redirect: 'manual',
        });
        this.absorbCookies(getRes);

        if (getRes.status === 302) {
            const location = getRes.headers.get('location') ?? '';
            if (location.includes('/login/')) {
                if (!allowRelogin) {
                    throw new Error(`Django Admin session expired during GET /${normalizedPath}/${objectId}/change/`);
                }
                this.loggedIn = false;
                return this.updateAdminObjectFields(modelPath, objectId, fieldOverrides, false);
            }
            throw new Error(
                `Django Admin GET /${normalizedPath}/${objectId}/change/ unexpected redirect (302 -> ${location})`
            );
        }
        if (!getRes.ok) {
            throw new Error(`Django Admin GET /${normalizedPath}/${objectId}/change/ failed (HTTP ${getRes.status})`);
        }

        const html = await getRes.text();
        const formMatch =
            html.match(/<form\b[^>]*id="(?!logout-form)[^"]*_form"[^>]*>([\s\S]*?)<\/form>/i) ??
            html.match(/<form\b[^>]*method="post"[^>]*>([\s\S]*?)<\/form>/i);
        const formHtml = formMatch ? formMatch[1] : html;

        const params = DjangoAdminApi.parseHtmlFormFields(formHtml);
        const csrf = this.extractCsrfToken(html);
        if (csrf) {
            params.set('csrfmiddlewaretoken', csrf);
        }
        for (const [key, value] of Object.entries(fieldOverrides)) {
            params.set(key, value);
        }
        params.set('_save', 'Save');

        const postRes = await this.fetchWithNetworkRetry(changeUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                Cookie: this.getCookieHeader(),
                Referer: changeUrl,
            },
            body: params.toString(),
            redirect: 'manual',
        });
        this.absorbCookies(postRes);

        const postLocation = postRes.headers.get('location') ?? '';
        if (postRes.status !== 302 || postLocation.includes('/login/')) {
            const bodyText = await postRes.text();
            const errorListMatches = [
                ...bodyText.matchAll(/<ul class="errorlist[^"]*">([\s\S]*?)<\/ul>/gi),
                ...bodyText.matchAll(/<p class="errornote">([\s\S]*?)<\/p>/gi),
            ]
                .map((m) =>
                    m[1]
                        .replace(/<[^>]+>/g, ' ')
                        .replace(/\s+/g, ' ')
                        .trim()
                )
                .filter(Boolean);
            const fieldErrMatches = [
                ...bodyText.matchAll(/class="[^"]*errors[^"]*"[\s\S]{0,400}?<li[^>]*>([\s\S]*?)<\/li>/gi),
            ]
                .map((m) =>
                    m[1]
                        .replace(/<[^>]+>/g, ' ')
                        .replace(/\s+/g, ' ')
                        .trim()
                )
                .filter(Boolean);
            const combined = [...new Set([...errorListMatches, ...fieldErrMatches])];
            const detail = combined.length > 0 ? ` | errors: ${combined.join(' ; ')}` : '';
            throw new Error(
                `Django Admin POST updateAdminObjectFields(${normalizedPath}/${objectId}) failed ` +
                    `(HTTP ${postRes.status}, location="${postLocation}"${detail})`
            );
        }
    }

    /**
     * Directly updates `ContractorShift.status` via Django Admin change form
     * (`/contractor/contractorshift/<id>/change/`) without going through contractor FSM transitions.
     * Used on non-prod environments to reproduce system/admin/Excel direct status updates (#23570 / #23510).
     * Unconditionally blocked on `TEST_ENV=prod` regardless of `ALLOW_PROD_HARD_DELETE`.
     */
    async updateContractorShiftStatus(
        contractorShiftId: string,
        newStatus: string,
        allowRelogin = true
    ): Promise<void> {
        await this.updateAdminObjectFields(
            'contractor/contractorshift',
            contractorShiftId,
            { status: newStatus },
            allowRelogin
        );
    }
}
