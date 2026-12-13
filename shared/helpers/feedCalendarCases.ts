/**
 * Declarative helpers, Europe/Kyiv date builders, BVA matrix, and OWASP fuzz vectors
 * for Redmine #23555 (DS Feed Header Calendar) & #23573 (BE shift_date filter + MR 677 v1 lockdown).
 */

export const KYIV_TIMEZONE = 'Europe/Kyiv';

const kyivDateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: KYIV_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

/** Formats any Date as YYYY-MM-DD in Europe/Kyiv timezone. */
export function getKyivCalendarDate(date: Date = new Date()): string {
    return kyivDateFormatter.format(date);
}

/**
 * Returns YYYY-MM-DD in Europe/Kyiv offset by `offsetDays` from `baseDate` (today by default).
 * Uses noon UTC for day arithmetic so DST transitions never shift the calendar day.
 */
export function getKyivDateOffset(offsetDays: number, baseDate: Date = new Date()): string {
    const [year, month, day] = getKyivCalendarDate(baseDate).split('-').map(Number);
    const shifted = new Date(Date.UTC(year, month - 1, day + offsetDays, 12, 0, 0));
    return getKyivCalendarDate(shifted);
}

/** Converts an API ISO-8601 timestamp into its Europe/Kyiv calendar date (YYYY-MM-DD). */
export function toKyivCalendarDateFromIso(isoTimestamp: string): string {
    const parsed = new Date(isoTimestamp);
    if (Number.isNaN(parsed.getTime())) {
        throw new Error(`Invalid ISO timestamp: "${isoTimestamp}"`);
    }
    return getKyivCalendarDate(parsed);
}

export interface KyivOrderTimeEntry {
    dateStr: string;
    startTime: string;
    endTime: string;
    orderTimeEntry: {
        shift_period: [string, string];
        shifts: Array<{ start: string; end: string; amount: number }>;
        hourly_rate: string;
    };
}

/**
 * Builds a deterministic single-day `order_time` entry in Europe/Kyiv for `today + offsetDays`.
 * Defaults to 10:00–14:00 Kyiv time so multi-day seeding avoids midnight rollover boundaries.
 */
export function buildKyivOrderTimeEntryForDay(
    offsetDays: number,
    options?: { startTime?: string; endTime?: string; hourlyRate?: string; amount?: number }
): KyivOrderTimeEntry {
    const dateStr = getKyivDateOffset(offsetDays);
    const startTime = options?.startTime ?? '10:00';
    const endTime = options?.endTime ?? '14:00';
    const hourlyRate = options?.hourlyRate ?? '200';
    const amount = options?.amount ?? 1;

    return {
        dateStr,
        startTime,
        endTime,
        orderTimeEntry: {
            shift_period: [dateStr, dateStr],
            shifts: [{ start: startTime, end: endTime, amount }],
            hourly_rate: hourlyRate,
        },
    };
}

/**
 * Builds an overnight Europe/Kyiv `order_time` entry starting late on `today + startOffsetDays`
 * (default 23:00 -> 03:00 next day). Used to verify MR 676 day-start classification.
 */
export function buildKyivNightShiftOrderTimeEntry(
    startOffsetDays: number,
    options?: { startTime?: string; endTime?: string; hourlyRate?: string; amount?: number }
): KyivOrderTimeEntry {
    return buildKyivOrderTimeEntryForDay(startOffsetDays, {
        startTime: options?.startTime ?? '23:00',
        endTime: options?.endTime ?? '03:00',
        hourlyRate: options?.hourlyRate,
        amount: options?.amount,
    });
}

export interface FeedCalendarDateBvaCase {
    readonly id: string;
    readonly shiftDate: string;
    readonly expectedStatus: 200 | 400;
    readonly expectEmpty: boolean;
    readonly description: string;
}

/**
 * Dynamic BVA cases for `GET /v2/orders/order/open/?shift_date=...`.
 * Past and far-future valid dates are computed relative to today in Europe/Kyiv.
 */
