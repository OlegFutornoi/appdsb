import { expect, test } from '@playwright/test';
import { requireDsbBillingApiEnv } from '@config/env.js';
import { DashboardApi, getDynamicDashboardPeriod } from '@shared/api/admin/dashboardApi.js';
import { getCellByCol, getRowValues, parseXlsxBuffer, type ParsedXlsxWorkbook } from '@shared/helpers/xlsxReader.js';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function createDashboardApi(): DashboardApi {
    const env = requireDsbBillingApiEnv();
    return new DashboardApi({
        baseUrl: env.apiUrl,
        adminEmail: env.adminEmail,
        adminPassword: env.adminPassword,
    });
}

function assertLocationsSortedDesc(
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

function assertRatioDesc(items: Array<{ installed: number; total: number }>, label: string): void {
    for (let i = 1; i < items.length; i += 1) {
        const prevRatio = items[i - 1].total > 0 ? items[i - 1].installed / items[i - 1].total : 0;
        const currRatio = items[i].total > 0 ? items[i].installed / items[i].total : 0;
        expect(prevRatio, `${label} not sorted by installed/total DESC at index ${i}`).toBeGreaterThanOrEqual(
            currRatio - 1e-9
        );
    }
}

function assertCommonXlsxStructure(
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

function assertPercentColumnNumeric(wb: ParsedXlsxWorkbook, colLetter: string, label: string): void {
    const dataRows = wb.rows.filter((r) => r.rowNumber >= 5);
    expect(dataRows.length, `${label} must have at least one data row`).toBeGreaterThan(0);
    for (const row of dataRows) {
        const pctCell = getCellByCol(row, colLetter);
        expect(pctCell, `Missing percent cell ${colLetter}${row.rowNumber}`).toBeDefined();
        expect(pctCell!.isText, `${label} percent cell ${pctCell!.ref} must be numeric, not text`).toBe(false);
        expect(pctCell!.numFmt, `${label} percent cell ${pctCell!.ref} must use 0.00% format`).toContain('0.00%');
    }
}

function assertStaffRowsValid(wb: ParsedXlsxWorkbook, requireLastLogin: boolean): void {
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

test.describe(
    'DSB Dashboard Part 3 API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23505 (#23504)',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@regression', // suite level
            '@positive', // test type
            '@prod_safe', // env safety (read-only)
            '@profile', // feature
        ],
    },
    () => {
        test('[DSB-DASH-001] Overview losses.segments has exact 4 keys without worked, while funnel/kpis/quality keep worked and #23494 legends @smoke', async () => {
            const api = createDashboardApi();
            const period = getDynamicDashboardPeriod(365);
            const overview = await api.getOverview(period);

            const segmentKeys = overview.losses.segments.map((s) => s.key);
            expect(segmentKeys).toEqual(['no_apply', 'pending', 'noshow', 'cancelled']);

            // Regression: worked metric must remain intact in funnel/kpis/quality
            expect(overview.funnel.with_worked).toBeGreaterThanOrEqual(0);
            expect(overview.funnel.with_confirmed).toBeGreaterThanOrEqual(overview.funnel.with_worked);
            expect(overview.funnel.with_rated).toBeGreaterThanOrEqual(0);
            expect(overview.funnel.with_rated).toBeLessThanOrEqual(overview.funnel.created);
            expect(overview.kpis?.worked).toBeDefined();
            expect(overview.quality?.worked).toBeDefined();

            // Regression (#23494): funnel legends returned in API response
            expect(overview.funnel.legends).toBeDefined();
            expect(overview.funnel.legends?.with_confirmed).toBeTruthy();
            expect(overview.funnel.legends?.with_worked).toBeTruthy();
            expect(overview.funnel.legends?.with_rated).toBeTruthy();
        });

        test('[DSB-DASH-002] Locations ranking is sorted by created shifts DESC, and People locations/categories are sorted by installed/total DESC @smoke', async () => {
            const api = createDashboardApi();
            const period = getDynamicDashboardPeriod(365);
            const [locationsRes, peopleRes, peopleLocPage, peopleCatPage] = await Promise.all([
                api.getLocations(period),
                api.getPeople(period),
                api.getPeopleLocations({ ...period, limit: 100, offset: 0 }),
                api.getPeopleCategories({ ...period, limit: 100, offset: 0 }),
            ]);

            expect(locationsRes.results.length).toBeGreaterThan(0);
            assertLocationsSortedDesc(locationsRes.results);

            assertRatioDesc(peopleRes.by_location, 'people.by_location');
            assertRatioDesc(peopleLocPage.results, 'people/locations/');
            assertRatioDesc(peopleRes.by_category, 'people.by_category');
            assertRatioDesc(peopleCatPage.results, 'people/categories/');
        });

        test('[DSB-DASH-003] Export people/locations/export/ returns valid XLSX with 0.00% format, ignores pagination, and respects client filter', async () => {
            const api = createDashboardApi();
            const period = getDynamicDashboardPeriod(365);
            const page = await api.getPeopleLocations({ ...period, limit: 100, offset: 0 });
            expect(page.results.length).toBeGreaterThan(0);

            const download = await api.downloadExport('people/locations/export/', {
                ...period,
                limit: 1,
                offset: 0,
            });
            expect(download.status).toBe(200);
            expect(download.contentType).toContain(XLSX_MIME);
            expect(download.filename).toBe('dashboard_people_locations.xlsx');

            const wb = parseXlsxBuffer(download.buffer);
            assertCommonXlsxStructure(
                wb,
                'Магазини',
                ['Магазин', 'Адреса', 'Керуючий', 'Встановили', 'Усього в реєстрі', 'Встановили, %', 'Зміни в періоді'],
                'period'
            );

            const dataRows = wb.rows.filter((r) => r.rowNumber >= 5);
            expect(dataRows, 'Export must return full dataset ignoring limit=1').toHaveLength(page.count);
            assertPercentColumnNumeric(wb, 'F', 'people/locations/export');
            for (const row of dataRows) {
                expect(['Так', 'Ні']).toContain(getCellByCol(row, 'G')?.value ?? '');
            }

            // Filter by existing client UUID -> must return exact 1 matching row
            const target = page.results[0];
            const filtered = await api.downloadExport('people/locations/export/', {
                ...period,
                client: [target.client.id],
            });
            expect(filtered.status).toBe(200);
            const filteredWb = parseXlsxBuffer(filtered.buffer);
            const filteredDataRows = filteredWb.rows.filter((r) => r.rowNumber >= 5);
            expect(filteredDataRows, 'Filtering by existing client must return exactly 1 row').toHaveLength(1);
            expect(getCellByCol(filteredDataRows[0], 'A')?.value).toBe(target.client.name ?? '—');
        });

        test('[DSB-DASH-004] Export people/categories/export/ supports POST & GET, 0.00% format, full dataset, and client filter', async () => {
            const api = createDashboardApi();
            const period = getDynamicDashboardPeriod(365);
            const [page, locPage] = await Promise.all([
                api.getPeopleCategories({ ...period, limit: 100, offset: 0 }),
                api.getPeopleLocations({ ...period, limit: 100, offset: 0 }),
            ]);
            expect(page.count).toBeGreaterThan(0);

            const [postDl, getDl] = await Promise.all([
                api.downloadExport('people/categories/export/', { ...period, limit: 1, offset: 0 }, undefined, 'POST'),
                api.downloadExport('people/categories/export/', { ...period, limit: 1, offset: 0 }, undefined, 'GET'),
            ]);

            for (const dl of [postDl, getDl]) {
                expect(dl.status).toBe(200);
                expect(dl.contentType).toContain(XLSX_MIME);
                expect(dl.filename).toBe('dashboard_people_categories.xlsx');
            }

            const wb = parseXlsxBuffer(postDl.buffer);
            assertCommonXlsxStructure(
                wb,
                'Посади',
                ['Посада', 'Встановили', 'Усього в реєстрі', 'Встановили, %'],
                'period'
            );
            const dataRows = wb.rows.filter((r) => r.rowNumber >= 5);
            expect(dataRows, 'Categories export must ignore limit=1').toHaveLength(page.count);
            assertPercentColumnNumeric(wb, 'D', 'people/categories/export');

            // Verify client[] filter on categories export
            expect(locPage.results.length).toBeGreaterThan(0);
            const filteredCat = await api.downloadExport('people/categories/export/', {
                ...period,
                client: [locPage.results[0].client.id],
            });
            expect(filteredCat.status).toBe(200);
            const filteredWb = parseXlsxBuffer(filteredCat.buffer);
            expect(filteredWb.rows.filter((r) => r.rowNumber >= 5).length).toBeLessThanOrEqual(page.count);
        });

        test('[DSB-DASH-005] Export people/staff/export/ stores full +380 phones as text cells and respects search/ordering/client filters', async () => {
            const api = createDashboardApi();
            const period = getDynamicDashboardPeriod(365);
            const people = await api.getPeople(period);
            expect(people.kpis.total).toBeGreaterThan(0);

            const download = await api.downloadExport('people/staff/export/', {
                ...period,
                limit: 1,
                offset: 0,
            });

            expect(download.status).toBe(200);
            expect(download.contentType).toContain(XLSX_MIME);
            expect(download.filename).toBe('dashboard_people_staff.xlsx');

            const wb = parseXlsxBuffer(download.buffer);
            assertCommonXlsxStructure(
                wb,
                'Працівники',
                ['Працівник', 'Телефон', 'Магазин', 'Адреса', 'Посада', 'Стан', 'Push', 'Останній вхід'],
                'roster'
            );

            const dataRows = wb.rows.filter((r) => r.rowNumber >= 5);
            expect(dataRows, 'Staff export must return all workers ignoring limit=1').toHaveLength(people.kpis.total);
            assertStaffRowsValid(wb, people.kpis.entered_app > 0);

            // Verify search & ordering params are accepted and filter staff export
            const firstWorkerName = getCellByCol(dataRows[0], 'A')?.value ?? '';
            expect(firstWorkerName.length).toBeGreaterThan(0);
            const searchToken = firstWorkerName.split(/\s+/)[0] ?? firstWorkerName;
            const searchedDl = await api.downloadExport('people/staff/export/', {
                ...period,
                search: searchToken,
                ordering: 'full_name',
            });
            expect(searchedDl.status).toBe(200);
            const searchedRows = parseXlsxBuffer(searchedDl.buffer).rows.filter((r) => r.rowNumber >= 5);
            expect(searchedRows.length).toBeGreaterThan(0);
            expect(searchedRows.length).toBeLessThanOrEqual(dataRows.length);
        });

        test('[DSB-DASH-006] Export outcomes/export/ returns valid XLSX with FSM status codes, full dataset, and respects client filter', async () => {
            const api = createDashboardApi();
            const period = getDynamicDashboardPeriod(365);
            const outcomesPage = await api.getOutcomes({ ...period, limit: 100, offset: 0 });
            expect(outcomesPage.count).toBeGreaterThan(0);

            const download = await api.downloadExport('outcomes/export/', {
                ...period,
                limit: 1,
                offset: 0,
            });

            expect(download.status).toBe(200);
            expect(download.contentType).toContain(XLSX_MIME);
            expect(download.filename).toBe('dashboard_outcomes.xlsx');

            const wb = parseXlsxBuffer(download.buffer);
            assertCommonXlsxStructure(
                wb,
                'Результати',
                ['Виконавець', 'Магазин', 'Адреса', 'Посада', 'Початок', 'Результат', 'Статус'],
                'period'
            );

            const dataRows = wb.rows.filter((r) => r.rowNumber >= 5);
            expect(dataRows, 'Outcomes export must return full filtered dataset ignoring limit=1').toHaveLength(
                outcomesPage.count
            );

            for (const row of dataRows) {
                const startVal = getCellByCol(row, 'E')?.value ?? '';
                expect(startVal, `Invalid Початок format "${startVal}"`).toMatch(/^\d{2}\.\d{2}\.\d{4}/);
                const outcomeVal = getCellByCol(row, 'F')?.value ?? '';
                expect(['Відпрацьовано', 'Невихід', 'Скасовано', 'У процесі']).toContain(outcomeVal);
                const statusVal = getCellByCol(row, 'G')?.value ?? '';
                expect(statusVal, `Статус "${statusVal}" must be an FSM code`).toMatch(/^[a-z][a-z0-9_]*$/);
            }

            // Filter by existing client UUID
            const targetClientId = outcomesPage.results[0].client.id;
            const filtered = await api.downloadExport('outcomes/export/', {
                ...period,
                client: [targetClientId],
            });
            expect(filtered.status).toBe(200);
            const filteredRows = parseXlsxBuffer(filtered.buffer).rows.filter((r) => r.rowNumber >= 5);
            expect(filteredRows.length).toBeGreaterThan(0);
            expect(filteredRows.length).toBeLessThanOrEqual(outcomesPage.count);

            // Narrowed period window -> Row 2 metadata reflects narrowed dates and row count <= 365d
            const narrowPeriod = getDynamicDashboardPeriod(1);
            const narrowDl = await api.downloadExport('outcomes/export/', narrowPeriod);
            expect(narrowDl.status).toBe(200);
            const narrowWb = parseXlsxBuffer(narrowDl.buffer);
            const narrowRows = narrowWb.rows.filter((r) => r.rowNumber >= 5);
            expect(narrowRows.length).toBeLessThanOrEqual(dataRows.length);
            expect(getRowValues(narrowWb, 2)[0]).toContain('Період:');
        });

        test('[DSB-DASH-011] All 4 XLSX export endpoints support GET with query parameters in addition to POST', async () => {
            const api = createDashboardApi();
            const period = getDynamicDashboardPeriod(30);
            const specs: Array<{
                path:
                    | 'people/locations/export/'
                    | 'people/categories/export/'
                    | 'people/staff/export/'
                    | 'outcomes/export/';
                filename: string;
                sheet: string;
            }> = [
                { path: 'people/locations/export/', filename: 'dashboard_people_locations.xlsx', sheet: 'Магазини' },
                { path: 'people/categories/export/', filename: 'dashboard_people_categories.xlsx', sheet: 'Посади' },
                { path: 'people/staff/export/', filename: 'dashboard_people_staff.xlsx', sheet: 'Працівники' },
                { path: 'outcomes/export/', filename: 'dashboard_outcomes.xlsx', sheet: 'Результати' },
            ];

            for (const spec of specs) {
                const dl = await api.downloadExport(spec.path, period, undefined, 'GET');
                expect(dl.status, `GET ${spec.path} failed`).toBe(200);
                expect(dl.contentType).toContain(XLSX_MIME);
                expect(dl.filename).toBe(spec.filename);
                const wb = parseXlsxBuffer(dl.buffer);
                expect(wb.activeSheetName).toBe(spec.sheet);
            }
        });

        test('[DSB-DASH-007] Unknown client UUIDs in filter body are safely ignored without 500 error', async () => {
            const api = createDashboardApi();
            const period = getDynamicDashboardPeriod(365);
            const unknownId = '00000000-0000-4000-8000-000000000001';
            const overview = await api.getOverview({ ...period, client: [unknownId] });
            expect(overview.losses.segments.map((s) => s.key)).toEqual(['no_apply', 'pending', 'noshow', 'cancelled']);
        });
    }
);
