import { buildShiftSchedule, type ShiftTimingConfig } from '@config/shiftTestConfig.js';
import type { ExplicitShiftSchedule } from '@shared/api/common/ordersApi.js';

export const NON_EXISTENT_LUNCH_ORDER_ID = '00000000-0000-4000-8000-000000000000';

export interface BaseExternalOrderPayloadParams {
    clientId: string;
    categoryId: string;
    categoryName: string;
    testId: string;
    hourlyRate?: string;
    explicitSchedule?: ExplicitShiftSchedule;
    timingOverrides?: Partial<ShiftTimingConfig>;
    extraFields?: Record<string, unknown>;
}

/** Builds a valid POST /v1/orders/external/ payload matching OrderCreate for raw/negative probes. */
export function buildBaseExternalOrderPayload(params: BaseExternalOrderPayloadParams): Record<string, unknown> {
    const baseSchedule = buildShiftSchedule(params.timingOverrides);
    const schedule = params.explicitSchedule
        ? {
              ...baseSchedule,
              startDate: params.explicitSchedule.dateStr,
              endDate: params.explicitSchedule.dateStr,
              shiftPeriod: [params.explicitSchedule.dateStr, params.explicitSchedule.dateStr] as [string, string],
              startTime: params.explicitSchedule.startTime,
              endTime: params.explicitSchedule.endTime,
          }
        : baseSchedule;
    const hourlyRate = params.hourlyRate ?? '200';

    return {
        client: params.clientId,
        category: params.categoryId,
        name: params.categoryName,
        short_description: `AQATEST ${params.testId}`,
        job_responsibilities: 'AQATEST lunch parameter verification',
        gender: 'any',
        age_from: 18,
        age_to: 60,
        hourly_rate: hourlyRate,
        is_open: true,
        addresses: [
            {
                city: 'Київ',
                street: 'Хрещатик',
                house_number: '1',
            },
        ],
        order_time: [
            {
                shift_period: schedule.shiftPeriod,
                shifts: [
                    {
                        start: schedule.startTime,
                        end: schedule.endTime,
                        amount: 1,
                    },
                ],
                hourly_rate: hourlyRate,
            },
        ],
        ...(params.extraFields ?? {}),
    };
}

/** Compares Django DecimalField values ("150.50" vs "150.5" vs 150.5) strictly within 2 decimal places. */
export function assertDecimalEquals(
    actual: string | number | null | undefined,
    expected: string | number,
    context: string
): void {
    if (actual === null || actual === undefined) {
        throw new Error(`${context}: expected decimal ${String(expected)}, got ${String(actual)}`);
    }
    const actualNum = Number(actual);
    const expectedNum = Number(expected);
    if (!Number.isFinite(actualNum) || !Number.isFinite(expectedNum)) {
        throw new Error(
            `${context}: non-finite decimal comparison actual=${String(actual)} expected=${String(expected)}`
        );
    }
    if (Math.round(actualNum * 100) !== Math.round(expectedNum * 100)) {
        throw new Error(`${context}: expected decimal ${String(expected)}, got ${String(actual)}`);
    }
}

/** Extracts an order UUID from an unexpected 200/201 response body for safety-net cleanup (AP-007). */
export function extractCreatedOrderId(data: unknown): string | undefined {
    if (!data || typeof data !== 'object' || !('id' in data)) {
        return undefined;
    }
    const id = (data as { id?: unknown }).id;
    return typeof id === 'string' && id.length > 0 ? id : undefined;
}

export const LUNCH_DURATION_VALID_BOUNDARIES: readonly number[] = [0, 32767];

export interface LunchPayloadCase {
    readonly label: string;
    readonly fields: Record<string, unknown>;
}

/** R7: OpenAPI PositiveSmallIntegerField (0..32767) invalid lunch_duration boundaries. */
export const LUNCH_DURATION_INVALID_BVA_CASES: readonly LunchPayloadCase[] = [
    { label: 'lunch_duration=-1 (below min 0)', fields: { is_lunch_paid: false, lunch_duration: -1 } },
    { label: 'lunch_duration=32768 (above max 32767)', fields: { is_lunch_paid: false, lunch_duration: 32768 } },
    { label: 'lunch_duration=999999 (far above max)', fields: { is_lunch_paid: false, lunch_duration: 999999 } },
    { label: 'lunch_duration=30.5 (float)', fields: { is_lunch_paid: false, lunch_duration: 30.5 } },
    { label: 'lunch_duration="abc" (non-numeric)', fields: { is_lunch_paid: false, lunch_duration: 'abc' } },
];

/** R7: Invalid boolean values for is_lunch_paid. */
export const LUNCH_PAID_INVALID_BVA_CASES: readonly LunchPayloadCase[] = [
    { label: 'is_lunch_paid="notabool"', fields: { is_lunch_paid: 'notabool' } },
    { label: 'is_lunch_paid=123', fields: { is_lunch_paid: 123 } },
    { label: 'is_lunch_paid=null', fields: { is_lunch_paid: null } },
];

/** OWASP API3: Mass-assignment probes sent alongside valid paid lunch parameters. */
export const LUNCH_MASS_ASSIGNMENT_CASES: readonly LunchPayloadCase[] = [
    {
        label: 'status="active" bypass attempt with paid lunch',
        fields: { is_lunch_paid: true, lunch_duration: 30, status: 'active' },
    },
    {
        label: 'is_staff/is_superuser injection with paid lunch',
        fields: {
            is_lunch_paid: true,
            lunch_duration: 30,
            is_staff: true,
            is_superuser: true,
        },
    },
];

/** OWASP API8: SQLi / XSS injection payloads in lunch fields (@mutating only). */
export const LUNCH_SECURITY_FUZZ_CASES: readonly LunchPayloadCase[] = [
    {
        label: 'SQLi in lunch_duration',
        fields: { is_lunch_paid: false, lunch_duration: '30; DROP TABLE orders_order; --' },
    },
    {
        label: 'XSS in lunch_duration',
        fields: { is_lunch_paid: false, lunch_duration: '<img src=x onerror=alert(1)>' },
    },
];
