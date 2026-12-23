import { expect, type Locator, type Page } from '@playwright/test';
import { z } from 'zod';
import { HrOrderSecurityPage } from '@tests/web/ds/hr/pages/HrOrderSecurityPage.js';
import { HrOrderAddressPage } from '@tests/web/ds/hr/pages/HrOrderAddressPage.js';
import { ORDER_ADDRESS_DATASETS } from '@tests/web/ds/hr/specs/order-address-tab/support/orderAddressFixtures.js';

export type ShiftIconKind = 'day' | 'night' | 'unknown';

export interface HrRuntimeReport {
    pageErrors: string[];
    consoleErrors: string[];
    failedApiCalls: string[];
}

export const hrCreateOrderPayloadSchema = z.looseObject({
    hourly_rate: z.union([z.string(), z.number()]),
    order_time: z
        .array(
            z.looseObject({
                shifts: z
                    .array(
                        z.looseObject({
                            start: z.string(),
                            end: z.string(),
                            hourly_rate: z.union([z.string(), z.number()]),
                        })
                    )
                    .min(1),
            })
        )
        .min(1),
});

export type HrCreateOrderPayload = z.infer<typeof hrCreateOrderPayloadSchema>;

export class HrShiftRatesPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly securityPage: HrOrderSecurityPage;
    readonly addShiftButton: Locator;
    readonly summarizeButton: Locator;
    readonly publishButton: Locator;
    readonly startDateInput: Locator;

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
        if (res.url().includes('/v1/') && res.request().method() !== 'OPTIONS' && res.status() >= 500) {
            this.failedApiCalls.push(`${res.request().method()} ${res.status()} ${res.url()}`);
        }
    };

    constructor(page: Page, baseUrl: string) {
        this.page = page;
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.securityPage = new HrOrderSecurityPage(page, this.baseUrl);
        this.addShiftButton = page.getByRole('button', { name: 'Додати зміну' });
        this.summarizeButton = page.getByRole('button', { name: 'Підсумувати' });
        this.publishButton = page.getByRole('button', { name: 'Опублікувати' }).first();
        this.startDateInput = page.getByPlaceholder('Дата старту');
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

    stopRuntimeGuard(): HrRuntimeReport {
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
        expect(this.pageErrors, `Unexpected HR page errors: ${this.pageErrors.join(' | ')}`).toEqual([]);
        expect(this.consoleErrors, `Unexpected HR console errors: ${this.consoleErrors.join(' | ')}`).toEqual([]);
        expect(this.failedApiCalls, `Unexpected HR 5xx API calls: ${this.failedApiCalls.join(' | ')}`).toEqual([]);
    }

    async login(phone: string, otp: string): Promise<void> {
        await this.page.goto(`${this.baseUrl}/login`, { waitUntil: 'domcontentloaded' });
        await expect(this.securityPage.phoneTabButton).toBeVisible({ timeout: 15_000 });
        await this.securityPage.phoneTabButton.click();
        await expect(this.securityPage.phoneInput).toBeVisible({ timeout: 10_000 });
        await this.securityPage.phoneInput.fill(phone);
        await expect(this.securityPage.loginSubmitButton).toBeEnabled({ timeout: 5_000 });
        await this.securityPage.loginSubmitButton.click();

        try {
            await expect(this.securityPage.otpFirstInput).toBeVisible({ timeout: 6_000 });
        } catch {
            // Retry submit once if masked phone input or first click did not trigger OTP request
            await this.securityPage.loginSubmitButton.click();
            await expect(this.securityPage.otpFirstInput).toBeVisible({ timeout: 15_000 });
        }

        await this.securityPage.otpFirstInput.click();
        await this.page.keyboard.type(otp, { delay: 60 });

        const mePromise = this.page.waitForResponse(
            (res) => res.url().includes('/v1/users/contact-person/me/') && res.status() === 200,
            { timeout: 15_000 }
        );
        await this.securityPage.otpConfirmButton.click();
        await mePromise;

        await expect(this.securityPage.continueWithOtpButton.or(this.securityPage.createOrderMenuItem)).toBeVisible({
            timeout: 15_000,
        });
        if (await this.securityPage.continueWithOtpButton.isVisible().catch(() => false)) {
            await this.securityPage.continueWithOtpButton.click();
        }
        await expect(this.securityPage.createOrderMenuItem).toBeVisible({ timeout: 15_000 });
    }

    async gotoWorkspaceExpectUnauthenticatedRedirect(): Promise<void> {
        await this.securityPage.gotoWorkspaceExpectUnauthenticatedRedirect();
    }

    async openCreateOrderStep5(phone: string, otp: string, options?: { alreadyLoggedIn?: boolean }): Promise<void> {
        const addressPage = new HrOrderAddressPage(this.page, this.baseUrl);
        await addressPage.mockDatasetRoutes(ORDER_ADDRESS_DATASETS.D5);
        if (!options?.alreadyLoggedIn) {
            await this.login(phone, otp);
        }
        await this.securityPage.createOrderMenuItem.click();
        await expect(this.page.locator('#company_name')).toBeVisible({ timeout: 15_000 });
        await this.page.locator('#company_name').fill('AQATEST');
        await this.page.locator('#short_description').fill('AQATEST 23603 shift rates');

        const nextBtn = this.page.getByRole('button', { name: 'Наступний крок' });
        await nextBtn.click();

        await this.page.locator('#order_advantages .ant-spin').waitFor({ state: 'hidden', timeout: 15_000 });
        await this.page.locator('#category').fill('Касир');
        await this.page.locator('.ant-select-item-option').getByText('Касир', { exact: true }).click();
        await this.page.locator('#job_responsibilities').fill('AQATEST shift rates responsibilities');
        await this.page.locator('#order_advantages').getByText('Форма', { exact: true }).click();
        await this.page.locator('#age_from').fill('18');
        await this.page.locator('#age_to').fill('60');
        await nextBtn.click();

        await this.page.getByText('Фiзична витривалість', { exact: true }).click();
        await this.page.getByText('IНН', { exact: true }).click();
        await nextBtn.click();

        await nextBtn.click();
        await expect(this.page.locator('#order_time_0_shifts_0_hourly_rate')).toBeVisible({ timeout: 15_000 });
    }

    async assertNoGlobalHourlyRateField(): Promise<void> {
        await expect(this.page.locator('#order_time_0_shifts_0_hourly_rate')).toBeVisible();
        await expect(this.page.locator('#hourly_rate')).toHaveCount(0);
    }

    async pickNextMonthDateRange(startDayIndex = 5, endDayIndex = 6): Promise<void> {
        await this.startDateInput.click();
        const dropdown = this.page.locator('.ant-picker-dropdown:visible').first();
        await expect(dropdown).toBeVisible({ timeout: 10_000 });
        const rightPanel = dropdown.locator('.ant-picker-panel').nth(1);
        const enabledCells = rightPanel.locator('.ant-picker-cell-in-view:not(.ant-picker-cell-disabled)');
        await enabledCells.nth(startDayIndex).click();
        await enabledCells.nth(endDayIndex).click();
        await dropdown.getByRole('button', { name: 'Застосувати' }).click();
    }

    async fillShiftRow(
        shiftIndex: number,
        values: { start: string; end: string; amount?: string; rate?: string }
    ): Promise<void> {
        const startInput = this.page.locator(`#order_time_0_shifts_${shiftIndex}_start`);
        const endInput = this.page.locator(`#order_time_0_shifts_${shiftIndex}_end`);
        await expect(startInput).toBeVisible({ timeout: 10_000 });
        await startInput.click();
        await startInput.fill(values.start);
        await startInput.press('Enter');

        await endInput.click();
        await endInput.fill(values.end);
        await endInput.press('Enter');

        if (values.amount !== undefined) {
            await this.page.locator(`#order_time_0_shifts_${shiftIndex}_amount`).fill(values.amount);
        }
        if (values.rate !== undefined) {
            await this.page.locator(`#order_time_0_shifts_${shiftIndex}_hourly_rate`).fill(values.rate);
        }
    }

    async addShiftRow(): Promise<void> {
        await this.addShiftButton.click();
    }

    async assertShiftIcon(shiftIndex: number, expected: 'day' | 'night'): Promise<void> {
        const pathLocator = this.page.locator('.shift-type-icon').nth(shiftIndex).locator('svg path').first();
        await expect(pathLocator).toBeVisible({ timeout: 10_000 });
        const expectedPrefix = expected === 'day' ? /^M9\.375/ : /^M18\.2453/;
        await expect(pathLocator).toHaveAttribute('d', expectedPrefix, { timeout: 5_000 });
    }

    async submitStep5ToReview(): Promise<void> {
        await this.summarizeButton.click();
        await expect(this.publishButton).toBeVisible({ timeout: 15_000 });
    }

    async assertStep5BlocksSubmitWithInvalidRate(): Promise<void> {
        await this.summarizeButton.click();
        await expect(this.publishButton).toBeHidden();
        await expect(this.page.locator('.ant-form-item-explain-error').first()).toBeVisible({ timeout: 5_000 });
    }

    async editReviewShiftRate(periodIndex: number, shiftIndex: number, newRate: string): Promise<void> {
        const input = this.page.locator(`#order_time_${periodIndex}_shifts_${shiftIndex}_hourly_rate`);
        await expect(input).toBeVisible({ timeout: 10_000 });
        await input.fill(newRate);
        await expect(input).toHaveValue(newRate);
    }

    async publishOrderAndCapturePost(): Promise<{
        status: number;
        requestPayload: HrCreateOrderPayload;
        createdOrderId: string;
    }> {
        const postPromise = this.page.waitForResponse(
            (res) => res.url().includes('/v1/orders/') && res.request().method() === 'POST',
            { timeout: 20_000 }
        );
        await this.publishButton.click();
        const res = await postPromise;
        const status = res.status();
        const requestPayload = hrCreateOrderPayloadSchema.parse(res.request().postDataJSON());
        const responseBody = z.looseObject({ id: z.string().uuid() }).parse(await res.json());
        return {
            status,
            requestPayload,
            createdOrderId: responseBody.id,
        };
    }

    async openOrderDetails(orderId: string): Promise<void> {
        await this.page.goto(`${this.baseUrl}/orderSummary/${orderId}`, { waitUntil: 'domcontentloaded' });
        await expect(this.page.getByText('Години роботи та оплата', { exact: true })).toBeVisible({ timeout: 15_000 });
    }

    async assertOrderDetailShiftContains(expectedText: string): Promise<void> {
        const line = this.page.locator('span.print-tags').filter({ hasText: expectedText }).first();
        await expect(line).toBeVisible({ timeout: 10_000 });
    }

    async assertOrderDetailNightBadgeCount(expectedCount: number): Promise<void> {
        const nightLines = this.page.locator('span.print-tags').filter({ hasText: 'Нічна зміна' });
        await expect(nightLines).toHaveCount(expectedCount, { timeout: 10_000 });
    }

    async openRepeatOrderReview(orderId: string): Promise<void> {
        await this.page.evaluate(() => {
            const win = globalThis as {
                sessionStorage?: { clear: () => void };
                localStorage?: { length: number; key: (i: number) => string | null; removeItem: (k: string) => void };
            };
            win.sessionStorage?.clear();
            if (win.localStorage) {
                const keys: string[] = [];
                for (let i = 0; i < win.localStorage.length; i += 1) {
                    const k = win.localStorage.key(i);
                    if (k && /order|draft|form|copy|schedule/i.test(k)) {
                        keys.push(k);
                    }
                }
                for (const k of keys) {
                    win.localStorage.removeItem(k);
                }
            }
        });
        await this.page.goto('about:blank');
        const orderPromise = this.page.waitForResponse(
            (res) => res.url().includes(orderId) && res.request().method() === 'GET' && res.status() === 200,
            { timeout: 15_000 }
        );
        await this.page.goto(`${this.baseUrl}/orderCopy/${orderId}/review#schedule`, {
            waitUntil: 'domcontentloaded',
        });
        await orderPromise;
        await expect(this.page.locator('#order_time_0_shifts_0_hourly_rate')).toBeVisible({ timeout: 15_000 });
    }

    async assertReviewShiftValues(
        periodIndex: number,
        shiftIndex: number,
        expected: { start: string; end: string; rate: string }
    ): Promise<void> {
        await expect(this.page.locator(`#order_time_${periodIndex}_shifts_${shiftIndex}_start`)).toHaveValue(
            expected.start,
            { timeout: 10_000 }
        );
        await expect(this.page.locator(`#order_time_${periodIndex}_shifts_${shiftIndex}_end`)).toHaveValue(
            expected.end,
            { timeout: 10_000 }
        );
        await expect(this.page.locator(`#order_time_${periodIndex}_shifts_${shiftIndex}_hourly_rate`)).toHaveValue(
            expected.rate,
            { timeout: 10_000 }
        );
    }

    async assertReviewHourlyRateInputCount(expectedCount: number): Promise<void> {
        const rateInputs = this.page.locator('input[id$="_hourly_rate"]');
        await expect(rateInputs).toHaveCount(expectedCount, { timeout: 10_000 });
    }

    async gotoWorkspace(): Promise<void> {
        const ordersPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/v1/users/contact-person/orders/') &&
                res.request().method() === 'GET' &&
                res.status() === 200,
            { timeout: 15_000 }
        );
        await this.page.goto(`${this.baseUrl}/workspace`, { waitUntil: 'domcontentloaded' });
        await ordersPromise;
        await expect(this.page.locator('th').filter({ hasText: 'Варт./год' }).first()).toBeVisible({ timeout: 15_000 });
    }

    async assertWorkspaceRateColumnNotSortable(): Promise<void> {
        const rateHeader = this.page.locator('th').filter({ hasText: 'Варт./год' }).first();
        await expect(rateHeader).toBeVisible({ timeout: 10_000 });
        await expect(rateHeader.locator('button, .MuiTableSortLabel-root, svg')).toHaveCount(0);
    }

    async assertWorkspaceOrderRateText(orderName: string, expectedRateText: string): Promise<void> {
        const row = this.page.locator('tbody tr').filter({ hasText: orderName }).first();
        await expect(row).toBeVisible({ timeout: 15_000 });
        const rateCell = row.locator('td[data-index="5"]');
        await expect(rateCell).toHaveText(expectedRateText, { timeout: 10_000 });
    }
}
