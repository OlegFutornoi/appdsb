/**
 * Reusable Boundary Value Analysis (BVA), Equivalence Partitioning, and Security Fuzzing datasets.
 */
export const PHONE_BOUNDARY_CASES = {
    empty: '',
    tooShort: '+38050123456', // 8 local digits (boundary - 1)
    tooLong: '+3805012345678', // 10 local digits (boundary + 1)
    nonNumeric: '+38050abcdefg',
    wrongCountryCode: '+1501234567',
    onlyZeros: '+38000000000',
} as const;

export const OTP_BOUNDARY_CASES = {
    empty: '',
    tooShort: '111', // 3 digits (boundary - 1)
    tooLong: '11111', // 5 digits (boundary + 1)
    nonNumeric: 'abcd',
} as const;

export const SECURITY_FUZZ_PAYLOADS = [
    { label: 'SQL injection probe', value: "' OR '1'='1' --" },
    { label: 'XSS script probe', value: '<script>alert(1)</script>' },
    { label: 'Oversized string (2048 chars)', value: 'A'.repeat(2048) },
    { label: 'Null byte / control chars', value: 'admin\u0000@example.com' },
] as const;

export function assertNoServerInfoLeak(rawBody: unknown): void {
    const serialized = typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody ?? '');
    const forbiddenPatterns = [
        /Traceback \(most recent call last\)/i,
        /Django Version:/i,
        /OperationalError/i,
        /ProgrammingError/i,
        /\/usr\/local\/lib\/python/i,
        /Exception Location:/i,
    ];
    for (const pattern of forbiddenPatterns) {
        if (pattern.test(serialized)) {
            throw new Error(`Security violation: Backend leaked internal stack trace / debug info matching ${pattern}`);
        }
    }
}
