import type { DashboardPendingItem, PendingRejectedPosition } from '@shared/api/dsb/schemas/dashboard.schema.js';

export const PENDING_TABLE_TITLE = 'Відгуки чекають підтвердження або Відхилені';
export const LEGACY_PENDING_TABLE_TITLE = 'Відгуки без рішень';
export const FUNNEL_REJECTED_OR_UNCONFIRMED_TEXT = 'відхилені або непідтверджені';

export const PENDING_TABLE_HEADERS = ['Виконавець', 'Магазин', 'Посада', 'Зміна', 'Чекає', 'Відхилено'] as const;

export const FORBIDDEN_REJECTED_BY_KEYS = ['phone', 'email', 'id', 'user_id', 'password', 'token'] as const;

export interface PendingFilterBvaCase {
    label: string;
    body: Record<string, unknown>;
    expectedStatuses: number[];
}

export const PENDING_INVALID_DATE_BVA_CASES: readonly PendingFilterBvaCase[] = [
    {
        label: 'malformed date_from string',
        body: { date_from: 'not-a-date', date_to: '2026-12-31' },
        expectedStatuses: [400, 422],
    },
    {
        label: 'malformed date_to string',
        body: { date_from: '2026-12-01', date_to: '31-12-2026' },
        expectedStatuses: [400, 422],
    },
    {
        label: 'reversed date range (date_from > date_to)',
        body: { date_from: '2026-12-31', date_to: '2026-12-01' },
        expectedStatuses: [400, 422],
    },
];

export const PENDING_PAGINATION_BVA_CASES: readonly PendingFilterBvaCase[] = [
    {
        label: 'negative limit (-1)',
        body: { limit: -1, offset: 0 },
        expectedStatuses: [200, 400, 422],
    },
    {
        label: 'zero limit (0)',
        body: { limit: 0, offset: 0 },
        expectedStatuses: [200, 400, 422],
    },
    {
        label: 'negative offset (-5)',
        body: { limit: 10, offset: -5 },
        expectedStatuses: [200, 400, 422],
    },
    {
        label: 'oversized limit (1000000)',
        body: { limit: 1_000_000, offset: 0 },
        expectedStatuses: [200, 400, 422],
    },
    {
        label: 'non-numeric limit string',
        body: { limit: 'abc', offset: 0 },
        expectedStatuses: [200, 400, 422],
    },
    {
        label: 'unknown client UUID (must not 500)',
        body: { client: ['00000000-0000-4000-8000-000000000099'] },
        expectedStatuses: [200, 400, 422],
    },
    {
        label: 'malformed client UUID',
        body: { client: ['not-a-uuid'] },
        expectedStatuses: [200, 400, 422],
    },
];

export const PENDING_SECURITY_FUZZ_CASES: readonly PendingFilterBvaCase[] = [
    {
        label: 'SQL injection in search',
        body: { search: "' OR '1'='1' --" },
        expectedStatuses: [200, 400, 422],
    },
    {
        label: 'XSS script tag in search',
        body: { search: '<script>window.__xss=1</script>' },
        expectedStatuses: [200, 400, 422],
    },
    {
        label: 'SQL injection in ordering',
        body: { ordering: 'shift_start; DROP TABLE users;--' },
        expectedStatuses: [200, 400, 422],
    },
    {
        label: 'very long search string (512 chars)',
        body: { search: 'A'.repeat(512) },
        expectedStatuses: [200, 400, 422],
    },
];

/**
 * Formats an ISO-8601 timestamp into Europe/Kyiv `DD.MM.YYYY HH:mm` (matches FE #23591 spec).
 */
export function formatKyivDateTime(isoTimestamp: string): string {
    const date = new Date(isoTimestamp);
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Kyiv',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).formatToParts(date);
    const byType = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const hour = byType.hour === '24' ? '00' : byType.hour;
    return `${byType.day}.${byType.month}.${byType.year} ${hour}:${byType.minute}`;
}

export interface PendingUiVariantCase {
    label: string;
    item: DashboardPendingItem;
    expectedRejectedTextFragments: string[];
    expectDashOnly: boolean;
}

const BASE_CLIENT = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Фора Тестова 23591',
    address: {
        id: '22222222-2222-4222-8222-222222222222',
        city: 'Київ',
        street: 'Хрещатик',
        house_number: '1',
    },
};

