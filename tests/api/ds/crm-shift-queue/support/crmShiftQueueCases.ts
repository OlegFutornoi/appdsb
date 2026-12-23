export const CRM_SHIFT_QUEUE_NIL_UUID = '00000000-0000-0000-0000-000000000000';
export const CRM_SHIFT_QUEUE_FULL_ERROR_SUBSTRING = 'maximum number of employees already assigned';
export const CRM_SHIFT_QUEUE_SB_BYPASS_ERROR_SUBSTRING = 'security_check';

export interface CrmShiftQueueUuidBvaCase {
    label: string;
    orderId: string;
    shiftId: string;
    expectedStatus: number;
}

export const CRM_SHIFT_QUEUE_UUID_BVA_CASES: readonly CrmShiftQueueUuidBvaCase[] = [
    {
        label: 'nil order UUID',
        orderId: CRM_SHIFT_QUEUE_NIL_UUID,
        shiftId: CRM_SHIFT_QUEUE_NIL_UUID,
        expectedStatus: 404,
    },
    {
        label: 'malformed order UUID',
        orderId: 'not-a-valid-uuid',
        shiftId: 'not-a-valid-uuid',
        expectedStatus: 404,
    },
    {
        label: 'numeric order ID',
        orderId: '123456',
        shiftId: '123456',
        expectedStatus: 404,
    },
];

export interface CrmShiftQueueQueryBvaCase {
    label: string;
    query: Record<string, string>;
    expectedStatus: number;
    expectEmptyArray?: boolean;
}

export const CRM_SHIFT_QUEUE_DATE_BVA_CASES: readonly CrmShiftQueueQueryBvaCase[] = [
    {
        label: 'malformed date_start (non-ISO)',
        query: { date_start: '32-13-2026' },
        expectedStatus: 400,
    },
    {
        label: 'malformed date_end (literal null)',
        query: { date_end: 'null' },
        expectedStatus: 400,
    },
    {
        label: 'inverted range (date_start > date_end)',
        query: { date_start: '2099-12-31', date_end: '2020-01-01' },
        expectedStatus: 200,
        expectEmptyArray: true,
    },
    {
        label: 'invalid boolean include_past',
        query: { include_past: 'notabool' },
        expectedStatus: 200,
    },
];

export interface CrmShiftQueueFuzzCase {
    label: string;
    query: Record<string, string>;
    expectedStatus: number;
}

export const CRM_SHIFT_QUEUE_SECURITY_FUZZ_CASES: readonly CrmShiftQueueFuzzCase[] = [
    {
        label: 'SQLi in date_start',
        query: { date_start: "2026-01-01' OR '1'='1" },
        expectedStatus: 400,
    },
    {
        label: 'XSS in date_end',
        query: { date_end: '<script>alert(1)</script>' },
        expectedStatus: 400,
    },
    {
        label: 'oversized query string in date_start',
        query: { date_start: 'A'.repeat(256) },
        expectedStatus: 400,
    },
];
