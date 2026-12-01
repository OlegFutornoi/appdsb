import { expect, test } from '@playwright/test';
import { requireDsbBillingWebEnv } from '@config/env.js';
import type { DashboardLocationsResponse, DashboardPeopleResponse } from '@shared/api/dsb/schemas/dashboard.schema.js';
import { getCellByCol, getRowValues, parseXlsxBuffer } from '@shared/helpers/xlsxReader.js';
import { DashboardPage } from '@tests/web/dsb/crm/pages/DashboardPage.js';

test.describe(
    'DSB Dashboard Part 3 Web UI (Positive & Fast FE Guard) — https://redmine.eco-n-tech.co.uk/issues/23505',
    {
        tag: [
            '@dsb_crm', // product / layer
            '@regression', // suite level
            '@positive', // test type
            '@prod_safe', // env safety (read-only)
            '@profile', // feature
        ],
    },
    () => {
        test('[DSBCRM-DASH-001] Fast FE smoke: both Зміни and Персонал tabs load with zero runtime errors, 4 losses segments without Відпрацьовано, no dropdown, and all 4 export buttons @smoke', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, env.crmWebUrl);
            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(env.adminEmail, env.adminPassword);
                await dashboard.gotoDashboard();

                // Tab 1: Зміни
                await dashboard.assertFunnelLegendsPresent();
                await dashboard.assertKpiWorkedVisible();
                await dashboard.assertLossesWidgetWithoutWorked();
                await dashboard.assertOrdersByStoresDropdownAbsent();
                await expect(dashboard.locationsHeading).toBeVisible();
                await expect(dashboard.outcomesHeading).toBeVisible();
                await dashboard.assertExportButtonsCount(1);

                // Tab 2: Персонал
                await dashboard.switchToPersonnelTab();
                await dashboard.assertExportButtonsCount(3);
                await expect(dashboard.staffScrollContainer).toBeVisible();

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-DASH-002] Fast FE smoke: switching period preset reloads dashboard API cleanly without console or network errors @smoke', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, env.crmWebUrl);
            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(env.adminEmail, env.adminPassword);
                await dashboard.gotoDashboard();

                await dashboard.selectPeriodPreset('7 дн.');
                await expect(dashboard.funnelHeading).toBeVisible();

                await dashboard.selectPeriodPreset('30 дн.');
                await expect(dashboard.funnelHeading).toBeVisible();

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-DASH-003] UI ranking across all 3 blocks (Магазини, Встановлення по магазинах, Встановлення по посадах) matches live API descending order', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, env.crmWebUrl);
            dashboard.startRuntimeGuard();
            try {
                const locationsApiPromise = page.waitForResponse(
                    (res) =>
                        res.url().endsWith('/api/v1/tenants/dashboard/locations/') &&
                        res.request().method() === 'POST' &&
                        res.status() === 200,
                    { timeout: 20_000 }
                );
                await dashboard.loginAs(env.adminEmail, env.adminPassword);
                await dashboard.gotoDashboard();

                const locationsPayload = (await (await locationsApiPromise).json()) as DashboardLocationsResponse;
                const uiStoreNames = await dashboard.getRenderedShiftStoreNames();
                const expectedShiftStores = locationsPayload.results
                    .map((item) => item.client.name?.trim() ?? '')
                    .filter((name) => name.length > 0);
                expect(uiStoreNames.length).toBeGreaterThan(0);
                expect(uiStoreNames).toEqual(expectedShiftStores.slice(0, uiStoreNames.length));

                // Switch to Персонал and capture live /people/ payload for UI order verification
                const peopleApiPromise = page.waitForResponse(
                    (res) =>
                        res.url().endsWith('/api/v1/tenants/dashboard/people/') &&
                        res.request().method() === 'POST' &&
                        res.status() === 200,
                    { timeout: 20_000 }
                );
                await dashboard.switchToPersonnelTab();
                const peoplePayload = (await (await peopleApiPromise).json()) as DashboardPeopleResponse;

                const expectedPersonnelLocations = peoplePayload.by_location
                    .map((item) => item.client.name?.trim() ?? '')
                    .filter((name) => name.length > 0);
                const expectedPersonnelCategories = peoplePayload.by_category
                    .map((item) => item.name.trim())
                    .filter((name) => name.length > 0);

                expect(expectedPersonnelLocations.length).toBeGreaterThan(0);
                expect(expectedPersonnelCategories.length).toBeGreaterThan(0);
                await dashboard.assertOrderedLabelsInSection('Встановлення по магазинах', expectedPersonnelLocations);
                await dashboard.assertOrderedLabelsInSection('Встановлення по посадах', expectedPersonnelCategories);

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-DASH-004] All 4 Вивантажити buttons download valid non-empty XLSX files with expected headers and text phones', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, env.crmWebUrl);
            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(env.adminEmail, env.adminPassword);
                await dashboard.gotoDashboard();

                // 1. Зміни -> Що сталося зі змінами
                const outcomesDl = await dashboard.downloadXlsxBySection('Що сталося зі змінами');
                expect(outcomesDl.filename).toBe('dashboard_outcomes.xlsx');
                const outcomesWb = parseXlsxBuffer(outcomesDl.buffer);
                expect(outcomesWb.activeSheetName).toBe('Результати');
                expect(getRowValues(outcomesWb, 4)).toEqual([
                    'Виконавець',
                    'Магазин',
                    'Адреса',
                    'Посада',
                    'Початок',
                    'Результат',
                    'Статус',
                ]);
                expect(outcomesWb.rows.filter((r) => r.rowNumber >= 5).length).toBeGreaterThan(0);

                // Switch to Персонал for the other 3 exports
                await dashboard.switchToPersonnelTab();

                // 2. Встановлення по магазинах
                const locDl = await dashboard.downloadXlsxBySection('Встановлення по магазинах');
                expect(locDl.filename).toBe('dashboard_people_locations.xlsx');
                const locWb = parseXlsxBuffer(locDl.buffer);
                expect(locWb.activeSheetName).toBe('Магазини');
                expect(getRowValues(locWb, 4)).toEqual([
                    'Магазин',
                    'Адреса',
                    'Керуючий',
                    'Встановили',
                    'Усього в реєстрі',
                    'Встановили, %',
                    'Зміни в періоді',
                ]);
                expect(locWb.rows.filter((r) => r.rowNumber >= 5).length).toBeGreaterThan(0);

                // 3. Встановлення по посадах
                const catDl = await dashboard.downloadXlsxBySection('Встановлення по посадах');
                expect(catDl.filename).toBe('dashboard_people_categories.xlsx');
                const catWb = parseXlsxBuffer(catDl.buffer);
                expect(catWb.activeSheetName).toBe('Посади');
                expect(getRowValues(catWb, 4)).toEqual(['Посада', 'Встановили', 'Усього в реєстрі', 'Встановили, %']);
                expect(catWb.rows.filter((r) => r.rowNumber >= 5).length).toBeGreaterThan(0);

                // 4. Список працівників (verify full text phone cell in browser download)
                const staffDl = await dashboard.downloadXlsxBySection('Список працівників');
                expect(staffDl.filename).toBe('dashboard_people_staff.xlsx');
                const staffWb = parseXlsxBuffer(staffDl.buffer);
                expect(staffWb.activeSheetName).toBe('Працівники');
                expect(getRowValues(staffWb, 4)).toEqual([
                    'Працівник',
                    'Телефон',
                    'Магазин',
                    'Адреса',
                    'Посада',
                    'Стан',
                    'Push',
                    'Останній вхід',
                ]);
                const staffRows = staffWb.rows.filter((r) => r.rowNumber >= 5);
                expect(staffRows.length).toBeGreaterThan(0);
                const firstPhoneCell = getCellByCol(staffRows[0], 'B');
                expect(firstPhoneCell?.isText).toBe(true);
                expect(firstPhoneCell?.value).toMatch(/^\+380\d{9}$/);

                // 5. Switch active UI period filter from default 7 дн. to 30 дн. and verify downloaded outcomes XLSX reflects it
                await dashboard.switchToShiftsTab();
                await dashboard.selectPeriodPreset('30 дн.');
                const filteredOutcomesDl = await dashboard.downloadXlsxBySection('Що сталося зі змінами');
                const filteredOutcomesWb = parseXlsxBuffer(filteredOutcomesDl.buffer);
                expect(getRowValues(filteredOutcomesWb, 2)[0]).toContain('Період:');
                expect(filteredOutcomesWb.rows.filter((r) => r.rowNumber >= 5).length).toBeGreaterThanOrEqual(
                    outcomesWb.rows.filter((r) => r.rowNumber >= 5).length
                );

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-DASH-005] Staff table scrolls horizontally without breaking page layout across 1440px, 1024px, and 768px viewports @smoke', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, env.crmWebUrl);
            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(env.adminEmail, env.adminPassword);
                await dashboard.gotoDashboard();
                await dashboard.switchToPersonnelTab();

                for (const viewport of [
                    { width: 1440, height: 900 },
                    { width: 1024, height: 768 },
                    { width: 768, height: 1024 },
                ]) {
                    await page.setViewportSize(viewport);
                    await expect
                        .poll(async () => {
                            const m = await dashboard.getStaffTableScrollMetrics();
                            return (
                                /auto|scroll/.test(m.containerOverflowX) &&
                                m.containerScrollWidth > m.containerClientWidth &&
                                m.canScrollRight &&
                                m.docScrollWidth <= m.windowInnerWidth + 2
                            );
                        }, `Staff horizontal scroll invariant failed at ${viewport.width}px`)
                        .toBe(true);
                }

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });
    }
);
