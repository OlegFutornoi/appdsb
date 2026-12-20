export interface RangeCase {
    start: string;
    end: string;
    rate?: unknown;
    night: boolean;
    offset?: number;
    date?: string;
    days?: number;
    suppliedNight?: boolean;
}

export const mixedRanges: readonly RangeCase[] = [
    { start: '08:00', end: '16:00', rate: '120', night: false },
    { start: '20:00', end: '04:00', rate: '180', night: true, offset: 1 },
];
export const inheritedRanges: readonly RangeCase[] = [
    { start: '08:00', end: '16:00', night: false },
    { start: '20:00', end: '04:00', rate: '180', night: true, offset: 1 },
];
export const nightCases: readonly RangeCase[] = [
    { start: '03:00', end: '15:00', night: true },
    { start: '20:00', end: '07:00', night: true },
    { start: '00:00', end: '06:00', night: true },
    { start: '02:59', end: '03:01', night: true },
];
export const dayCases: readonly RangeCase[] = [
    { start: '08:00', end: '20:00', night: false },
    { start: '22:00', end: '02:00', night: false },
    { start: '22:00', end: '03:00', night: false },
    { start: '00:00', end: '03:00', night: false },
    { start: '03:01', end: '15:00', night: false },
];
export const endBoundaryCases: readonly RangeCase[] = [
    { start: '22:00', end: '02:59:59', night: false },
    { start: '22:00', end: '03:00:00', night: false },
    { start: '22:00', end: '03:00:01', night: true },
];
export const startBoundaryCases: readonly RangeCase[] = [
    { start: '02:59:59', end: '15:00', night: true },
    { start: '03:00:00', end: '15:00', night: true },
    { start: '03:00:01', end: '15:00', night: false },
];
export const invalidRates = ['bad', {}, [], true, 'NaN', 'null', 'undefined', '\u200B'] as const;
export const rejectedBoundaries = [null, '0.001', '100000000.00'] as const;
export const acceptedBoundaries = [
    { rate: '0', effective: '100.00' },
    { rate: '0.01', effective: '0.01' },
    { rate: '99999999.99', effective: '99999999.99' },
] as const;
export const createBoundaryCases = [{ rate: null, effective: '100.00' }, ...acceptedBoundaries] as const;

export function nextTransitionDate(month: number): string {
    const now = new Date();
    let year = now.getUTCFullYear();
    let date = new Date(Date.UTC(year, month + 1, 0, 12));
    date.setUTCDate(date.getUTCDate() - date.getUTCDay());
    if (date <= now) {
        year += 1;
        date = new Date(Date.UTC(year, month + 1, 0, 12));
        date.setUTCDate(date.getUTCDate() - date.getUTCDay());
    }
    return date.toISOString().slice(0, 10);
}

export function autumnIntervals(): Array<{ start: string; end: string; night: boolean }> {
    const date = nextTransitionDate(9);
    return [
        { start: `${date}T02:30:00+03:00`, end: `${date}T03:30:00+03:00`, night: true },
        { start: `${date}T03:30:00+03:00`, end: `${date}T03:30:00+02:00`, night: true },
        { start: `${date}T02:30:00+03:00`, end: `${date}T04:00:00+02:00`, night: true },
        { start: `${date}T04:00:00+02:00`, end: `${date}T05:00:00+02:00`, night: false },
        { start: `${date}T02:30:00+03:00`, end: `${date}T03:00:00+03:00`, night: false },
        { start: `${date}T03:30:00+03:00`, end: `${date}T03:00:00+02:00`, night: false },
        { start: `${date}T02:30:00+03:00`, end: `${date}T03:00:00+02:00`, night: true },
    ];
}