export function getFeedCalendarDateBvaCases(): readonly FeedCalendarDateBvaCase[] {
    const todayIso = getKyivCalendarDate();
    const [year, month, day] = todayIso.split('-');
    const pastDate = getKyivDateOffset(-1825);
    const farFutureDate = getKyivDateOffset(3650);

    return [
        {
            id: 'empty-shift-date',
            shiftDate: '',
            expectedStatus: 200,
            expectEmpty: false,
            description: 'Empty shift_date= query param is ignored gracefully (200 unfiltered)',
        },
        {
            id: 'whitespace-shift-date',
            shiftDate: '   ',
            expectedStatus: 400,
            expectEmpty: false,
            description: 'Whitespace-only shift_date returns 400 validation error',
        },
        {
            id: 'dmy-format',
            shiftDate: `${day}-${month}-${year}`,
            expectedStatus: 400,
            expectEmpty: false,
            description: 'DD-MM-YYYY format is rejected with 400 Enter a valid date.',
        },
        {
            id: 'impossible-feb-30',
            shiftDate: `${year}-02-30`,
            expectedStatus: 400,
            expectEmpty: false,
            description: 'Impossible calendar date (Feb 30) returns 400',
        },
        {
            id: 'invalid-month-13',
            shiftDate: `${year}-13-01`,
            expectedStatus: 400,
            expectEmpty: false,
            description: 'Out-of-range month 13 returns 400',
        },
        {
            id: 'alphabetic-invalid',
            shiftDate: 'invalid',
            expectedStatus: 400,
            expectEmpty: false,
            description: 'Non-date string "invalid" returns 400',
        },
        {
            id: 'past-date-5y-ago',
            shiftDate: pastDate,
            expectedStatus: 200,
            expectEmpty: true,
            description: 'Valid past date (~5y ago) returns 200 with empty results',
        },
        {
            id: 'far-future-10y-ahead',
            shiftDate: farFutureDate,
            expectedStatus: 200,
            expectEmpty: true,
            description: 'Valid far-future date (~10y ahead) returns 200 with empty results',
        },
    ];
}

export interface FeedCalendarFuzzCase {
    readonly id: string;
    readonly payload: string;
    readonly expectedStatuses: readonly number[];
    readonly description: string;
}

/** OWASP API security fuzz vectors for `shift_date` (MUST execute inside @mutating block). */
export const FEED_CALENDAR_SECURITY_FUZZ_CASES: readonly FeedCalendarFuzzCase[] = [
    {
        id: 'sqli-or-true',
        payload: "' OR '1'='1",
        expectedStatuses: [200, 400, 422],
        description: 'SQLi tautology in shift_date must be rejected without 5xx or leak',
    },
    {
        id: 'sqli-union',
        payload: "' UNION SELECT NULL,NULL--",
        expectedStatuses: [200, 400, 422],
        description: 'SQLi UNION in shift_date must be rejected without DB error leak',
    },
    {
        id: 'xss-script',
        payload: '<script>alert(1)</script>',
        expectedStatuses: [200, 400, 422],
        description: 'XSS payload in shift_date must not trigger 500 or reflection',
    },
    {
        id: 'path-traversal',
        payload: '../../etc/passwd',
        expectedStatuses: [200, 400, 422],
        description: 'Path traversal payload in shift_date must return clean 400',
    },
    {
        id: 'crlf-injection',
        payload: '2026-12-13\r\nX-Injected: true',
        expectedStatuses: [200, 400, 422],
        description: 'CRLF injection in shift_date must be rejected cleanly',
    },
    {
        id: 'oversized-10kb',
        payload: '2'.repeat(10_240),
        expectedStatuses: [400, 414, 422],
        description: 'Oversized 10KB shift_date string must return 400/414/422 (never 5xx)',
    },
];

export interface Mr677LockedEndpointSpec {
    readonly id: string;
    readonly path: string;
    readonly description: string;
}

