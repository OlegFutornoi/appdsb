import fs from 'node:fs';
import { expect, type Download, type Locator, type Page } from '@playwright/test';
import type { DashboardOverview } from '@shared/api/dsb/schemas/dashboard.schema.js';
import {
    FUNNEL_REJECTED_OR_UNCONFIRMED_TEXT,
    LEGACY_PENDING_TABLE_TITLE,
    PENDING_TABLE_HEADERS,
    PENDING_TABLE_TITLE,
} from '@shared/helpers/dashboardPendingCases.js';
import { FUNNEL_STAGE_RATED_LABEL, FUNNEL_STAGE_WORKED_LABEL } from '@shared/helpers/dashboardWorkedCases.js';

export interface PendingTableRow {
    contractor: string;
    store: string;
    position: string;
    shift: string;
    status: string;
    user: string;
    reason: string;
}

export interface RuntimeGuardReport {
    pageErrors: string[];
    consoleErrors: string[];
    failedApiCalls: string[];
}

export interface StaffScrollMetrics {
    docScrollWidth: number;
    windowInnerWidth: number;
    containerScrollWidth: number;
    containerClientWidth: number;
    containerOverflowX: string;
    canScrollRight: boolean;
}

export class DashboardPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly pageTitle: Locator;
    readonly shiftsTab: Locator;
    readonly personnelTab: Locator;
    readonly dynamicsTab: Locator;
    readonly funnelHeading: Locator;
    readonly kpisHeading: Locator;
    readonly lossesHeading: Locator;
    readonly locationsHeading: Locator;
    readonly outcomesHeading: Locator;
    readonly pendingTableHeading: Locator;
    readonly staffScrollContainer: Locator;
    readonly exportButtons: Locator;

    private readonly pageErrors: string[] = [];
    private readonly consoleErrors: string[] = [];
    private readonly failedApiCalls: string[] = [];
    private guardAttached = false;

    private readonly onPageError = (err: Error): void => {
        this.pageErrors.push(err.message);
    };

    private readonly onConsole = (msg: { type: () => string; text: () => string }): void => {
        if (msg.type() === 'error') {
            this.consoleErrors.push(msg.text());
        }
    };

    private readonly onResponse = (res: {
        url: () => string;
        status: () => number;
        request: () => { method: () => string };
    }): void => {
        if (res.url().includes('/tenants/dashboard') && res.request().method() !== 'OPTIONS' && res.status() >= 400) {
            this.failedApiCalls.push(`${res.request().method()} ${res.status()} ${res.url()}`);
        }
    };

    constructor(page: Page, baseUrl: string) {
        this.page = page;
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.pageTitle = page.getByRole('heading', { name: 'Дашборд' });
        this.shiftsTab = page.getByRole('tab', { name: 'Зміни' });
        this.personnelTab = page.getByRole('tab', { name: 'Персонал' });
        this.dynamicsTab = page.getByRole('tab', { name: 'Динаміка' });
        this.funnelHeading = page.getByRole('heading', { name: 'Шлях зміни' });
        this.kpisHeading = page.getByRole('heading', { name: 'Ключові показники періоду' });
        this.lossesHeading = page.getByRole('heading', { name: 'Куди зникають зміни' });
        this.locationsHeading = page.getByRole('heading', { name: 'Магазини', exact: true });
        this.outcomesHeading = page.getByRole('heading', { name: 'Що сталося зі змінами' });
        this.pendingTableHeading = page.getByRole('heading', { name: PENDING_TABLE_TITLE });
        this.staffScrollContainer = page.locator('.tenant-dashboard-staff-table-container');
        this.exportButtons = page.getByRole('button', { name: 'Вивантажити' });
    }

    startRuntimeGuard(): void {
        if (this.guardAttached) return;
        this.page.on('pageerror', this.onPageError);
        this.page.on('console', this.onConsole);
        this.page.on('response', this.onResponse);
        this.guardAttached = true;
    }

    stopRuntimeGuard(): void {
        if (!this.guardAttached) return;
        this.page.off('pageerror', this.onPageError);
        this.page.off('console', this.onConsole);
        this.page.off('response', this.onResponse);
        this.guardAttached = false;
    }

    assertZeroRuntimeErrors(): void {
        const report: RuntimeGuardReport = {
            pageErrors: [...this.pageErrors],
            consoleErrors: [...this.consoleErrors],
            failedApiCalls: [...this.failedApiCalls],
        };
        expect(report.pageErrors, `Uncaught page errors: ${report.pageErrors.join(' | ')}`).toEqual([]);
        expect(report.consoleErrors, `Console errors: ${report.consoleErrors.join(' | ')}`).toEqual([]);
        expect(report.failedApiCalls, `Failed dashboard API calls: ${report.failedApiCalls.join(' | ')}`).toEqual([]);
    }

    async loginAs(email: string, password: string): Promise<void> {
        await this.page.goto(`${this.baseUrl}/login`, { waitUntil: 'domcontentloaded' });
        const emailInput = this.page.locator('#email');
        await emailInput.waitFor({ state: 'visible', timeout: 15_000 });
        await emailInput.fill(email);
        await this.page.locator('#password').fill(password);
        await this.page.locator('button[type="submit"]').click();
        await this.page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15_000 });
    }

    async gotoDashboard(): Promise<void> {
        if (!this.page.url().startsWith(`${this.baseUrl}/`) || this.page.url().includes('/billing')) {
            await this.page.goto(`${this.baseUrl}/`, { waitUntil: 'domcontentloaded' });
        }
        await expect(this.pageTitle).toBeVisible({ timeout: 20_000 });
        await expect(this.shiftsTab).toBeVisible({ timeout: 15_000 });
        await expect(this.funnelHeading).toBeVisible({ timeout: 20_000 });
    }

    async gotoDashboardExpectUnauthenticatedRedirect(): Promise<void> {
        const dashboardStatuses: number[] = [];
        const onRes = (res: {
            url: () => string;
            status: () => number;
            request: () => { method: () => string };
        }): void => {
            if (res.url().includes('/tenants/dashboard') && res.request().method() !== 'OPTIONS') {
                dashboardStatuses.push(res.status());
            }
        };
        this.page.on('response', onRes);
        try {
            await this.page.goto(`${this.baseUrl}/`, { waitUntil: 'domcontentloaded' });
            await this.page.waitForURL((url) => url.pathname.includes('/login'), { timeout: 15_000 });
            await expect(this.funnelHeading).toBeHidden({ timeout: 5_000 });
            for (const status of dashboardStatuses) {
                expect(
                    [401, 403],
                    `Unauthenticated session received HTTP ${status} from tenant dashboard API`
                ).toContain(status);
            }
        } finally {
            this.page.off('response', onRes);
        }
    }

    async switchToPersonnelTab(): Promise<void> {
        await this.personnelTab.click();
        await expect(this.page.getByText('Встановлення по магазинах')).toBeVisible({ timeout: 15_000 });
        await expect(this.page.getByText('Встановлення по посадах')).toBeVisible({ timeout: 15_000 });
        await expect(this.page.getByText('Список працівників')).toBeVisible({ timeout: 15_000 });
    }

    async switchToShiftsTab(): Promise<void> {
        await this.shiftsTab.click();
        await expect(this.funnelHeading).toBeVisible({ timeout: 15_000 });
    }

    async selectPeriodPreset(label: '7 дн.' | '14 дн.' | '30 дн.'): Promise<void> {
        const responsePromise = this.page.waitForResponse(
            (res) =>
                res.url().endsWith('/api/v1/tenants/dashboard/') &&
                res.request().method() === 'POST' &&
                res.status() === 200,
            { timeout: 15_000 }
        );
        await this.page.getByText(label, { exact: true }).click();
        await responsePromise;
    }

    async assertKpiWorkedVisible(): Promise<void> {
        await expect(this.kpisHeading).toBeVisible();
        await expect(this.page.getByText('Відпрацьовано', { exact: true }).first()).toBeVisible();
    }

    async assertFunnelLegendsPresent(): Promise<void> {
        await expect(this.funnelHeading).toBeVisible();
        await expect(this.page.getByText('Створено змін').first()).toBeVisible();
        await expect(this.page.getByText('Відпрацьовано змін').first()).toBeVisible();
        await expect(this.page.getByText('Підтверджено керуючим').first()).toBeVisible();
    }

    async assertExportButtonsCount(expected: number): Promise<void> {
        await expect(this.exportButtons).toHaveCount(expected);
    }

    async assertLossesWidgetWithoutWorked(): Promise<void> {
        await expect(this.lossesHeading).toBeVisible();
        await expect(this.page.getByText('Без жодного відгуку').first()).toBeVisible({ timeout: 15_000 });

        // Find the innermost card/section container holding both the heading and the 4 segments (zero XPath)
        const lossesCard = this.page
            .locator('section, article, div')
            .filter({ has: this.lossesHeading })
            .filter({ hasText: 'Без жодного відгуку' })
            .last();
        const cardText = await lossesCard.innerText();
        expect(cardText).toContain('Без жодного відгуку');
        expect(cardText).toContain('Чекає рішення керівника');
        expect(cardText).toContain('Невихід');
        expect(cardText).toContain('Скасовано до зміни');
        expect(cardText, '«Відпрацьовано» must NOT appear inside «Куди зникають зміни»').not.toContain('Відпрацьовано');
    }

    async assertOrdersByStoresDropdownAbsent(): Promise<void> {
        await expect(this.page.getByText('Замовлення по магазинам')).toHaveCount(0);
    }

    private getPendingTableCard(): Locator {
        return this.page
            .locator('section, article, div')
            .filter({ has: this.pendingTableHeading })
            .filter({ has: this.page.locator('.ant-table-thead') })
            .last();
    }

    async assertPendingTableStructure(): Promise<void> {
        await expect(this.pendingTableHeading).toBeVisible({ timeout: 15_000 });
        await expect(this.page.getByText(LEGACY_PENDING_TABLE_TITLE)).toHaveCount(0);
        const card = this.getPendingTableCard();
        const headerCells = card.locator('.ant-table-thead th');
        await expect(headerCells.first()).toBeVisible({ timeout: 15_000 });
        const rawHeaders = await headerCells.allInnerTexts();
        const visibleHeaders = rawHeaders.map((h) => h.trim()).filter(Boolean);
        expect(visibleHeaders).toEqual([...PENDING_TABLE_HEADERS]);
        expect(visibleHeaders).not.toContain('Чекає');
        expect(visibleHeaders).not.toContain('Відхилено');
    }

    private getFunnelCard(): Locator {
        return this.page
            .locator('section, article, div')
            .filter({ has: this.funnelHeading })
            .filter({ hasText: 'Створено змін' })
            .last();
    }

    async assertFunnelRejectedOrUnconfirmedBadgeVisible(): Promise<void> {
        const funnelCard = this.getFunnelCard();
        await expect(funnelCard).toBeVisible({ timeout: 15_000 });
        await expect(funnelCard).toContainText(new RegExp(FUNNEL_REJECTED_OR_UNCONFIRMED_TEXT, 'i'), {
            timeout: 15_000,
        });
    }

    private parseFunnelStageCountFromText(rawText: string, stageLabel: string): number | null {
        const lines = rawText
            .replace(/\u00a0/g, ' ')
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);
        const labelIdx = lines.indexOf(stageLabel);
        const countCandidate = labelIdx > 0 ? lines[labelIdx - 1] : undefined;
        const match = countCandidate?.match(/^(\d+(?:\s\d{3})*)$/);
        return match ? Number.parseInt(match[1].replace(/\s+/g, ''), 10) : null;
    }

    private async tryGetFunnelStageCount(stageLabel: string): Promise<number | null> {
        try {
            const funnelCard = this.getFunnelCard();
            if (!(await funnelCard.isVisible())) return null;
            const labelLocator = funnelCard.getByText(stageLabel, { exact: true }).first();
            if (!(await labelLocator.isVisible())) return null;
            return this.parseFunnelStageCountFromText(await funnelCard.innerText(), stageLabel);
        } catch {
            return null;
        }
    }

    /**
     * Reads the integer count rendered for a specific stage inside the «Шлях зміни» funnel card
     * (e.g. «Відпрацьовано змін» or «Підтверджено керуючим») using a scoped container locator
     * tied to `this.funnelHeading`.
     */
    async getFunnelStageCount(stageLabel: string): Promise<number> {
        const funnelCard = this.getFunnelCard();
        await expect(funnelCard).toBeVisible({ timeout: 15_000 });
        const labelLocator = funnelCard.getByText(stageLabel, { exact: true }).first();
        await expect(labelLocator).toBeVisible({ timeout: 15_000 });

        const rawText = await funnelCard.innerText();
        const parsed = this.parseFunnelStageCountFromText(rawText, stageLabel);
        if (parsed === null) {
            throw new Error(`Could not parse numeric funnel count for stage "${stageLabel}"`);
        }
        return parsed;
    }

    /**
     * Asserts network-to-UI parity for `funnel.with_worked` («Відпрацьовано змін») and
     * `funnel.with_rated` («Підтверджено керуючим») using non-throwing `expect.poll()` retries,
     * and guarantees no >100% anomaly is rendered inside the funnel card.
     */
    async assertFunnelWorkedParity(overview: DashboardOverview): Promise<{ worked: number; rated: number }> {
        await this.assertFunnelLegendsPresent();
        expect(
            overview.funnel.with_worked,
            'API invariant violated: funnel.with_worked must be >= funnel.with_rated'
        ).toBeGreaterThanOrEqual(overview.funnel.with_rated);

        const pollStageCount = async (stageLabel: string, expectedValue: number): Promise<number> => {
            let observed = -1;
            await expect
                .poll(
                    async () => {
                        const count = await this.tryGetFunnelStageCount(stageLabel);
                        if (count !== null) {
                            observed = count;
                        }
                        return count;
                    },
                    {
                        timeout: 15_000,
                        message: `Expected UI «${stageLabel}» to match API value=${expectedValue}`,
                    }
                )
                .toBe(expectedValue);
            return observed;
        };

        const worked = await pollStageCount(FUNNEL_STAGE_WORKED_LABEL, overview.funnel.with_worked);
        const rated = await pollStageCount(FUNNEL_STAGE_RATED_LABEL, overview.funnel.with_rated);

        const funnelText = await this.getFunnelCard().innerText();
        const percentages = [...funnelText.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((m) =>
            Number.parseFloat(m[1].replace(',', '.'))
        );
        if (overview.funnel.created > 0) {
            expect(
                percentages.length,
                'Expected rendered percentage labels inside funnel card when created > 0'
            ).toBeGreaterThan(0);
        }
        for (const pct of percentages) {
            expect(pct, `Funnel card must not render >100% anomaly (found ${pct}%)`).toBeLessThanOrEqual(100);
        }

        return { worked, rated };
    }

    async getPendingTableRows(): Promise<PendingTableRow[]> {
        await expect(this.pendingTableHeading).toBeVisible({ timeout: 15_000 });
        const card = this.getPendingTableCard();
        const rows = card.locator('.ant-table-tbody tr.ant-table-row');
        const count = await rows.count();
        const parsed: PendingTableRow[] = [];
        for (let i = 0; i < count; i += 1) {
            const cells = rows.nth(i).locator('td');
            const texts = await cells.allInnerTexts();
            parsed.push({
                contractor: (texts[0] ?? '').replace(/\s+/g, ' ').trim(),
                store: (texts[1] ?? '').replace(/\s+/g, ' ').trim(),
                position: (texts[2] ?? '').replace(/\s+/g, ' ').trim(),
                shift: (texts[3] ?? '').replace(/\s+/g, ' ').trim(),
                status: (texts[4] ?? '').replace(/\s+/g, ' ').trim(),
                user: (texts[5] ?? '').replace(/\s+/g, ' ').trim(),
                reason: (texts[6] ?? '').replace(/\s+/g, ' ').trim(),
            });
        }
        return parsed;
    }

    async waitForPendingRowByContractor(
        nameFragment: string,
        matcher?: (row: PendingTableRow) => boolean
    ): Promise<PendingTableRow> {
        const normalizedNeedle = nameFragment.replace(/\s+/g, ' ').trim();
        let matched: PendingTableRow | undefined;
        await expect
            .poll(
                async () => {
                    const rows = await this.getPendingTableRows();
                    matched = rows.find((r) => r.contractor.includes(normalizedNeedle) && (!matcher || matcher(r)));
                    return Boolean(matched);
                },
                {
                    timeout: 20_000,
                    message: `Expected row containing contractor "${normalizedNeedle}" in "${PENDING_TABLE_TITLE}"`,
                }
            )
            .toBe(true);
        return matched!;
    }

    async getRenderedShiftStoreNames(): Promise<string[]> {
        const storesCard = this.page
            .locator('section, article, div')
            .filter({ has: this.locationsHeading })
            .filter({ has: this.page.locator('.ant-table-body') })
            .last();
        const rows = storesCard.locator('.ant-table-body tbody tr.ant-table-row');
        await expect(rows.first()).toBeVisible({ timeout: 15_000 });
        const count = await rows.count();
        const names: string[] = [];
        for (let i = 0; i < count; i += 1) {
            const cellText = (await rows.nth(i).locator('td').nth(1).innerText()).trim();
            const firstLine = cellText.split('\n')[0]?.trim() ?? '';
            if (firstLine && firstLine !== 'Разом') {
                names.push(firstLine);
            }
        }
        return names;
    }

    async assertOrderedLabelsInSection(sectionTitle: string, expectedOrderedNames: string[]): Promise<void> {
        const panel = this.page.getByRole('tabpanel', { name: 'Персонал' });
        await expect(panel.getByText(sectionTitle, { exact: true }).first()).toBeVisible({ timeout: 15_000 });
        await expect(panel.getByText(expectedOrderedNames[0]).first()).toBeVisible({ timeout: 15_000 });
        const panelText = await panel.innerText();
        const sectionStart = panelText.indexOf(sectionTitle);
        expect(sectionStart, `Section "${sectionTitle}" not found in Персонал tab`).toBeGreaterThanOrEqual(0);
        const sectionSlice = panelText.slice(sectionStart);

        let prevIndex = -1;
        for (const name of expectedOrderedNames) {
            const idx = sectionSlice.indexOf(name, prevIndex + 1);
            expect(
                idx,
                `Expected "${name}" to appear in descending order inside "${sectionTitle}" (prevIndex=${prevIndex})`
            ).toBeGreaterThan(prevIndex);
            prevIndex = idx;
        }
    }

    async downloadXlsxBySection(sectionTitle: string): Promise<{ filename: string; buffer: Buffer }> {
        const heading = this.page.getByText(sectionTitle, { exact: true }).first();
        await expect(heading).toBeVisible({ timeout: 15_000 });
        const card = this.page
            .locator('section, article, div')
            .filter({ has: heading })
            .filter({ has: this.page.getByRole('button', { name: 'Вивантажити' }) })
            .last();
        const exportButton = card.getByRole('button', { name: 'Вивантажити' }).first();
        await expect(exportButton).toBeVisible({ timeout: 10_000 });

        const [download]: [Download, void] = await Promise.all([
            this.page.waitForEvent('download', { timeout: 20_000 }),
            exportButton.click(),
        ]);
        const suggestedName = download.suggestedFilename();
        const filePath = await download.path();
        if (!filePath) {
            throw new Error(`Download failed for section "${sectionTitle}" (no local file path)`);
        }
        const buffer = fs.readFileSync(filePath);
        return { filename: suggestedName, buffer };
    }

    async getStaffTableScrollMetrics(): Promise<StaffScrollMetrics> {
        await expect(this.staffScrollContainer).toBeVisible({ timeout: 15_000 });
        return this.page.evaluate(() => {
            interface DomContainer {
                scrollWidth: number;
                clientWidth: number;
                scrollLeft: number;
            }
            interface BrowserGlobal {
                innerWidth: number;
                document: {
                    documentElement: { scrollWidth: number };
                    querySelector: (selector: string) => DomContainer | null;
                };
                getComputedStyle: (el: DomContainer) => { overflowX: string };
            }
            const win = globalThis as unknown as BrowserGlobal;
            const container = win.document.querySelector('.tenant-dashboard-staff-table-container');
            let canScrollRight = false;
            if (container) {
                container.scrollLeft = container.scrollWidth;
                canScrollRight = container.scrollLeft > 0;
                container.scrollLeft = 0;
            }
            return {
                docScrollWidth: win.document.documentElement.scrollWidth,
                windowInnerWidth: win.innerWidth,
                containerScrollWidth: container ? container.scrollWidth : 0,
                containerClientWidth: container ? container.clientWidth : 0,
                containerOverflowX: container ? win.getComputedStyle(container).overflowX : '',
                canScrollRight,
            };
        });
    }
}
