import type { ExplicitShiftSchedule } from '@shared/api/common/ordersApi.js';

/**
 * Single Source of Truth for DSB Dashboard `funnel.with_worked` (#23570)
 * test data: legend tokens, excluded direct statuses, BVA/security fuzz payloads,
 * and timezone-safe period helpers.
 */

export const FUNNEL_STAGE_WORKED_LABEL = 'Відпрацьовано змін';
export const FUNNEL_STAGE_RATED_LABEL = 'Підтверджено керуючим';

/**
 * Required tokens in `funnel.legends.with_worked` on `dev` (#23570):
 * "Скільки змін дійшли до завершення (completed, reported або agreed), хто б не поставив статус.
 *  Невихід, скасовано, відгук і ще призначено сюди не входять."
 */
export const WORKED_LEGEND_REQUIRED_TOKENS = ['completed', 'reported', 'agreed', 'Невихід', 'скасовано'] as const;

export const UNKNOWN_CLIENT_UUID = '00000000-0000-4000-8000-000000000001';

export type ExcludedDirectStatus = 'miss_work' | 'cancelled' | 'withdrawn';

export interface ExcludedDirectStatusCase {
    status: ExcludedDirectStatus;
    label: string;
}

export const EXCLUDED_DIRECT_STATUS_CASES: readonly ExcludedDirectStatusCase[] = [
    { status: 'miss_work', label: 'no-show (miss_work)' },
    { status: 'cancelled', label: 'cancelled before/after assignment (cancelled)' },
    { status: 'withdrawn', label: 'contractor withdrew application (withdrawn)' },
];

export interface WorkedOverviewNegativeCase {
    label: string;
    postBody: Record<string, unknown>;
    getQuery: Record<string, string>;
    expectedStatuses: number[];
}

const CURRENT_YEAR = new Date().getUTCFullYear();
const RANGE_START = `${CURRENT_YEAR}-01-01`;
const RANGE_END = `${CURRENT_YEAR}-12-31`;
const RANGE_MONTH_START = `${CURRENT_YEAR}-12-01`;

export const WORKED_OVERVIEW_BVA_CASES: readonly WorkedOverviewNegativeCase[] = [
    {
        label: 'malformed date_from string',
        postBody: { date_from: 'not-a-date', date_to: RANGE_END },
        getQuery: { date_from: 'not-a-date', date_to: RANGE_END },
        expectedStatuses: [400, 422],
    },
    {
        label: 'malformed date_to format (DD-MM-YYYY)',
        postBody: { date_from: RANGE_MONTH_START, date_to: `31-12-${CURRENT_YEAR}` },
        getQuery: { date_from: RANGE_MONTH_START, date_to: `31-12-${CURRENT_YEAR}` },
        expectedStatuses: [400, 422],
    },
    {
        label: 'malformed client UUID',
        postBody: { date_from: RANGE_START, date_to: RANGE_END, client: ['not-a-valid-uuid'] },
        getQuery: { date_from: RANGE_START, date_to: RANGE_END, client: 'not-a-valid-uuid' },
        expectedStatuses: [400, 422],
    },
    {
        label: 'reversed date range (date_from > date_to)',
        postBody: { date_from: RANGE_END, date_to: RANGE_MONTH_START },
        getQuery: { date_from: RANGE_END, date_to: RANGE_MONTH_START },
        expectedStatuses: [400, 422],
    },
];

export const WORKED_OVERVIEW_SECURITY_FUZZ_CASES: readonly WorkedOverviewNegativeCase[] = [
    {
        label: 'SQL injection in date_from',
        postBody: { date_from: `${RANGE_START}' OR '1'='1' --`, date_to: RANGE_END },
        getQuery: { date_from: `${RANGE_START}' OR '1'='1' --`, date_to: RANGE_END },
        expectedStatuses: [400, 422],
    },
    {
        label: 'XSS script tag in date_to',
        postBody: { date_from: RANGE_START, date_to: '<script>window.__xss=1</script>' },
        getQuery: { date_from: RANGE_START, date_to: '<script>window.__xss=1</script>' },
        expectedStatuses: [400, 422],
    },
    {
        label: 'oversized date_from payload (512 chars)',
        postBody: { date_from: '2'.repeat(512), date_to: RANGE_END },
        getQuery: { date_from: '2'.repeat(512), date_to: RANGE_END },
        expectedStatuses: [400, 422],
    },
    {
        label: 'SQL injection in date_to with DDL',
        postBody: { date_from: RANGE_START, date_to: `${RANGE_END}; DROP TABLE order_order;--` },
        getQuery: { date_from: RANGE_START, date_to: `${RANGE_END}; DROP TABLE order_order;--` },
        expectedStatuses: [400, 422],
    },
];

/**
 * Returns a wide `[date_from, date_to]` range (`-30d` to `+14d` in UTC YYYY-MM-DD)
 * so shifts created near midnight Kyiv always fall inside the queried dashboard window.
 */
export function getWideDashboardPeriod(daysBack = 30, daysForward = 14): { date_from: string; date_to: string } {
    const now = Date.now();
    const from = new Date(now - daysBack * 24 * 60 * 60 * 1000);
    const to = new Date(now + daysForward * 24 * 60 * 60 * 1000);
    const fmt = (d: Date): string => d.toISOString().slice(0, 10);
    return { date_from: fmt(from), date_to: fmt(to) };
}

/**
 * Builds an explicit same-day shift schedule on `dateStr` (typically `baselineOverview.period.date_to`)
 * using current Europe/Kyiv time so the shift always falls inside the default `7 дн.` dashboard window
 * even near midnight Kyiv or with a non-zero `SHIFT_START_OFFSET_MINUTES`.
 */
export function buildTodayExplicitSchedule(dateStr: string): ExplicitShiftSchedule {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).formatToParts(new Date());
    const pick = (type: string): string => parts.find((p) => p.type === type)?.value ?? '00';
    const rawHour = Number.parseInt(pick('hour') === '24' ? '00' : pick('hour'), 10);
    const rawMinute = Number.parseInt(pick('minute'), 10);
    const nowMinutes = rawHour * 60 + rawMinute;

    const startMinutes = nowMinutes + 1;
    if (startMinutes > 23 * 60 + 54) {
        throw new Error(
            `Cannot schedule a same-day shift on ${dateStr} during the 23:54-23:59 Europe/Kyiv midnight window (nowMinutes=${nowMinutes}). Retry after 00:00 Europe/Kyiv.`
        );
    }
    const endMinutes = Math.min(startMinutes + 240, 23 * 60 + 59);
    const fmtTime = (totalMinutes: number): string =>
        `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`;

    return {
        dateStr,
        startTime: fmtTime(startMinutes),
        endTime: fmtTime(endMinutes),
    };
}
