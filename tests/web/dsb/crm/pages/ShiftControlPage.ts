import { expect, type Locator, type Page } from '@playwright/test';

export interface ShiftControlRuntimeReport {
    pageErrors: string[];
    consoleErrors: string[];
    failedApiCalls: string[];
}

export class ShiftControlPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly sidebarLink: Locator;
    readonly pageTitle: Locator;
    readonly activeTab: Locator;
    readonly archiveTab: Locator;
    readonly filtersButton: Locator;
    readonly applyFiltersButton: Locator;
    readonly clearFiltersButton: Locator;
    readonly notWorkedCheckboxLabel: Locator;
    readonly pendingConfirmationCheckboxLabel: Locator;
    readonly confirmModal: Locator;
    readonly confirmModalSubmit: Locator;
    readonly confirmModalCancel: Locator;
    readonly shiftDetailDrawer: Locator;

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
        if (
            res.url().includes('/api/v1/users/agent/orders') &&
            res.request().method() !== 'OPTIONS' &&
            res.status() >= 400
        ) {
            this.failedApiCalls.push(`${res.request().method()} ${res.status()} ${res.url()}`);
        }
    };

    constructor(page: Page, baseUrl: string) {
        this.page = page;
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.sidebarLink = page.locator('li[title="Контроль змін"]');
        this.pageTitle = page.getByRole('heading', { name: 'Контроль змін' });
        this.activeTab = page.getByRole('tab', { name: /Активні/i });
        this.archiveTab = page.getByRole('tab', { name: /Архівні/i });
        this.filtersButton = page.getByRole('button', { name: /Фільтри/i });
        this.applyFiltersButton = page.getByRole('button', { name: 'Застосувати' });
        this.clearFiltersButton = page.getByRole('button', { name: 'Очистити всі' });
        this.notWorkedCheckboxLabel = page.locator('label').filter({ hasText: 'Не відпрацьовані' });
        this.pendingConfirmationCheckboxLabel = page.locator('label').filter({ hasText: 'Очікують підтвердження' });
        this.confirmModal = page.locator('.ant-modal-content').filter({ hasText: 'Підтвердження зміни' });
        this.confirmModalSubmit = this.confirmModal.getByRole('button', { name: 'Підтвердити зміну' });
        this.confirmModalCancel = this.confirmModal.getByRole('button', { name: 'Скасувати' });
        this.shiftDetailDrawer = page.locator('.ant-drawer-content').first();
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
        const report: ShiftControlRuntimeReport = {
            pageErrors: [...this.pageErrors],
            consoleErrors: [...this.consoleErrors],
            failedApiCalls: [...this.failedApiCalls],
        };
        expect(report.pageErrors, `Uncaught page errors: ${report.pageErrors.join(' | ')}`).toEqual([]);
        expect(report.consoleErrors, `Console errors: ${report.consoleErrors.join(' | ')}`).toEqual([]);
        expect(report.failedApiCalls, `Failed shift-control API calls: ${report.failedApiCalls.join(' | ')}`).toEqual(
            []
        );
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

    async gotoShiftControlViaSidebar(): Promise<void> {
        await expect(this.sidebarLink).toBeVisible({ timeout: 15_000 });
        const ordersResponsePromise = this.page.waitForResponse(
            (res) => res.url().includes('/api/v1/users/agent/orders/') && res.request().method() === 'GET',
            { timeout: 15_000 }
        );
        await this.sidebarLink.click();
        await ordersResponsePromise;
        await expect(this.pageTitle).toBeVisible({ timeout: 15_000 });
        expect(this.page.url()).toContain('/shifts');
    }

    async gotoShiftControlExpectUnauthenticatedRedirect(): Promise<void> {
        const apiStatuses: number[] = [];
        const onRes = (res: { url: () => string; status: () => number; request: () => { method: () => string } }) => {
            if (res.url().includes('/api/v1/users/agent/orders') && res.request().method() !== 'OPTIONS') {
                apiStatuses.push(res.status());
            }
        };
        this.page.on('response', onRes);
        try {
            await this.page.goto(`${this.baseUrl}/shifts`, { waitUntil: 'domcontentloaded' });
            await this.page.waitForURL((url) => url.pathname.includes('/login'), { timeout: 15_000 });
            await expect(this.pageTitle).toBeHidden({ timeout: 5_000 });
            for (const status of apiStatuses) {
                expect([401, 403], `Unauthenticated /shifts leaked orders API with HTTP ${status}`).toContain(status);
            }
        } finally {
            this.page.off('response', onRes);
        }
    }

    async assertNoCreateShiftControls(): Promise<void> {
        const createButtons = this.page.getByRole('button', {
            name: /Створити зміну|Створити замовлення|Додати зміну/i,
        });
        await expect(createButtons).toHaveCount(0);
    }

    async getTabBadgeCount(tab: 'active' | 'archive'): Promise<number> {
        const target = tab === 'active' ? this.activeTab : this.archiveTab;
        await expect(target).toBeVisible({ timeout: 10_000 });
        await expect(target).toHaveText(/\d+/, { timeout: 10_000 });
        const text = (await target.innerText()).replace(/\s+/g, ' ').trim();
        const match = text.match(/(\d+)\s*$/);
        if (!match) {
            throw new Error(`Could not parse numeric badge count from tab "${text}"`);
        }
        return Number(match[1]);
    }

    async switchTab(tab: 'active' | 'archive'): Promise<void> {
        const targetTabParam = tab === 'active' ? 'tab=all_active' : 'tab=archive';
        const resPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/api/v1/users/agent/orders/') &&
                res.url().includes(targetTabParam) &&
                res.request().method() === 'GET',
            { timeout: 15_000 }
        );
        await (tab === 'active' ? this.activeTab : this.archiveTab).click();
        const res = await resPromise;
        expect(res.status()).toBe(200);
    }

    async applyFilter(options: { notWorked?: boolean; pendingConfirmation?: boolean }): Promise<string> {
        await this.filtersButton.click();
        await expect(this.applyFiltersButton).toBeVisible({ timeout: 5_000 });
        if (options.notWorked) {
            await this.notWorkedCheckboxLabel.click();
        }
        if (options.pendingConfirmation) {
            await this.pendingConfirmationCheckboxLabel.click();
        }
        const resPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/api/v1/users/agent/orders/') &&
                res.url().includes('limit=20') &&
                res.request().method() === 'GET',
            { timeout: 15_000 }
        );
        await this.applyFiltersButton.click();
        const res = await resPromise;
        expect(res.status()).toBe(200);
        return res.url();
    }

    async clearAllFilters(): Promise<string> {
        await this.filtersButton.click();
        await expect(this.clearFiltersButton).toBeVisible({ timeout: 5_000 });
        const resPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/api/v1/users/agent/orders/') &&
                res.url().includes('limit=20') &&
                res.request().method() === 'GET',
            { timeout: 15_000 }
        );
        await this.clearFiltersButton.click();
        const res = await resPromise;
        expect(res.status()).toBe(200);
        await expect(this.clearFiltersButton).toBeHidden({ timeout: 5_000 });
        return res.url();
    }

    orderRowByFormNumber(formNumber: string): Locator {
        return this.page
            .locator('tr')
            .filter({ hasText: formNumber.split(':')[0] })
            .first();
    }

    async expandOrderRow(formNumber: string): Promise<void> {
        const row = this.orderRowByFormNumber(formNumber);
        await expect(row).toBeVisible({ timeout: 15_000 });
        if (
            !(await this.expandedShiftRow()
                .isVisible()
                .catch(() => false))
        ) {
            const toggleBtn = row.locator('td').first().locator('button').first();
            await expect(toggleBtn).toBeVisible({ timeout: 10_000 });
            await toggleBtn.click();
        }
        await expect(this.expandedShiftRow()).toBeVisible({ timeout: 10_000 });
    }

    async openConfirmModalForVisibleShift(): Promise<void> {
        const confirmBtn = this.page.getByRole('button', { name: 'Підтвердити' }).first();
        await expect(confirmBtn).toBeVisible({ timeout: 10_000 });
        await expect(confirmBtn).toBeEnabled();
        await confirmBtn.click();
        await expect(this.confirmModal).toBeVisible({ timeout: 10_000 });
    }

    async checkActualMatchesPlannedIfUnchecked(): Promise<void> {
        const syncCheckbox = this.confirmModal.locator('input[type="checkbox"]').first();
        if (!(await syncCheckbox.isChecked())) {
            await syncCheckbox.check();
        }
    }

    async submitConfirmModalAndCaptureStatus(): Promise<{ status: number; body: unknown }> {
        await expect(this.confirmModalSubmit).toBeEnabled({ timeout: 5_000 });
        const resPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/api/v1/users/agent/orders/contractor-shift/') &&
                res.url().includes('/status/') &&
                res.request().method() === 'POST',
            { timeout: 15_000 }
        );
        await this.confirmModalSubmit.click();
        const res = await resPromise;
        const body = await res.json().catch(() => null);
        return { status: res.status(), body };
    }

    expandedShiftRow(): Locator {
        return this.page.locator('.MuiCollapse-entered table tbody tr').first();
    }

    async openShiftDetailDrawer(): Promise<void> {
        const subRow = this.expandedShiftRow();
        await expect(subRow).toBeVisible({ timeout: 10_000 });
        const detailBtn = subRow.locator('td').nth(6).locator('button').first();
        await expect(detailBtn).toBeVisible({ timeout: 10_000 });
        const detailResPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/api/v1/users/agent/orders/contractor-shift/') && res.request().method() === 'GET',
            { timeout: 15_000 }
        );
        await detailBtn.click();
        const detailRes = await detailResPromise;
        expect(detailRes.status()).toBe(200);
        await expect(this.shiftDetailDrawer).toBeVisible({ timeout: 10_000 });
    }

    async closeShiftDetailDrawer(): Promise<void> {
        const closeBtn = this.shiftDetailDrawer.locator('button[aria-label="Закрити"]');
        await expect(closeBtn).toBeVisible({ timeout: 5_000 });
        await closeBtn.click();
        await expect(this.shiftDetailDrawer).toBeHidden({ timeout: 10_000 });
    }

    async assertNotWorkedRowActionStates(): Promise<void> {
        const subRow = this.expandedShiftRow();
        await expect(subRow).toBeVisible({ timeout: 10_000 });
        await expect(subRow.getByRole('button', { name: 'Підтвердити' }).first()).toBeEnabled();

        await this.openShiftDetailDrawer();
        await expect(this.shiftDetailDrawer.getByRole('button', { name: 'Підтвердити зміну' })).toBeEnabled();
        await expect(this.shiftDetailDrawer.getByRole('button', { name: 'Коригувати час' })).toBeDisabled();
        await expect(this.shiftDetailDrawer.getByRole('button', { name: 'Відхилити' })).toBeEnabled();
        await this.closeShiftDetailDrawer();
    }

    async assertShiftStartEndIcons(expected: {
        start: 'cross' | 'check' | 'pending';
        end: 'cross' | 'check' | 'pending';
    }): Promise<void> {
        const subRow = this.expandedShiftRow();
        await expect(subRow).toBeVisible({ timeout: 10_000 });
        const assertCell = async (cellIdx: number, kind: 'cross' | 'check' | 'pending'): Promise<void> => {
            const cell = subRow.locator('td').nth(cellIdx);
            if (kind === 'check') {
                await expect(cell.locator('svg path[fill="#07A960"]')).toBeVisible({ timeout: 10_000 });
            } else if (kind === 'cross') {
                await expect(cell.locator('svg path[fill="#CD0937"]')).toBeVisible({ timeout: 10_000 });
            } else {
                await expect(cell.locator('svg')).toBeVisible({ timeout: 10_000 });
                await expect(cell.locator('svg path[fill="#07A960"]')).toHaveCount(0);
            }
        };
        await assertCell(3, expected.start);
        await assertCell(4, expected.end);
    }

    async assertConfirmedShiftRowSummary(expectedWorkedSubstring: string): Promise<void> {
        const subRow = this.expandedShiftRow();
        await expect(subRow).toBeVisible({ timeout: 10_000 });
        await expect(subRow.locator('td').nth(6)).toContainText(expectedWorkedSubstring);
        await expect(subRow.locator('td').nth(7)).not.toContainText('– ₴');
        await expect(subRow.locator('.confirmed-by__icon--agreed')).toBeVisible({ timeout: 10_000 });
    }

    async enterCustomBreakAndSubmit(
        breakTime: string,
        expectedTotalText: string
    ): Promise<{ status: number; body: unknown }> {
        const syncCheckbox = this.confirmModal.locator('input[type="checkbox"]').first();
        if (await syncCheckbox.isChecked()) {
            await syncCheckbox.uncheck();
        }
        const timeInputs = this.confirmModal.locator('input:not([type="checkbox"])');
        await timeInputs.nth(1).fill(breakTime);
        await timeInputs.nth(1).press('Enter');
        await expect(this.confirmModal).toContainText(expectedTotalText, { timeout: 5_000 });
        return this.submitConfirmModalAndCaptureStatus();
    }

    async rejectShiftFromDetailDrawer(): Promise<{ status: number; body: unknown }> {
        await this.openShiftDetailDrawer();
        const rejectBtn = this.shiftDetailDrawer.getByRole('button', { name: 'Відхилити' });
        await expect(rejectBtn).toBeEnabled({ timeout: 5_000 });
        const resPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/api/v1/users/agent/orders/contractor-shift/') &&
                res.url().includes('/status/') &&
                res.request().method() === 'POST',
            { timeout: 15_000 }
        );
        await rejectBtn.click();
        const res = await resPromise;
        const body = await res.json().catch(() => null);
        return { status: res.status(), body };
    }

    async assertPendingDeadlineVisible(): Promise<void> {
        await expect(this.page.getByRole('cell', { name: /Очікує підтвердження до/i }).first()).toBeVisible({
            timeout: 10_000,
        });
    }

    async enterExcessiveBreakAndVerifyBlocked(): Promise<void> {
        const syncCheckbox = this.confirmModal.locator('input[type="checkbox"]').first();
        if (await syncCheckbox.isChecked()) {
            await syncCheckbox.uncheck();
        }
        const timeInputs = this.confirmModal.locator('input:not([type="checkbox"])');
        await timeInputs.nth(1).fill('23:00');

        const isDisabled = await this.confirmModalSubmit.isDisabled();
        if (!isDisabled) {
            const { status } = await this.submitConfirmModalAndCaptureStatus();
            expect(status).toBe(400);
        }
    }
}
