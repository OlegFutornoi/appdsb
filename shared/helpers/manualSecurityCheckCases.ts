export const MANUAL_SEC_NIL_UUID = '00000000-0000-0000-0000-000000000000';

export const MANUAL_SEC_BYPASS_ERROR_SUBSTRING = "Can't trigger assign from state security_check";

export interface ManualSecUuidBvaCase {
    readonly label: string;
    readonly shiftId: string;
    readonly expectedStatus: number;
}

export const MANUAL_SEC_UUID_BVA_CASES: readonly ManualSecUuidBvaCase[] = [
    { label: 'nil UUID', shiftId: MANUAL_SEC_NIL_UUID, expectedStatus: 404 },
    { label: 'malformed UUID', shiftId: 'not-a-uuid', expectedStatus: 404 },
] as const;

export interface ManualSecActionBvaCase {
    readonly label: string;
    readonly action: string;
    readonly expectedStatus: number;
}

export const MANUAL_SEC_INVALID_ACTION_CASES: readonly ManualSecActionBvaCase[] = [
    { label: 'unknown action "approve"', action: 'approve', expectedStatus: 400 },
    { label: 'unknown action "bypass"', action: 'bypass', expectedStatus: 400 },
    { label: 'empty action', action: '', expectedStatus: 404 },
] as const;

export type ManualSecShiftStateKey = 'appliedDecoy' | 'confirmedApplied' | 'assigned' | 'refused';

export interface ManualSecInvalidStateCase {
    readonly label: string;
    readonly stateKey: ManualSecShiftStateKey;
    readonly expectedStatusAfter: 'applied' | 'assigned' | 'refused';
    readonly action: 'confirm' | 'reject';
    readonly expectedHttpStatus: number;
}

export const MANUAL_SEC_INVALID_STATE_CASES: readonly ManualSecInvalidStateCase[] = [
    {
        label: 'confirm on non-SB applied decoy',
        stateKey: 'appliedDecoy',
        expectedStatusAfter: 'applied',
        action: 'confirm',
        expectedHttpStatus: 400,
    },
    {
        label: 'reject on non-SB applied decoy',
        stateKey: 'appliedDecoy',
        expectedStatusAfter: 'applied',
        action: 'reject',
        expectedHttpStatus: 400,
    },
    {
        label: 'double confirm on confirmed applied shift',
        stateKey: 'confirmedApplied',
        expectedStatusAfter: 'applied',
        action: 'confirm',
        expectedHttpStatus: 400,
    },
    {
        label: 'reject on confirmed applied shift',
        stateKey: 'confirmedApplied',
        expectedStatusAfter: 'applied',
        action: 'reject',
        expectedHttpStatus: 400,
    },
    {
        label: 'confirm on assigned shift',
        stateKey: 'assigned',
        expectedStatusAfter: 'assigned',
        action: 'confirm',
        expectedHttpStatus: 400,
    },
    {
        label: 'reject on assigned shift',
        stateKey: 'assigned',
        expectedStatusAfter: 'assigned',
        action: 'reject',
        expectedHttpStatus: 400,
    },
    {
        label: 'confirm on refused shift',
        stateKey: 'refused',
        expectedStatusAfter: 'refused',
        action: 'confirm',
        expectedHttpStatus: 400,
    },
    {
        label: 'double reject on refused shift',
        stateKey: 'refused',
        expectedStatusAfter: 'refused',
        action: 'reject',
        expectedHttpStatus: 400,
    },
] as const;

export const MANUAL_SEC_SECURITY_FUZZ_CASES = [
    { label: 'SQLi tautology action', action: encodeURIComponent("' OR '1'='1' --"), expectedStatus: 400 },
    { label: 'XSS script action', action: encodeURIComponent('<script>alert(1)</script>'), expectedStatus: 404 },
    { label: 'Path traversal action', action: encodeURIComponent('../../etc/passwd'), expectedStatus: 404 },
] as const;

export interface ManualSecRoleMatrixCase {
    readonly label: string;
    readonly actor: 'anon' | 'badJwt' | 'contractor';
    readonly expectedStatus: number;
}

export const MANUAL_SEC_ROLE_MATRIX_CASES: readonly ManualSecRoleMatrixCase[] = [
    { label: 'anon', actor: 'anon', expectedStatus: 401 },
    { label: 'invalid JWT', actor: 'badJwt', expectedStatus: 401 },
    { label: 'contractor JWT (BFLA)', actor: 'contractor', expectedStatus: 403 },
] as const;
