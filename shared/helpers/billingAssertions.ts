import { expect } from '@playwright/test';
import type {
    BillingDashboard,
    BillingSnapshotDetail,
    BillingSnapshotSummary,
} from '@shared/api/dsb/schemas/billing.schema.js';
import { formatUahRegex } from '@shared/helpers/pdfReader.js';

const MONTHS_UK_NOMINATIVE = [
    'Січень',
    'Лютий',
    'Березень',
    'Квітень',
    'Травень',
    'Червень',
    'Липень',
    'Серпень',
    'Вересень',
    'Жовтень',
    'Листопад',
    'Грудень',
] as const;

const MONTHS_UK_GENITIVE = [
    'січень',
    'лютий',
    'березень',
    'квітень',
    'травень',
    'червень',
    'липень',
    'серпень',
    'вересень',
    'жовтень',
    'листопад',
    'грудень',
] as const;

export function formatPeriodMonthUk(periodIso: string): { nominative: string; reportButtonMonth: string } {
    const [year, monthStr] = periodIso.split('-');
    const idx = Number(monthStr) - 1;
    const nominative = MONTHS_UK_NOMINATIVE[idx];
    const genitive = MONTHS_UK_GENITIVE[idx];
    if (!nominative || !genitive) {
        throw new Error(`Invalid period ISO date: ${periodIso}`);
    }
    return {
        nominative: `${nominative} ${year}`,
        reportButtonMonth: genitive,
    };
}

export function assertDashboardMath(dashboard: BillingDashboard): void {
    const activeCount = dashboard.current_month.active_contractors_count;
    const matchedTiers = dashboard.pricing_tiers.filter((t) => t.is_current);
    expect(matchedTiers.length, 'Expected exactly one active pricing tier for current month').toBe(1);

    const activeTier = matchedTiers[0];
    const inLower = activeCount >= activeTier.min_count;
    const inUpper = activeTier.max_count === null || activeCount <= activeTier.max_count;
    expect(inLower && inUpper, `Active count ${activeCount} outside current tier bounds`).toBe(true);

    if (activeTier.is_individual) {
        expect(dashboard.current_month.is_individual).toBe(true);
        expect(dashboard.current_month.unit_price).toBeNull();
        expect(dashboard.current_month.amount).toBeNull();
    } else {
        expect(dashboard.current_month.is_individual).toBe(false);
        expect(Number(dashboard.current_month.unit_price)).toBeCloseTo(Number(activeTier.unit_price), 4);
        const expectedAmount = Number(activeTier.unit_price) * activeCount;
        expect(Number(dashboard.current_month.amount)).toBeCloseTo(expectedAmount, 2);
    }

    const sortedTiers = [...dashboard.pricing_tiers].sort((a, b) => a.min_count - b.min_count);
    const currentIdx = sortedTiers.findIndex((t) => t.is_current);
    const expectedNextTierAt =
        currentIdx >= 0 && currentIdx + 1 < sortedTiers.length ? sortedTiers[currentIdx + 1].min_count : null;
    expect(dashboard.current_month.next_tier_at).toBe(expectedNextTierAt);

    expect(
        dashboard.requisites,
        'Tenant billing requisites must be configured & returned by GET /v1/tenants/billing/'
    ).not.toBeNull();
}