function makeVariantItem(
    suffix: string,
    contractorName: string,
    waitingDays: number,
    rejectedBy: { full_name: string; position: PendingRejectedPosition; rejected_at: string } | null
): DashboardPendingItem {
    return {
        contractor_shift_id: `33333333-3333-4333-8333-3333333333${suffix}`,
        contractor_id: `44444444-4444-4444-8444-4444444444${suffix}`,
        full_name: contractorName,
        client: BASE_CLIENT,
        category_name: 'Касир',
        shift_start: '2026-12-09T08:00:00Z',
        waiting_days: waitingDays,
        rejected_by: rejectedBy,
    };
}

export const PENDING_UI_RENDER_VARIANTS: readonly PendingUiVariantCase[] = [
    {
        label: 'applied (rejected_by: null -> dash)',
        item: makeVariantItem('01', 'Тестовий Очікувач', 2, null),
        expectedRejectedTextFragments: ['—'],
        expectDashOnly: true,
    },
    {
        label: 'refused by agent',
        item: makeVariantItem('02', 'Виконавець Агент', 3, {
            full_name: 'Іван Агентенко',
            position: 'агент',
            rejected_at: '2026-12-08T12:30:00Z',
        }),
        expectedRejectedTextFragments: ['Іван Агентенко', 'агент', formatKyivDateTime('2026-12-08T12:30:00Z')],
        expectDashOnly: false,
    },
    {
        label: 'refused by tenant admin',
        item: makeVariantItem('03', 'Виконавець Адмін', 1, {
            full_name: 'Олена Адміненко',
            position: 'адміністратор',
            rejected_at: '2026-12-08T14:15:00Z',
        }),
        expectedRejectedTextFragments: ['Олена Адміненко', 'адміністратор', formatKyivDateTime('2026-12-08T14:15:00Z')],
        expectDashOnly: false,
    },
    {
        label: 'refused by HR',
        item: makeVariantItem('04', 'Виконавець Ейчар', 4, {
            full_name: 'Марія Ейчаренко',
            position: 'HR',
            rejected_at: '2026-12-08T16:45:00Z',
        }),
        expectedRejectedTextFragments: ['Марія Ейчаренко', 'HR', formatKyivDateTime('2026-12-08T16:45:00Z')],
        expectDashOnly: false,
    },
    {
        label: 'refused by supervisor',
        item: makeVariantItem('05', 'Виконавець Супервайзер', 5, {
            full_name: 'Петро Супервайзеренко',
            position: 'супервайзер',
            rejected_at: '2026-12-08T18:05:00Z',
        }),
        expectedRejectedTextFragments: [
            'Петро Супервайзеренко',
            'супервайзер',
            formatKyivDateTime('2026-12-08T18:05:00Z'),
        ],
        expectDashOnly: false,
    },
    {
        label: 'refused by generic user',
        item: makeVariantItem('06', 'Виконавець Користувач', 0, {
            full_name: 'Сергій Користуваченко',
            position: 'користувач',
            rejected_at: '2026-12-08T19:20:00Z',
        }),
        expectedRejectedTextFragments: [
            'Сергій Користуваченко',
            'користувач',
            formatKyivDateTime('2026-12-08T19:20:00Z'),
        ],
        expectDashOnly: false,
    },
    {
        label: 'refused_auto by system (Система / автоматично)',
        item: makeVariantItem('07', 'Виконавець Авто', 6, {
            full_name: 'Система',
            position: 'автоматично',
            rejected_at: '2026-12-08T21:59:00Z',
        }),
        expectedRejectedTextFragments: ['Система', 'автоматично', formatKyivDateTime('2026-12-08T21:59:00Z')],
        expectDashOnly: false,
    },
    {
        label: 'XSS payload in rejected_by.full_name must render as text, not execute',
        item: makeVariantItem('08', 'Виконавець Безпека', 1, {
            full_name: '<img src=x onerror="window.__xssPending23591=1">',
            position: 'агент',
            rejected_at: '2026-12-08T10:00:00Z',
        }),
        expectedRejectedTextFragments: [
            '<img src=x onerror="window.__xssPending23591=1">',
            'агент',
            formatKyivDateTime('2026-12-08T10:00:00Z'),
        ],
        expectDashOnly: false,
    },
];
