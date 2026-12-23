import { expect, type Locator, type Page } from '@playwright/test';
import { z } from 'zod';
import { ActiveOrdersPage } from '@tests/web/ds/crm/pages/ActiveOrdersPage.js';

export interface CrmShiftRateRuntimeReport {
    pageErrors: string[];
    consoleErrors: string[];
    failedApiCalls: string[];
}

export const crmPatchShiftRatesPayloadSchema = z.looseObject({
    shifts: z
        .array(
            z.looseObject({
                id: z.string().uuid().optional(),
                date_start: z.string(),
                date_end: z.string(),
                shift_cost: z.union([z.string(), z.number()]),
            })
        )
        .min(1),
});

export type CrmPatchShiftRatesPayload = z.infer<typeof crmPatchShiftRatesPayloadSchema>;

export class CrmShiftRatesPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly activeOrders: ActiveOrdersPage;
    readonly saveButton: Locator;
    readonly cancelButton: Locator;
    readonly addShiftButton: Locator;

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
        if (res.url().includes('/v1/orders/') && res.request().method() !== 'OPTIONS' && res.status() >= 500) {
            this.failedApiCalls.push(`${res.request().method()} ${res.status()} ${res.url()}`);
        }
    };

    constructor(page: Page, baseUrl: string) {
        this.page = page;
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.activeOrders = new ActiveOrdersPage(page, this.baseUrl);
        this.saveButton = page.getByRole('button', { name: 'Зберегти', exact: true });
        this.cancelButton = page.getByRole('button', { name: 'Скасувати', exact: true });
        this.addShiftButton = page.getByRole('button', { name: 'Додати зміну', exact: true });
    }

    startRuntimeGuard(): void {
        if (this.guardAttached) return;
        this.pageErrors.length = 0;
        this.consoleErrors.length = 0;
        this.failedApiCalls.length = 0;
        this.page.on('pageerror', this.onPageError);
        this.page.on('console', this.onConsole);
        this.page.on('response', this.onResponse);
        this.guardAttached = true;
    }

    stopRuntimeGuard(): CrmShiftRateRuntimeReport {
        if (this.guardAttached) {
            this.page.off('pageerror', this.onPageError);
            this.page.off('console', this.onConsole);
            this.page.off('response', this.onResponse);
            this.guardAttached = false;
        }
        return {
            pageErrors: [...this.pageErrors],
            consoleErrors: [...this.consoleErrors],
            failedApiCalls: [...this.failedApiCalls],
        };
    }

    assertZeroRuntimeErrors(): void {
        expect(this.pageErrors, `Unexpected CRM page errors: ${this.pageErrors.join(' | ')}`).toEqual([]);
        expect(this.consoleErrors, `Unexpected CRM console errors: ${this.consoleErrors.join(' | ')}`).toEqual([]);
        expect(this.failedApiCalls, `Unexpected CRM 5xx API calls: ${this.failedApiCalls.join(' | ')}`).toEqual([]);
    }

    async loginAs(email: string, password: string): Promise<void> {
        await this.activeOrders.loginAs(email, password);
    }

    async gotoActiveOrdersTab(): Promise<void> {
        await this.activeOrders.gotoActiveOrdersTab();
    }

    async gotoActiveOrdersExpectUnauthenticatedRedirect(): Promise<void> {
        await this.activeOrders.gotoActiveOrdersExpectUnauthenticatedRedirect();
    }

    async selectOrder(orderName: string, formNumber: string, orderId: string): Promise<void> {
        await this.activeOrders.selectOrderByName(orderName, formNumber, { waitForDetailId: orderId });
    }

    private desktopPaymentBlock(): Locator {
        return this.page
            .locator('.page-block')
            .filter({ has: this.page.getByText('Оплата', { exact: true }) })
            .last();
    }

    async assertDesktopPaymentIntervals(expected: readonly { interval: string; rateText: string }[]): Promise<void> {
        const block = this.desktopPaymentBlock();
        await expect(block).toBeVisible({ timeout: 10_000 });
        const rows = block.locator('.interval-rates--view .interval-rates__row');
        await expect(rows).toHaveCount(expected.length, { timeout: 10_000 });
        for (const item of expected) {
            const matchingRow = rows.filter({ hasText: item.interval }).first();
            await expect(matchingRow.locator('.interval-rates__interval')).toHaveText(item.interval);
            await expect(matchingRow.locator('.interval-rates__value')).toHaveText(item.rateText);
        }
    }

    async assertMobilePaymentIntervals(expected: readonly { interval: string; rateText: string }[]): Promise<void> {
        const paymentTab = this.page.getByRole('button', { name: /Оплата/ });
        await expect(paymentTab).toBeVisible({ timeout: 10_000 });
        await paymentTab.click();
        for (const item of expected) {
            await expect(this.page.getByText(item.interval, { exact: true }).first()).toBeVisible({ timeout: 10_000 });
            await expect(this.page.getByText(item.rateText, { exact: true }).first()).toBeVisible({ timeout: 10_000 });
        }
        const hasOverflow = await this.page.evaluate(() => {
            const doc = (globalThis as { document?: { documentElement: { scrollWidth: number; clientWidth: number } } })
                .document;
            return Boolean(doc && doc.documentElement.scrollWidth > doc.documentElement.clientWidth);
        });
        expect(hasOverflow, 'Mobile CRM payment view must not have horizontal overflow').toBe(false);
    }

    async enterEditMode(): Promise<void> {
        const actions = this.page.locator('div:has(> button:has-text("Відмінити"))').last();
        await expect(actions).toBeVisible({ timeout: 10_000 });
        await actions.locator('button').first().click();
        await expect(this.saveButton).toBeVisible({ timeout: 10_000 });
        await expect(this.cancelButton).toBeVisible({ timeout: 10_000 });
    }

    intervalRateInput(intervalLabel: string): Locator {
        return this.page.getByRole('spinbutton', { name: `Ставка: ${intervalLabel}` });
    }

    async setIntervalRate(intervalLabel: string, value: string): Promise<void> {
        const input = this.intervalRateInput(intervalLabel);
        await expect(input).toBeVisible({ timeout: 10_000 });
        await input.click();
        await input.fill(value);
        await input.press('Tab');
    }

    async saveEditAndCapturePatch(orderId: string): Promise<{
        status: number;
        requestPayload: CrmPatchShiftRatesPayload;
    }> {
        const patchPromise = this.page.waitForResponse(
            (res) => res.url().includes(orderId) && res.request().method() === 'PATCH',
            { timeout: 15_000 }
        );
        await this.saveButton.click();
        const res = await patchPromise;
        const status = res.status();
        const requestPayload = crmPatchShiftRatesPayloadSchema.parse(res.request().postDataJSON());
        await expect(this.saveButton).toBeHidden({ timeout: 10_000 });
        return { status, requestPayload };
    }

    async cancelEditAndAssertZeroPatch(orderId: string): Promise<void> {
        const patchCalls: string[] = [];
        const onRequest = (req: { url: () => string; method: () => string }): void => {
            if (req.url().includes(orderId) && req.method() === 'PATCH') {
                patchCalls.push(`${req.method()} ${req.url()}`);
            }
        };
        this.page.on('request', onRequest);
        try {
            await this.cancelButton.click();
            await expect(this.saveButton).toBeHidden({ timeout: 10_000 });
            await expect(
                this.desktopPaymentBlock().locator('.interval-rates--view').filter({ hasText: 'Ставка:' })
            ).toBeVisible({ timeout: 10_000 });
            expect(patchCalls, 'Clicking Cancel must not fire any PATCH request').toEqual([]);
        } finally {
            this.page.off('request', onRequest);
        }
    }

    async assertInvalidRateRejectedOrBlocksSave(
        intervalLabel: string,
        invalidInput: string,
        orderId: string
    ): Promise<void> {
        const input = this.intervalRateInput(intervalLabel);
        await this.setIntervalRate(intervalLabel, invalidInput);
        const currentValue = await input.inputValue();
        if (currentValue !== invalidInput) {
            await expect(input).not.toHaveValue(invalidInput);
            return;
        }
        await this.assertSaveBlockedWithZeroPatch(orderId);
    }

    async assertSaveBlockedWithZeroPatch(orderId: string): Promise<void> {
        const patchCalls: string[] = [];
        const onRequest = (req: { url: () => string; method: () => string }): void => {
            if (req.url().includes(orderId) && req.method() === 'PATCH') {
                patchCalls.push(`${req.method()} ${req.url()}`);
            }
        };
        this.page.on('request', onRequest);
        try {
            await this.saveButton.click();
            const validationIndicator = this.page
                .locator('[aria-invalid="true"], .ant-input-number-status-error, .ant-form-item-explain-error')
                .first();
            await expect(validationIndicator).toBeVisible({ timeout: 5_000 });
            await expect(this.page.getByRole('button', { name: /Скасувати/ })).toBeVisible({ timeout: 5_000 });
            expect(patchCalls, 'Invalid rate must block PATCH submission').toEqual([]);
        } finally {
            this.page.off('request', onRequest);
        }
    }

    async addShiftWithNewInterval(start: string, end: string): Promise<Locator> {
        await expect(this.addShiftButton).toBeVisible({ timeout: 10_000 });
        await this.addShiftButton.scrollIntoViewIfNeeded();
        await this.addShiftButton.click();

        const dateInput = this.page.locator('input[placeholder="– –, – – міс."]').last();
        await expect(dateInput).toBeVisible({ timeout: 10_000 });
        await dateInput.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));

        await expect(async () => {
            await dateInput.click({ timeout: 5_000 });
            const calendarDropdown = this.page.locator('.ant-picker-dropdown:visible').last();
            await expect(calendarDropdown).toBeVisible({ timeout: 3_000 });
            await calendarDropdown
                .locator('.ant-picker-cell-in-view:not(.ant-picker-cell-disabled)')
                .first()
                .click({ timeout: 3_000 });
            await expect(dateInput).not.toHaveValue('', { timeout: 2_000 });
        }).toPass({ timeout: 20_000, intervals: [300, 500, 1_000] });

        const timeInputs = this.page.locator('input[placeholder="– : – –"]');
        await expect(timeInputs).toHaveCount(2, { timeout: 10_000 });
        await timeInputs.nth(0).scrollIntoViewIfNeeded();
        await timeInputs.nth(0).click({ timeout: 10_000 });
        await timeInputs.nth(0).fill(start);
        await timeInputs.nth(0).press('Enter');
        await timeInputs.nth(1).click({ timeout: 10_000 });
        await timeInputs.nth(1).fill(end);
        await timeInputs.nth(1).press('Enter');

        const workersInput = this.page.getByRole('spinbutton', { name: '-' }).last();
        await workersInput.fill('2');

        const newRateInput = this.intervalRateInput(`${start} – ${end}`);
        await newRateInput.scrollIntoViewIfNeeded();
        await expect(newRateInput).toBeVisible({ timeout: 10_000 });
        return newRateInput;
    }

    async assertSidebarOrderRate(orderName: string, expectedPattern: RegExp): Promise<void> {
        await expect(this.activeOrders.searchInput).toBeVisible({ timeout: 10_000 });
        const expectedToken = orderName.split(' ')[1] ?? orderName;
        const listResPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/v1/orders/order/') &&
                res.url().includes(encodeURIComponent(expectedToken)) &&
                res.request().method() === 'GET' &&
                res.status() === 200,
            { timeout: 15_000 }
        );
        await this.activeOrders.searchInput.fill('');
        await this.activeOrders.searchInput.fill(orderName);
        await listResPromise;
        const card = this.page.locator('.card-order').filter({ hasText: orderName }).first();
        await expect(card).toBeVisible({ timeout: 10_000 });
        await expect(card).toContainText(expectedPattern, { timeout: 10_000 });
    }

    async assertMobileSidebarOrderRate(orderName: string, expectedPattern: RegExp): Promise<void> {
        const backToListBtn = this.page.locator('main button').first();
        await expect(backToListBtn).toBeVisible({ timeout: 10_000 });
        await backToListBtn.click();
        const ordersToggleBtn = this.page.locator('main button').nth(1);
        await expect(ordersToggleBtn).toBeVisible({ timeout: 10_000 });
        await ordersToggleBtn.click();

        await expect(this.activeOrders.searchInput).toBeVisible({ timeout: 10_000 });
        const expectedToken = orderName.split(' ')[1] ?? orderName;
        const listResPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/v1/orders/order/') &&
                res.url().includes(encodeURIComponent(expectedToken)) &&
                res.request().method() === 'GET' &&
                res.status() === 200,
            { timeout: 15_000 }
        );
        await this.activeOrders.searchInput.fill('');
        await this.activeOrders.searchInput.fill(orderName);
        await listResPromise;
        await expect(this.page.getByText(orderName, { exact: false }).first()).toBeVisible({ timeout: 10_000 });
        await expect(this.page.getByText(expectedPattern).first()).toBeVisible({ timeout: 10_000 });
    }

    async gotoPremoderationAndAssertOrderRate(orderName: string, expectedPattern: RegExp): Promise<void> {
        const listPromise = this.page.waitForResponse(
            (res) => res.url().includes('/v1/orders/') && res.request().method() === 'GET' && res.status() === 200,
            { timeout: 15_000 }
        );
        await this.page.goto(`${this.baseUrl}/orders`, { waitUntil: 'domcontentloaded' });
        await listPromise;
        const card = this.page.locator('.card-order-wrap').filter({ hasText: orderName }).first();
        await expect(card).toBeVisible({ timeout: 15_000 });
        await expect(card).toContainText(expectedPattern, { timeout: 10_000 });
        await expect(this.page.locator('.ant-table-column-sorter')).toHaveCount(0);
    }

    async searchXssAndAssertSafe(payload: string): Promise<void> {
        await expect(this.activeOrders.searchInput).toBeVisible({ timeout: 10_000 });
        await this.activeOrders.searchInput.fill(payload);
        const xssTriggered = await this.page.evaluate(() =>
            Boolean((globalThis as Record<string, unknown>).__xssTriggered)
        );
        expect(xssTriggered, 'XSS payload in CRM search must not execute').toBe(false);
    }
}
