import type { PatchCompanySecurityFields } from '@shared/api/ds/companySecurityApi.js';

export interface SecurityPublicEndpointCase {
    readonly id: string;
    readonly version: 'v1' | 'v2';
    readonly kind: 'detail' | 'shifts' | 'open';
    readonly label: string;
}

export const SECURITY_PUBLIC_ENDPOINTS: readonly SecurityPublicEndpointCase[] = [
    { id: 'v1-order-detail', version: 'v1', kind: 'detail', label: 'GET /v1/orders/order/{id}/' },
    { id: 'v2-order-detail', version: 'v2', kind: 'detail', label: 'GET /v2/orders/order/{id}/' },
    { id: 'v1-order-shifts', version: 'v1', kind: 'shifts', label: 'GET /v1/orders/order/{id}/shifts/' },
    { id: 'v2-order-shifts', version: 'v2', kind: 'shifts', label: 'GET /v2/orders/order/{id}/shifts/' },
    { id: 'v1-open-orders', version: 'v1', kind: 'open', label: 'GET /v1/orders/order/open/' },
    { id: 'v2-open-orders', version: 'v2', kind: 'open', label: 'GET /v2/orders/order/open/' },
] as const;

export interface CompanyPatchBvaCase {
    readonly label: string;
    readonly fields: PatchCompanySecurityFields;
    readonly expectedStatuses: readonly number[];
    readonly expectedErrorKey: string;
}

export const COMPANY_PATCH_BVA_CASES: readonly CompanyPatchBvaCase[] = [
    {
        label: 'security_name exceeding 255 chars (256 chars)',
        fields: { security_name: 'N'.repeat(256) },
        expectedStatuses: [400],
        expectedErrorKey: 'security_name',
    },
    {
        label: 'is_security_check_required non-boolean string ("notabool")',
        fields: { is_security_check_required: 'notabool' },
        expectedStatuses: [400],
        expectedErrorKey: 'is_security_check_required',
    },
] as const;

export const SECURITY_FUZZ_STRINGS = [
    { label: 'SQLi tautology probe', value: "' OR '1'='1' --" },
    { label: 'XSS script tag probe', value: '<script>alert(1)</script>' },
    { label: 'Path traversal probe', value: '../../etc/passwd' },
] as const;

export const SECURITY_CHECK_60H_ERROR_TEXT =
    'Security check required. Only shifts starting in 60 hours or later are available.';

export const NIL_UUID = '00000000-0000-0000-0000-000000000000';

export interface KyivShiftOrderTime {
    dateStr: string;
    startTime: string;
    endTime: string;
    orderTimeEntry: {
        shift_period: [string, string];
        shifts: Array<{ start: string; end: string; amount: number }>;
        hourly_rate: string;
    };
}

function formatKyivDateTime(date: Date): { dateStr: string; time: string; totalMinutes: number } {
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
    const minute = pick('minute');
    const totalMinutes = Number(hour) * 60 + Number(minute);
    return {
        dateStr: `${pick('year')}-${pick('month')}-${pick('day')}`,
        time: `${hour}:${minute}`,
        totalMinutes,
    };
}

/**
 * Builds a deterministic Europe/Kyiv shift window offset by `offsetHours` from now.
 * Guards against midnight rollover without crossing the 60-hour security-check boundary:
 * - For offsets `< 60h`, rolls backward by 30m if start lands >= 23:30 Kyiv time.
 * - For offsets `>= 60h`, rolls forward by 35m if start lands >= 23:30 Kyiv time.
 */
export function buildKyivShiftOrderTime(
    offsetHours: number,
    options?: { durationHours?: number; hourlyRate?: string; amount?: number }
): KyivShiftOrderTime {
    const durationHours = options?.durationHours ?? 2;
    const hourlyRate = options?.hourlyRate ?? '200';
    const amount = options?.amount ?? 1;

    let startUtc = new Date(Date.now() + offsetHours * 60 * 60 * 1000);
    let startFmt = formatKyivDateTime(startUtc);

    if (startFmt.totalMinutes >= 23 * 60 + 30) {
        const adjustMinutes = offsetHours < 60 ? -30 : 35;
        startUtc = new Date(startUtc.getTime() + adjustMinutes * 60 * 1000);
        startFmt = formatKyivDateTime(startUtc);
    }

    const endUtc = new Date(startUtc.getTime() + durationHours * 60 * 60 * 1000);
    const endFmt = formatKyivDateTime(endUtc);
    const safeEndTime = endFmt.dateStr !== startFmt.dateStr ? '23:55' : endFmt.time;

    return {
        dateStr: startFmt.dateStr,
        startTime: startFmt.time,
        endTime: safeEndTime,
        orderTimeEntry: {
            shift_period: [startFmt.dateStr, startFmt.dateStr],
            shifts: [{ start: startFmt.time, end: safeEndTime, amount }],
            hourly_rate: hourlyRate,
        },
    };
}
