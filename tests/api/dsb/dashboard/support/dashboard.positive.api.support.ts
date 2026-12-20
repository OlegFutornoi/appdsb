import { expect } from '@playwright/test';
import { requireDsbBillingApiEnv } from '@config/env.js';
import { DashboardApi } from '@shared/api/dsb/dashboardApi.js';
import { getCellByCol, getRowValues, type ParsedXlsxWorkbook } from '@shared/helpers/xlsxReader.js';

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function createDashboardApi(): DashboardApi {
    const env = requireDsbBillingApiEnv();
    return new DashboardApi({
        baseUrl: env.apiUrl,
        adminEmail: env.adminEmail,
        adminPassword: env.adminPassword,
    });
}

export function assertLocationsSortedDesc(
    items: Array<{ created: number; client: { id: string; name: string | null } }>
): void {
    for (let i = 1; i < items.length; i += 1) {
        const prev = items[i - 1];
        const curr = items[i];
        expect(
            prev.created,
            `Locations not sorted DESC at index ${i}: ${prev.client.name ?? prev.client.id} (${prev.created}) < ${curr.client.name ?? curr.client.id} (${curr.created})`
        ).toBeGreaterThanOrEqual(curr.created);
        if (prev.created === curr.created) {
            const prevName = prev.client.name ?? '';
            const currName = curr.client.name ?? '';
            const nameCmp = prevName.localeCompare(currName);
            expect(
                nameCmp <= 0,
                `Tie-breaker name order violated at index ${i}: "${prevName}" should precede "${currName}"`
            ).toBe(true);
            if (nameCmp === 0) {
                expect(prev.client.id.localeCompare(curr.client.id)).toBeLessThanOrEqual(0);
            }
        }
    }
}

export function assertRatioDesc(items: Array<{ installed: number; total: number }>, label: string): void {
    for (let i = 1; i < items.length; i += 1) {
        const prevRatio = items[i - 1].total > 0 ? items[i - 1].installed / items[i - 1].total : 0;
        const currRatio = items[i].total > 0 ? items[i].installed / items[i].total : 0;
        expect(prevRatio, `${label} not sorted by installed/total DESC at index ${i}`).toBeGreaterThanOrEqual(
            currRatio - 1e-9
        );
    }
}

export function assertCommonXlsxStructure(
    workbook: ParsedXlsxWorkbook,
    expectedSheetName: string,
    expectedHeaders: string[],
    metaMode: 'period' | 'roster' = 'period'
): void {
    expect(workbook.sheetNames, 'Export must contain a single worksheet').toHaveLength(1);
    expect(workbook.activeSheetName).toBe(expectedSheetName);

    const row1 = getRowValues(workbook, 1);
    expect(row1.length, 'Row 1 must contain block title').toBeGreaterThan(0);
    expect(row1[0].trim().length).toBeGreaterThan(0);

    const row2 = getRowValues(workbook, 2);
    expect(row2[0], 'Row 2 must contain company metadata').toContain('Компанія:');
    const expectedMetaKeyword = metaMode === 'roster' ? 'Ростер станом на:' : 'Період:';
    expect(row2[0], `Row 2 must contain "${expectedMetaKeyword}"`).toContain(expectedMetaKeyword);

    const row3 = getRowValues(workbook, 3);
    expect(
        row3.every((v) => v.trim() === ''),
        'Row 3 must be blank separator'
    ).toBe(true);

    const row4 = getRowValues(workbook, 4);
    expect(row4, `Row 4 headers mismatch for sheet "${expectedSheetName}"`).toEqual(expectedHeaders);

    const dataRows = workbook.rows.filter((r) => r.rowNumber >= 5);
    for (const row of dataRows) {
        expect(row.cells, `Sparse/shifted cells on row ${row.rowNumber}`).toHaveLength(expectedHeaders.length);
        const firstVal = row.cells[0]?.value.trim() ?? '';
        expect(firstVal, `Unexpected summary/totals row "${firstVal}" in "${expectedSheetName}"`).not.toMatch(
            /^(Разом|Усього|Всього|Total)$/i
        );
        for (const cell of row.cells) {
            expect(
                cell.value.trim().length,
                `Empty cell at ${cell.ref} in "${expectedSheetName}" — contract requires "—"`
            ).toBeGreaterThan(0);
        }
    }
}

export function assertPercentColumnNumeric(wb: ParsedXlsxWorkbook, colLetter: string, label: string): void {
    const dataRows = wb.rows.filter((r) => r.rowNumber >= 5);
    expect(dataRows.length, `${label} must have at least one data row`).toBeGreaterThan(0);
    for (const row of dataRows) {
        const pctCell = getCellByCol(row, colLetter);
        expect(pctCell, `Missing percent cell ${colLetter}${row.rowNumber}`).toBeDefined();
        expect(pctCell!.isText, `${label} percent cell ${pctCell!.ref} must be numeric, not text`).toBe(false);
        expect(pctCell!.numFmt, `${label} percent cell ${pctCell!.ref} must use 0.00% format`).toContain('0.00%');
    }
}

export function assertStaffRowsValid(wb: ParsedXlsxWorkbook, requireLastLogin: boolean): void {
    const dataRows = wb.rows.filter((r) => r.rowNumber >= 5);
    expect(dataRows.length, 'Staff export must contain at least one worker row').toBeGreaterThan(0);

    let realPhoneCount = 0;
    let realLoginCount = 0;

    for (const row of dataRows) {
        const phoneCell = getCellByCol(row, 'B');
        expect(phoneCell, `Missing phone cell on row ${row.rowNumber}`).toBeDefined();
        expect(
            phoneCell!.isText,
            `Phone cell ${phoneCell!.ref} ("${phoneCell!.value}") must be stored as text (not "${phoneCell!.cellType}")`
        ).toBe(true);
        if (phoneCell!.value !== '—') {
            expect(phoneCell!.value, 'Phone must be full +380... without masking').toMatch(/^\+380\d{9}$/);
            realPhoneCount += 1;
        }

        const stateVal = getCellByCol(row, 'F')?.value ?? '';
        expect(['Активний', 'Неактивний', 'Не встановив']).toContain(stateVal);

        const pushVal = getCellByCol(row, 'G')?.value ?? '';
        expect(['Так', 'Ні']).toContain(pushVal);

        const lastLoginVal = getCellByCol(row, 'H')?.value ?? '';
        if (lastLoginVal !== '—') {
            expect(lastLoginVal).toMatch(/^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}$/);
            realLoginCount += 1;
        }
    }

    expect(realPhoneCount, 'Staff export must contain at least one real +380 phone (not all "—")').toBeGreaterThan(0);
    if (requireLastLogin) {
        expect(realLoginCount, 'Staff export must contain at least one real last-login timestamp').toBeGreaterThan(0);
    }
}