/** MR 677 (#23573): legacy v1 order endpoints locked down for anonymous / unauthorized callers. */
export function buildMr677LockedV1Endpoints(orderId: string): readonly Mr677LockedEndpointSpec[] {
    return [
        {
            id: 'v1-orders-list',
            path: '/v1/orders/order/',
            description: 'GET /v1/orders/order/ must be locked down for anonymous/unauthorized callers',
        },
        {
            id: 'v1-open-orders',
            path: '/v1/orders/order/open/',
            description: 'GET /v1/orders/order/open/ must be locked down for anonymous/unauthorized callers',
        },
        {
            id: 'v1-order-detail',
            path: `/v1/orders/order/${orderId}/`,
            description: 'GET /v1/orders/order/{id}/ must be locked down for anonymous/unauthorized callers',
        },
        {
            id: 'v1-order-shifts',
            path: `/v1/orders/order/${orderId}/shifts/`,
            description: 'GET /v1/orders/order/{id}/shifts/ must be locked down for anonymous/unauthorized callers',
        },
    ];
}

/** MR 677 (#23573): v2 public order endpoints that remain accessible (200) to guests without PII leaks. */
export function buildMr677PublicV2Endpoints(orderId: string): readonly Mr677LockedEndpointSpec[] {
    return [
        {
            id: 'v2-open-orders',
            path: '/v2/orders/order/open/',
            description: 'Guest GET /v2/orders/order/open/ must return 200',
        },
        {
            id: 'v2-order-detail',
            path: `/v2/orders/order/${orderId}/`,
            description: 'Guest GET /v2/orders/order/{id}/ must return 200',
        },
        {
            id: 'v2-order-shifts',
            path: `/v2/orders/order/${orderId}/shifts/`,
            description: 'Guest GET /v2/orders/order/{id}/shifts/ must return 200',
        },
    ];
}

/**
 * Recursively asserts that a public or contractor-facing order/shifts payload
 * does not expose HR `contacts` (`email`/`phone`), `created_by` PII, or non-empty `accepted_contractor_shifts`.
 */
export function assertNoHrPiiOrQrShiftLeak(payload: unknown, context: string): void {
    const walk = (node: unknown, path: string): void => {
        if (Array.isArray(node)) {
            for (let i = 0; i < node.length; i += 1) {
                walk(node[i], `${path}[${i}]`);
            }
            return;
        }
        if (node === null || typeof node !== 'object') {
            return;
        }
        const record = node as Record<string, unknown>;
        if ('accepted_contractor_shifts' in record) {
            const shifts = record.accepted_contractor_shifts;
            if (Array.isArray(shifts) && shifts.length > 0) {
                throw new Error(`${context}: leaked non-empty accepted_contractor_shifts at ${path}`);
            }
        }
        if ('created_by' in record && record.created_by !== null && record.created_by !== undefined) {
            throw new Error(`${context}: leaked created_by PII at ${path}`);
        }
        if ('contacts' in record && Array.isArray(record.contacts) && record.contacts.length > 0) {
            for (const contact of record.contacts) {
                if (contact && typeof contact === 'object') {
                    const c = contact as Record<string, unknown>;
                    if (c.phone || c.email) {
                        throw new Error(`${context}: leaked HR contact PII (phone/email) at ${path}.contacts`);
                    }
                }
            }
        }
        for (const [key, value] of Object.entries(record)) {
            walk(value, `${path}.${key}`);
        }
    };
    walk(payload, 'root');
}

const UK_WEEKDAYS_SHORT = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'] as const;

/**
 * Formats a Europe/Kyiv offset day into the exact iOS accessibility label rendered
 * by the DS feed header calendar strip (e.g. `"Нд 13"`, `"Пн 14"`).
 */
export function formatKyivCalendarButtonLabel(offsetDays: number, baseDate: Date = new Date()): string {
    const dateStr = getKyivDateOffset(offsetDays, baseDate);
    const [year, month, day] = dateStr.split('-').map(Number);
    const utcDay = new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).getUTCDay();
    return `${UK_WEEKDAYS_SHORT[utcDay]} ${day}`;
}

/** Generates consecutive iOS calendar button labels starting at `startOffset` for `count` days. */
export function getKyivCalendarButtonLabels(
    startOffset: number,
    count: number,
    baseDate: Date = new Date()
): readonly string[] {
    return Array.from({ length: count }, (_, idx) => formatKyivCalendarButtonLabel(startOffset + idx, baseDate));
}
