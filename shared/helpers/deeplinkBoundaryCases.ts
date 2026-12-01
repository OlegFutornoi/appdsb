/**
 * Data-driven Boundary Value Analysis (BVA) & OWASP security datasets for Order Deeplink (#23513).
 * Single source of truth for both BE API and FE CRM Web negative specs.
 */

export interface DeeplinkPathBvaCase {
    label: string;
    orderId: string;
    expectedStatuses: number[];
}

export interface DeeplinkQueryBvaCase {
    label: string;
    query: Record<string, string | number | boolean>;
    allowedStatuses: number[];
}

export interface DeeplinkMassAssignmentCase {
    label: string;
    value: unknown;
}

export interface DeeplinkFeBoundaryCase {
    label: string;
    deeplink: unknown;
    expectVisible: boolean;
    expectedClipboardValue?: string;
}

export const DEEPLINK_PATH_BVA_CASES: readonly DeeplinkPathBvaCase[] = [
    { label: 'non-UUID string', orderId: 'not-a-uuid', expectedStatuses: [400, 404] },
    { label: 'numeric zero', orderId: '0', expectedStatuses: [400, 404] },
    { label: 'negative integer', orderId: '-1', expectedStatuses: [400, 404] },
    {
        label: 'non-existent valid UUID v4',
        orderId: '00000000-0000-4000-8000-000000000000',
        expectedStatuses: [404],
    },
    { label: 'oversized 256-char ID', orderId: 'a'.repeat(256), expectedStatuses: [400, 404, 414] },
    { label: 'SQL injection probe in path', orderId: "' OR '1'='1", expectedStatuses: [400, 404] },
    { label: 'path traversal probe', orderId: '..%2F..%2Fadmin', expectedStatuses: [400, 404] },
] as const;

export const DEEPLINK_QUERY_BVA_CASES: readonly DeeplinkQueryBvaCase[] = [
    { label: 'limit=0 (boundary min)', query: { limit: 0 }, allowedStatuses: [200, 400] },
    { label: 'limit=-1 (below min)', query: { limit: -1 }, allowedStatuses: [200, 400] },
    { label: 'limit=10000 (oversized page)', query: { limit: 10000 }, allowedStatuses: [200, 400] },
    { label: 'offset=-1 (negative offset)', query: { offset: -1 }, allowedStatuses: [200, 400] },
    { label: 'status=nonexistent_enum', query: { status: 'nonexistent_status_xyz' }, allowedStatuses: [200, 400] },
    { label: 'is_open=invalid_bool', query: { is_open: 'not_a_boolean' }, allowedStatuses: [200, 400] },
] as const;

export const DEEPLINK_MASS_ASSIGNMENT_PAYLOADS: readonly DeeplinkMassAssignmentCase[] = [
    { label: 'external phishing URL', value: 'https://evil.example.test/steal' },
    { label: 'javascript XSS scheme', value: 'javascript:alert(1)' },
    { label: 'oversized 2048-char URL', value: `https://dospravy.onelink.me/JqYC?x=${'a'.repeat(2015)}` },
] as const;

export const DEEPLINK_FE_BOUNDARY_CASES: readonly DeeplinkFeBoundaryCase[] = [
    { label: 'empty string', deeplink: '', expectVisible: false },
    { label: 'whitespace-only string', deeplink: '   ', expectVisible: false },
    { label: 'null value', deeplink: null, expectVisible: false },
    { label: 'missing key (undefined)', deeplink: undefined, expectVisible: false },
    {
        label: 'oversized 2048-char OneLink URL',
        deeplink: `https://dospravy.onelink.me/JqYC?deep_link_value=00000000-0000-4000-8000-000000000001&deep_link_sub1=order&pad=${'x'.repeat(1940)}`,
        expectVisible: true,
        expectedClipboardValue: `https://dospravy.onelink.me/JqYC?deep_link_value=00000000-0000-4000-8000-000000000001&deep_link_sub1=order&pad=${'x'.repeat(1940)}`,
    },
    {
        label: 'minimal 1-char string (boundary +1)',
        deeplink: 'a',
        expectVisible: true,
        expectedClipboardValue: 'a',
    },
] as const;

export const DEEPLINK_XSS_PAYLOAD = '"><img src=x onerror="window.__deeplinkXssExecuted=true">';
