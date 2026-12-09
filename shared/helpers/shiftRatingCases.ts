export interface ShiftRatingBvaCase {
    label: string;
    body: Record<string, unknown>;
    expectedStatuses: number[];
}

export interface ShiftRatingIdBvaCase {
    label: string;
    contractorShiftId: string;
    expectedStatuses: number[];
}

export const SHIFT_RATING_ERRORS = {
    ALREADY_RATED: 'Rating has already been submitted for this shift.',
    BLOCKED_STATUS_PREFIX: 'Shift must be not in',
    FORBIDDEN_AGREED_MENTION: 'agreed',
} as const;

export const SHIFT_RATING_BVA_CASES: readonly ShiftRatingBvaCase[] = [
    { label: 'below min (0)', body: { control_rating: 0 }, expectedStatuses: [400, 422] },
    { label: 'negative (-1)', body: { control_rating: -1 }, expectedStatuses: [400, 422] },
    { label: 'above max (6)', body: { control_rating: 6 }, expectedStatuses: [400, 422] },
    { label: 'non-integer float (3.5)', body: { control_rating: 3.5 }, expectedStatuses: [400, 422] },
    { label: 'non-numeric string ("abc")', body: { control_rating: 'abc' }, expectedStatuses: [400, 422] },
    { label: 'null rating', body: { control_rating: null }, expectedStatuses: [400, 422] },
    { label: 'missing required control_rating ({})', body: {}, expectedStatuses: [400, 422] },
];

export const SHIFT_RATING_ID_BVA_CASES: readonly ShiftRatingIdBvaCase[] = [
    {
        label: 'non-existent nil UUID',
        contractorShiftId: '00000000-0000-0000-0000-000000000000',
        expectedStatuses: [404],
    },
    {
        label: 'malformed UUID string',
        contractorShiftId: 'not-a-valid-uuid',
        expectedStatuses: [400, 404],
    },
];

export const SHIFT_RATING_MASS_ASSIGNMENT_OVERRIDES: Record<string, unknown> = {
    status: 'completed',
    to_pay: 999999,
    paid_time: '999999.0',
    control_name: 'HACKER_OVERRIDE_NAME',
    control_phone: '+380000000000',
};

export const SHIFT_RATING_INJECTION_COMMENT = `<script>alert('xss')</script> ' OR 1=1 --`;
