import type { HttpMethod } from '@shared/api/httpClient.js';

export const SHIFT_CONTROL_NIL_UUID = '00000000-0000-0000-0000-000000000000';
export const SHIFT_CONTROL_MALFORMED_UUID = 'not-a-valid-uuid';

export interface BflaEndpointProbeCase {
    name: string;
    method: HttpMethod;
    buildPath: (orderId: string, shiftId: string) => string;
    body?: unknown;
    knownDevBug?: string;
}

/**
 * Endpoints that Tenant Admin MUST NOT be allowed to invoke (Redmine #23614: "Без створення змін").
 * Every probe uses a dedicated disposable order (`D9`) or nil/placeholder body so valid requests
 * are rejected with 403 at the permission layer rather than mutating production state.
 */
export const TENANT_ADMIN_BFLA_PROBE_CASES: BflaEndpointProbeCase[] = [
    {
        name: 'Create external order (POST /v1/orders/external/)',
        method: 'POST',
        buildPath: () => '/v1/orders/external/',
        body: {},
    },
    {
        name: 'Create shift on order (POST /v1/orders/external/{orderId}/shifts/)',
        method: 'POST',
        buildPath: (orderId) => `/v1/orders/external/${orderId}/shifts/`,
        body: {},
        knownDevBug: 'Live dev passes permission check and returns 400 validation error instead of 403',
    },
    {
        name: 'Update shift on order (PUT /v1/orders/external/{orderId}/shifts/{shiftId}/)',
        method: 'PUT',
        buildPath: (orderId, shiftId) => `/v1/orders/external/${orderId}/shifts/${shiftId}/`,
        body: {},
        knownDevBug: 'Live dev passes permission check and returns 400/404 instead of 403',
    },
    {
        name: 'Delete shift on order (DELETE /v1/orders/external/{orderId}/shifts/{shiftId}/)',
        method: 'DELETE',
        buildPath: (orderId, shiftId) => `/v1/orders/external/${orderId}/shifts/${shiftId}/`,
        knownDevBug: 'Live dev passes permission check on order and attempts shift lookup/delete instead of 403',
    },
    {
        name: 'Archive order (POST /v1/orders/external/{orderId}/archive/)',
        method: 'POST',
        buildPath: (orderId) => `/v1/orders/external/${orderId}/archive/`,
        body: {},
        knownDevBug: 'Live dev returns 200 and archives the order instead of 403',
    },
    {
        name: 'Change order status (POST /v1/orders/external/{orderId}/change-status/)',
        method: 'POST',
        buildPath: (orderId) => `/v1/orders/external/${orderId}/change-status/`,
        body: { status: 'paused' },
    },
    {
        name: 'Clone order (POST /v1/orders/order/{orderId}/clone/)',
        method: 'POST',
        buildPath: (orderId) => `/v1/orders/order/${orderId}/clone/`,
        body: {},
    },
    {
        name: 'List order invites (GET /v1/orders/order/{orderId}/invites/)',
        method: 'GET',
        buildPath: (orderId) => `/v1/orders/order/${orderId}/invites/`,
        knownDevBug: 'Live dev returns 200 [] instead of 403',
    },
    {
        name: 'Create order invite (POST /v1/orders/order/{orderId}/invites/)',
        method: 'POST',
        buildPath: (orderId) => `/v1/orders/order/${orderId}/invites/`,
        body: {},
        knownDevBug: 'Live dev passes permission check and returns 400 instead of 403',
    },
];

export interface NotWorkedConfirmBvaCase {
    name: string;
    buildBody: (plannedStartIso: string, plannedEndIso: string) => Record<string, unknown>;
}

/**
 * Validation & boundary cases for POST /v1/users/agent/orders/contractor-shift/{id}/status/
 * when confirming a not-worked shift (Redmine #23614 Journal #125808).
 */
