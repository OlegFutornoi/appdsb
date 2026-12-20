import { expect } from '@playwright/test';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

export interface BvaCase {
    label: string;
    search: string;
    expectZeroOn200?: boolean;
}

export interface SecurityBypassCase {
    label: string;
    search: string;
    expectZeroResults: boolean;
    literalChar?: string;
}

export const PROD_SAFE_SEARCH_BVA_CASES: BvaCase[] = [
    { label: 'empty string', search: '' },
    { label: 'whitespace only', search: '   ' },
    { label: 'zero-width space', search: '\u200B', expectZeroOn200: true },
    { label: 'literal undefined', search: 'undefined', expectZeroOn200: true },
    { label: 'literal null', search: 'null', expectZeroOn200: true },
    { label: 'single char', search: 'a' },
    { label: '256-char string', search: 'z'.repeat(256) },
    { label: '512-char string', search: 'z'.repeat(512) },
    { label: 'non-matching UUID', search: '00000000-0000-0000-0000-000000000000', expectZeroOn200: true },
];

export const SECURITY_BYPASS_CASES: SecurityBypassCase[] = [
    { label: 'LIKE wildcard %', search: '%', expectZeroResults: false, literalChar: '%' },
    { label: 'LIKE wildcard _', search: '_', expectZeroResults: false, literalChar: '_' },
    { label: 'special chars & quotes', search: `"'%_\\;()[]`, expectZeroResults: true },
    { label: 'SQLi tautology payload', search: "' OR 1=1 --", expectZeroResults: true },
    { label: 'XSS script payload', search: '<script>alert(1)</script>', expectZeroResults: true },
];

export function offsetIsoDate(daysOffset: number): string {
    return new Date(Date.now() + daysOffset * 86_400_000).toISOString().slice(0, 10);
}

export function extractRawResults(data: unknown): Array<Record<string, unknown>> {
    if (Array.isArray(data)) return data as Array<Record<string, unknown>>;
    if (
        data &&
        typeof data === 'object' &&
        'results' in data &&
        Array.isArray((data as { results?: unknown }).results)
    ) {
        return (data as { results: Array<Record<string, unknown>> }).results;
    }
    return [];
}

export function rawOrderContainsLiteral(order: Record<string, unknown>, literal: string): boolean {
    const serialized = JSON.stringify({
        name: order.name,
        form_number: order.form_number,
        client: order.client,
        addresses: order.addresses,
        order_display_company_name: order.order_display_company_name,
    });
    return serialized.includes(literal);
}

export function assertCleanResponse(status: number, data: unknown, allowed: number[], label: string): void {
    expect(allowed, `${label} returned unexpected HTTP ${status}`).toContain(status);
    assertNoServerInfoLeak(typeof data === 'string' ? data : JSON.stringify(data));
}

export function assertSafeBvaResponse(status: number, data: unknown, c: BvaCase): void {
    assertCleanResponse(status, data, [200, 400], `CRM order search BVA (${c.label})`);
    if (c.expectZeroOn200 && status === 200) {
        expect(extractRawResults(data), `${c.label} must return 0 results`).toHaveLength(0);
    }
}

export function assertFilterBvaResponse(
    status: number,
    data: unknown,
    c: { label: string; expectZeroOn200?: boolean; maxItemsOn200?: number }
): void {
    assertCleanResponse(status, data, [200, 400, 429], `Filter BVA (${c.label})`);
    if (status !== 200) return;
    const results = extractRawResults(data);
    if (c.expectZeroOn200) {
        expect(results, `${c.label} must return 0 orders on 200`).toHaveLength(0);
    }
    if (c.maxItemsOn200 !== undefined) {
        expect(results.length, `${c.label} must bound returned items <= ${c.maxItemsOn200}`).toBeLessThanOrEqual(
            c.maxItemsOn200
        );
    }
}

export function assertContractorScopedResponse(status: number, data: unknown): void {
    assertCleanResponse(status, data, [200, 403], 'Contractor JWT on GET /v1/orders/order/');
    if (status === 200) {
        const contractorItems = extractRawResults(data);
        const forbiddenStatuses = new Set(['deleted', 'archived', 'declined', 'draft']);
        expect(
            contractorItems.every((o) => !forbiddenStatuses.has(String(o.status ?? '').toLowerCase())),
            'Contractor role-scoped orders must never expose deleted/archived/declined/draft CRM orders'
        ).toBe(true);
    }
}

export function assertSecurityBypassResponse(status: number, data: unknown, c: SecurityBypassCase): void {
    assertCleanResponse(status, data, [200, 400], `Security probe (${c.label})`);
    if (status !== 200) return;

    const results = extractRawResults(data);
    if (c.expectZeroResults) {
        expect(
            results,
            `Security payload (${c.label}) must not bypass search filter — expected 0 results`
        ).toHaveLength(0);
        return;
    }
    if (c.literalChar) {
        expect(
            results.every((o) => rawOrderContainsLiteral(o, c.literalChar!)),
            `LIKE wildcard (${c.label}) must not match orders that do not literally contain "${c.literalChar}"`
        ).toBe(true);
    }
}
