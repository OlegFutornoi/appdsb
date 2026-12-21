export const PROMO_CAMPAIGN_TABLE_HEADERS = [
    'Кампанія',
    'Мітка в застосунку',
    'Початок',
    'Кінець',
    'Статус',
    'Локацій',
    'Змін',
    'Звіт',
    'Дії',
] as const;

export type PromoCampaignStatusKey = 'scheduled' | 'active' | 'disabled' | 'finished';

export const PROMO_STATUS_LABELS: Record<PromoCampaignStatusKey, string> = {
    scheduled: 'Запланована',
    active: 'Активна',
    disabled: 'Вимкнена',
    finished: 'Завершена',
};

export interface BadgeBoundaryCase {
    id: string;
    input: string;
    expectedLength: number;
    expectedSaved: string;
}

export const BADGE_BOUNDARY_CASES: readonly BadgeBoundaryCase[] = [
    { id: 'min-1', input: '!', expectedLength: 1, expectedSaved: '!' },
    { id: 'near-39', input: 'Б'.repeat(38) + '!', expectedLength: 39, expectedSaved: 'Б'.repeat(38) + '!' },
    { id: 'exact-40', input: 'А'.repeat(39) + '!', expectedLength: 40, expectedSaved: 'А'.repeat(39) + '!' },
    { id: 'overflow-41', input: 'Я'.repeat(40) + 'X', expectedLength: 40, expectedSaved: 'Я'.repeat(40) },
];

export const SPECIAL_SEARCH_INPUTS = [
    `AQTEST_NO_HIT_${Date.now().toString(36)}`,
    `%_'"<>\\`,
    `<img src=x onerror=alert(1)>`,
] as const;

export const CAMPAIGN_VIEWPORTS = [
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
] as const;

export function formatKyivIsoDate(offsetDays: number, baseMs = Date.now()): string {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(new Date(baseMs + offsetDays * 86_400_000));
    const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
    const month = parts.find((p) => p.type === 'month')?.value ?? '01';
    const day = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${year}-${month}-${day}`;
}

export function formatKyivDisplayDate(offsetDays: number, baseMs = Date.now()): string {
    return new Intl.DateTimeFormat('uk-UA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date(baseMs + offsetDays * 86_400_000));
}

export function isoToDisplayDate(isoDate: string): string {
    const [year, month, day] = isoDate.split('-');
    return `${day}.${month}.${year}`;
}