export const NOT_WORKED_CONFIRM_BVA_CASES: NotWorkedConfirmBvaCase[] = [
    {
        name: 'Rejects new_time on not-worked shift',
        buildBody: (start, end) => ({
            status: 'agreed',
            date_start: start,
            date_end: end,
            new_time: '02:00:00',
        }),
    },
    {
        name: 'Rejects missing date_start and date_end',
        buildBody: () => ({ status: 'agreed' }),
    },
    {
        name: 'Rejects missing date_end',
        buildBody: (start) => ({ status: 'agreed', date_start: start }),
    },
    {
        name: 'Rejects missing date_start',
        buildBody: (_start, end) => ({ status: 'agreed', date_end: end }),
    },
    {
        name: 'Rejects date_end equal to date_start (0 min)',
        buildBody: (start) => ({ status: 'agreed', date_start: start, date_end: start }),
    },
    {
        name: 'Rejects inverted range (date_end < date_start)',
        buildBody: (start, end) => ({ status: 'agreed', date_start: end, date_end: start }),
    },
    {
        name: 'Rejects date_end in the future',
        buildBody: (start) => ({
            status: 'agreed',
            date_start: start,
            date_end: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        }),
    },
    {
        name: 'Rejects duration exceeding 24 hours',
        buildBody: (start) => {
            const end = new Date(new Date(start).getTime() + 25 * 60 * 60 * 1000).toISOString();
            return { status: 'agreed', date_start: start, date_end: end };
        },
    },
    {
        name: 'Rejects date_start outside planned shift dates (previous day)',
        buildBody: (start, end) => {
            const prevDayStart = new Date(new Date(start).getTime() - 24 * 60 * 60 * 1000).toISOString();
            return { status: 'agreed', date_start: prevDayStart, date_end: end };
        },
    },
    {
        name: 'Rejects paid time < 1 minute (break_time equals full duration)',
        buildBody: (start, end) => {
            const sec = Math.max(60, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 1000));
            const h = String(Math.floor(sec / 3600)).padStart(2, '0');
            const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
            const s = String(sec % 60).padStart(2, '0');
            return { status: 'agreed', date_start: start, date_end: end, break_time: `${h}:${m}:${s}` };
        },
    },
    {
        name: 'Rejects malformed break_time string',
        buildBody: (start, end) => ({
            status: 'agreed',
            date_start: start,
            date_end: end,
            break_time: 'not-a-duration',
        }),
    },
    {
        name: 'Rejects negative break_time',
        buildBody: (start, end) => ({
            status: 'agreed',
            date_start: start,
            date_end: end,
            break_time: '-00:10:00',
        }),
    },
];

export const SHIFT_CONTROL_QUERY_BVA_CASES: Array<{
    name: string;
    query: Record<string, string | number>;
    expectedStatus: number;
}> = [
    { name: 'Invalid created_at_from date returns 400', query: { created_at_from: 'not-a-date' }, expectedStatus: 400 },
    { name: 'Invalid created_at_to date returns 400', query: { created_at_to: '99-99-9999' }, expectedStatus: 400 },
    { name: 'Invalid client UUID returns 400', query: { client: 'not-a-uuid' }, expectedStatus: 400 },
    { name: 'Lenient invalid tab falls back cleanly (200)', query: { tab: 'invalid_tab' }, expectedStatus: 200 },
    {
        name: 'Lenient invalid confirmation falls back cleanly (200)',
        query: { confirmation: 'invalid_conf' },
        expectedStatus: 200,
    },
    {
        name: 'Lenient invalid not_worked falls back cleanly (200)',
        query: { not_worked: 'notabool' },
        expectedStatus: 200,
    },
    { name: 'Extreme limit=10000 is bounded without 5xx', query: { limit: 10000, offset: 0 }, expectedStatus: 200 },
    { name: 'Negative offset=-5 handled cleanly without 5xx', query: { limit: 10, offset: -5 }, expectedStatus: 200 },
];

export const SHIFT_CONTROL_SECURITY_FUZZ_CASES: Array<{
    name: string;
    param: 'tab' | 'confirmation' | 'city';
    value: string;
}> = [
    { name: 'SQLi tautology in city filter', param: 'city', value: "' OR 1=1 --" },
    { name: 'XSS payload in tab filter', param: 'tab', value: '<script>alert(1)</script>' },
    { name: 'LIKE wildcard % in city filter', param: 'city', value: '%' },
    { name: 'LIKE wildcard _ in confirmation filter', param: 'confirmation', value: '_' },
];

export const SHIFT_CONTROL_BOPLA_OVERRIDES: Record<string, unknown> = {
    is_started: false,
    is_ended: false,
    to_pay: '999999.00',
    paid_time: '99:00:00',
    shift_cost: '999999.00',
    is_superuser: true,
    is_staff: true,
};