export function assertSnapshotContractAndMath(snapshot: BillingSnapshotSummary, detail: BillingSnapshotDetail): void {
    expect(snapshot.pricing_tiers_snapshot.length, 'Snapshot must preserve pricing_tiers_snapshot').toBeGreaterThan(0);
    expect(snapshot.invoice_number, 'Snapshot must have sequential invoice_number').not.toBeNull();
    expect(snapshot.invoice_url, 'Snapshot must expose HTTPS invoice_url').toMatch(/^https:\/\//);
    expect(snapshot.report_url, 'Snapshot must expose HTTPS report_url').toMatch(/^https:\/\//);

    expect(snapshot.applied_tier, 'Billable snapshot must record applied_tier').not.toBeNull();
    expect(
        snapshot.applied_tier?.unit_price,
        'Billable snapshot applied_tier.unit_price must not be null'
    ).not.toBeNull();
    const expectedUsd = Number(snapshot.applied_tier?.unit_price) * snapshot.active_contractors_count;
    expect(Number(snapshot.amount)).toBeCloseTo(expectedUsd, 2);

    if (snapshot.price_currency !== 'UAH') {
        expect(snapshot.nbu_rate, 'Non-UAH snapshot must have NBU rate').not.toBeNull();
        expect(snapshot.nbu_rate_date, 'Non-UAH snapshot must have NBU rate date').not.toBeNull();
        const expectedUah = Number((Number(snapshot.amount) * Number(snapshot.nbu_rate)).toFixed(2));
        expect(Number(snapshot.amount_uah)).toBeCloseTo(expectedUah, 2);
    }

    const expectedVat = Number((Number(snapshot.amount_uah) * 0.2).toFixed(2));
    const expectedTotal = Number((Number(snapshot.amount_uah) + expectedVat).toFixed(2));
    expect(Number(snapshot.vat_uah)).toBeCloseTo(expectedVat, 2);
    expect(Number(snapshot.total_uah)).toBeCloseTo(expectedTotal, 2);

    expect(detail.contractors.length).toBe(snapshot.active_contractors_count);
}

export function assertInvoicePdfContent(pdfText: string, snapshot: BillingSnapshotSummary): void {
    // pypdf occasionally inserts kerning spaces inside Cyrillic words (e.g. "ТОВ  «Д оСправи »")
    const compact = pdfText.replace(/\s+/g, '');

    expect(compact).toContain('ТОВ«ДоСправи»');
    expect(compact).toContain('45546458');
    expect(compact).toContain('UA043005280000026002000041304');
    expect(compact).toContain('ПДВУкраїни,20.00%');

    // Customer requisites from #23169 (#124675, #124812, #124885, #124888) must be populated
    // Supplier has 1 ЄДРПОУ + 1 payment IBAN; Customer adds a 2nd ЄДРПОУ + 2nd IBAN
    const edrpouMatches = compact.match(/ЄДРПОУ:\d{6,}/g) ?? [];
    const ibanMatches = compact.match(/IBAN:UA\d{20,}/g) ?? [];
    expect(
        edrpouMatches.length,
        'Invoice PDF must contain both Supplier and Customer ЄДРПОУ (Customer requisites are empty)'
    ).toBeGreaterThanOrEqual(2);
    expect(
        ibanMatches.length,
        'Invoice PDF must contain both Payment IBAN and Customer IBAN (Customer requisites are empty)'
    ).toBeGreaterThanOrEqual(2);

    // Formatting defects spotted in #23169 sample PDFs (#30383)
    expect(compact, 'Invoice PDF must not contain double comma ",,"').not.toContain(',,');
    expect(compact, 'Invoice PDF must not duplicate "Адреса: Місцезнаходження:"').not.toContain(
        'Адреса:Місцезнаходження:'
    );
    expect(compact, 'Invoice PDF bank name should not be wrapped in parentheses').not.toMatch(/Банк:\([^)]+\)/);

    expect(snapshot.amount_uah, 'Invoice snapshot amount_uah must not be null').not.toBeNull();
    expect(snapshot.vat_uah, 'Invoice snapshot vat_uah must not be null').not.toBeNull();
    expect(snapshot.total_uah, 'Invoice snapshot total_uah must not be null').not.toBeNull();
    expect(pdfText).toMatch(formatUahRegex(snapshot.amount_uah!));
    expect(pdfText).toMatch(formatUahRegex(snapshot.vat_uah!));
    expect(pdfText).toMatch(formatUahRegex(snapshot.total_uah!));
}

export function assertReportPdfContent(pdfText: string, detail: BillingSnapshotDetail): void {
    const compact = pdfText.replace(/\s+/g, '');

    expect(compact).toContain('ТОВ«ДоСправи»');
    expect(compact).toContain('Підсумокзамісяць');
    expect(compact).toContain('Активнікористувачі');
    expect(compact).toContain('Кількістьзакритихзмін');

    // Per #124743 & #124812: Figma link replaced by inline active contractors table
    expect(compact).not.toContain('Переглянутиповнийдетальнийзвіт');

    if (detail.price_currency !== 'UAH') {
        expect(detail.nbu_rate_date, 'Non-UAH report detail must include nbu_rate_date').toBeTruthy();
        const [y, m, d] = detail.nbu_rate_date!.split('-');
        expect(pdfText).toContain(`${d}.${m}.${y}`);
    }

    expect(detail.amount_uah, 'Report detail amount_uah must not be null').not.toBeNull();
    expect(detail.vat_uah, 'Report detail vat_uah must not be null').not.toBeNull();
    expect(detail.total_uah, 'Report detail total_uah must not be null').not.toBeNull();
    expect(pdfText).toMatch(formatUahRegex(detail.amount_uah!));
    expect(pdfText).toMatch(formatUahRegex(detail.vat_uah!));
    expect(pdfText).toMatch(formatUahRegex(detail.total_uah!));

    expect(pdfText).toMatch(new RegExp(`Разом:\\s*${detail.active_contractors_count}\\s*користувач`));
    const totalClosedShifts = detail.contractors.reduce((sum, c) => sum + c.closed_shifts_count, 0);
    expect(pdfText).toContain(String(totalClosedShifts));

    if (detail.active_contractors_count > 0) {
        expect(detail.contractors.length).toBeGreaterThan(0);
        expect(pdfText).toContain(detail.contractors[0].full_name);
    }
}
