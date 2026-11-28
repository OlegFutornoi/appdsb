import { getEnv } from '@config/env.js';

export interface ShiftTimingConfig {
    /** Minutes from `now` to shift `date_start` (today, immediate start). */
    startOffsetMinutes: number;
    /** Planned shift duration in hours. */
    durationHours: number;
    /** Number of consecutive shift days (1 = today only). */
    daysCount: number;
    /** Seconds contractor remains in `working` state before `stop`. */
    workHoldSeconds: number;
    /** Whether to delete created contractor + order at the end of the test (--cleanup). Default: false. */
    cleanupAfterTest: boolean;
}

export interface ComputedShiftSchedule {
    /** Start date YYYY-MM-DD in Europe/Kyiv timezone. */
    startDate: string;
    /** End date YYYY-MM-DD in Europe/Kyiv timezone. */
    endDate: string;
    /** Start time HH:MM in Europe/Kyiv timezone. */
    startTime: string;
    /** End time HH:MM in Europe/Kyiv timezone. */
    endTime: string;
    /** Array [startDate, endDate] for POST /v1/orders/external/ order_time.shift_period. */
    shiftPeriod: [string, string];
    /** Planned start timestamp (UTC Date). */
    plannedStartUtc: Date;
    /** Planned end timestamp (UTC Date). */
    plannedEndUtc: Date;
}

/**
 * Centralized timing configuration for all shift & E2E integration tests.
 * Override globally via .env / .env.<env> / CLI env vars, or per-test via overrides.
 */
export function getShiftTestConfig(overrides?: Partial<ShiftTimingConfig>): ShiftTimingConfig {
    const env = getEnv();
    return {
        startOffsetMinutes: overrides?.startOffsetMinutes ?? env.SHIFT_START_OFFSET_MINUTES,
        durationHours: overrides?.durationHours ?? env.SHIFT_DURATION_HOURS,
        daysCount: overrides?.daysCount ?? env.SHIFT_DAYS_COUNT,
        workHoldSeconds: overrides?.workHoldSeconds ?? env.SHIFT_WORK_HOLD_SECONDS,
        cleanupAfterTest: overrides?.cleanupAfterTest ?? env.CLEANUP_AFTER_TEST,
    };
}

function formatInKyiv(date: Date): { date: string; time: string } {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).formatToParts(date);

    const pick = (type: string): string => parts.find((p) => p.type === type)?.value ?? '00';
    const hour = pick('hour') === '24' ? '00' : pick('hour');
    return {
        date: `${pick('year')}-${pick('month')}-${pick('day')}`,
        time: `${hour}:${pick('minute')}`,
    };
}

/**
 * Builds today's (or multi-day) shift schedule in Europe/Kyiv timezone,
 * matching how POST /v1/orders/external/ interprets order_time.
 */
export function buildShiftSchedule(overrides?: Partial<ShiftTimingConfig>): ComputedShiftSchedule {
    const cfg = getShiftTestConfig(overrides);
    const now = new Date();
    const plannedStartUtc = new Date(now.getTime() + cfg.startOffsetMinutes * 60 * 1000);
    const plannedEndUtc = new Date(plannedStartUtc.getTime() + cfg.durationHours * 60 * 60 * 1000);
    const lastDayUtc = new Date(plannedStartUtc.getTime() + (cfg.daysCount - 1) * 24 * 60 * 60 * 1000);

    const startFmt = formatInKyiv(plannedStartUtc);
    const endFmt = formatInKyiv(plannedEndUtc);
    const lastDayFmt = formatInKyiv(lastDayUtc);

    // Prevent midnight rollover invalidating same-day shifts when running after ~20:00 Kyiv time
    const safeEndTime = cfg.daysCount === 1 && endFmt.date !== startFmt.date ? '23:55' : endFmt.time;

    return {
        startDate: startFmt.date,
        endDate: lastDayFmt.date,
        startTime: startFmt.time,
        endTime: safeEndTime,
        shiftPeriod: [startFmt.date, lastDayFmt.date],
        plannedStartUtc,
        plannedEndUtc,
    };
}
