import type { CONTRACTOR_SHIFT_STATUSES } from '@shared/api/common/schemas/shift.schema.js';

export type ContractorShiftStatus = (typeof CONTRACTOR_SHIFT_STATUSES)[number];

/**
 * Unstarted statuses that MUST transition to `refused_auto` when an order is
 * `cancelled` or `deactivated` (#23615).
 */
export const CANCELLED_ON_ORDER_CANCEL_STATUSES: readonly ContractorShiftStatus[] = [
    'applied',
    'security_check',
    'assigned',
    'auto_assigned',
];

/**
 * Started, worked, or absence statuses that MUST remain untouched on order
 * `cancelled` / `deactivated` AND MUST block OrderShift deletion (#23615).
 */
export const PROTECTED_SHIFT_STATUSES: readonly ContractorShiftStatus[] = [
    'working',
    'paused',
    'completed',
    'reported',
    'agreed',
    'compliance',
    'miss_work',
];

/**
 * Already-cancelled terminal statuses that MUST remain unchanged on order cancel
 * and do NOT block OrderShift deletion (#23615).
 */
export const ALREADY_CANCELLED_SHIFT_STATUSES: readonly ContractorShiftStatus[] = [
    'rejected',
    'refused',
    'refused_auto',
    'withdrawn',
];

export const PROTECTED_SHIFT_DELETE_ERROR = 'Shifts with started or worked contractor shifts cannot be deleted.';
export const CANCEL_GUARD_NIL_UUID = '00000000-0000-0000-0000-000000000000';

/**
 * Pinned HTTP status codes verified on `dev` during Phase 1 (`T0`) for #23615.
 */
export const ORDER_CANCEL_PINNED_HTTP_CODES = {
    deleteProtectedShift: 409,
    deleteFreeShift: 204,
    patchProtectedShift: 400,
    crmMissingOrStringConfirm: 400,
    doubleCancel: 200,
    hrCancelOccupiedOrder: 403,
    contractorBfla: 403,
    unauthenticated: 401,
    nilOrMalformedUuid: 404,
    invalidStatusEnum: 400,
} as const;

export interface CancelUuidBvaCase {
    label: string;
    id: string;
    expectedStatus: number;
}

export const ORDER_CANCEL_UUID_BVA_CASES: readonly CancelUuidBvaCase[] = [
    { label: 'nil UUID', id: CANCEL_GUARD_NIL_UUID, expectedStatus: 404 },
    { label: 'malformed UUID', id: 'not-a-valid-uuid', expectedStatus: 404 },
    { label: 'numeric string ID', id: '12345', expectedStatus: 404 },
];

export interface CancelStatusEnumBvaCase {
    label: string;
    statusValue: unknown;
    expectedStatus: number;
}

export const ORDER_CANCEL_STATUS_BVA_CASES: readonly CancelStatusEnumBvaCase[] = [
    { label: 'unknown status enum', statusValue: 'invalid_status', expectedStatus: 400 },
    { label: 'empty string status', statusValue: '', expectedStatus: 400 },
    { label: 'null status', statusValue: null, expectedStatus: 400 },
];

export const ORDER_CANCEL_FUZZ_STRINGS: readonly string[] = [
    "' OR 1=1 --",
    '<script>alert(1)</script>',
    '${7*7}',
    'A'.repeat(512),
];
