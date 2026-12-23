export interface ShiftRateTimeWindow {
    readonly id: string;
    readonly start: string;
    readonly end: string;
    readonly rate: number;
    readonly expectedNight: boolean;
    readonly dayOffset?: number;
}

export interface CrmRateBvaCase {
    readonly id: string;
    readonly input: string;
    readonly expectedValid: boolean;
    readonly expectedNumeric?: number;
    readonly reason: string;
}

export const SHIFT_RATE_NIGHT_BOUNDARY_CASES: readonly ShiftRateTimeWindow[] = [
    { id: 'end-at-0300-day', start: '22:00', end: '03:00', rate: 210, expectedNight: false, dayOffset: 10 },
    { id: 'daytime-0800-2000', start: '08:00', end: '20:00', rate: 220, expectedNight: false, dayOffset: 11 },
    { id: 'start-at-0300-night', start: '03:00', end: '15:00', rate: 330, expectedNight: true, dayOffset: 12 },
    { id: 'cross-0300-night', start: '20:00', end: '07:00', rate: 361, expectedNight: true, dayOffset: 13 },
];

export const D1_MIXED_SHIFTS: readonly ShiftRateTimeWindow[] = [
    { id: 'day', start: '08:00', end: '16:00', rate: 201, expectedNight: false, dayOffset: 10 },
    { id: 'night', start: '20:00', end: '07:00', rate: 361, expectedNight: true, dayOffset: 11 },
];

export const D2_SINGLE_RATE_SHIFTS: readonly ShiftRateTimeWindow[] = [
    { id: 'day-1', start: '09:00', end: '17:00', rate: 250, expectedNight: false, dayOffset: 10 },
    { id: 'day-2', start: '10:00', end: '18:00', rate: 250, expectedNight: false, dayOffset: 11 },
];

export const D3_SAME_TIME_DIFF_RATE_SHIFTS: readonly ShiftRateTimeWindow[] = [
    { id: 'same-time-low', start: '09:00', end: '17:00', rate: 210, expectedNight: false, dayOffset: 10 },
    { id: 'same-time-high', start: '09:00', end: '17:00', rate: 310, expectedNight: false, dayOffset: 11 },
];

export const D5_PREMODERATION_SHIFTS: readonly ShiftRateTimeWindow[] = [
    { id: 'premod-low', start: '08:00', end: '16:00', rate: 180, expectedNight: false, dayOffset: 10 },
    { id: 'premod-high', start: '20:00', end: '07:00', rate: 420, expectedNight: true, dayOffset: 11 },
];

export const CRM_RATE_VALID_BVA_CASES: readonly CrmRateBvaCase[] = [
    { id: 'min-valid-1', input: '1', expectedValid: true, expectedNumeric: 1, reason: 'Minimum positive integer rate' },
    {
        id: 'max-valid-9999',
        input: '9999',
        expectedValid: true,
        expectedNumeric: 9999,
        reason: 'Maximum 4-digit integer rate',
    },
];

export const CRM_RATE_INVALID_BVA_CASES: readonly CrmRateBvaCase[] = [
    { id: 'five-digits', input: '10000', expectedValid: false, reason: 'More than 4 digits is forbidden' },
    { id: 'decimal-rate', input: '200.5', expectedValid: false, reason: 'Fractional rate is forbidden' },
    { id: 'letters', input: 'abc', expectedValid: false, reason: 'Non-numeric text is forbidden' },
    { id: 'zero-rate', input: '0', expectedValid: false, reason: 'Zero rate is forbidden' },
];

export const CRM_SHIFT_RATE_XSS_PAYLOAD = '"><img src=x onerror="window.__xssTriggered=true">';

export function formatShiftIntervalRate(start: string, end: string, rate: number): string {
    return `${start} – ${end} — ${rate} ₴/год`;
}

export function formatRateRange(min: number, max: number): string {
    return min === max ? `${min} ₴/год` : `${min} – ${max} ₴/год`;
}
