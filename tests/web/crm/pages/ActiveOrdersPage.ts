import { expect, type Locator, type Page } from '@playwright/test';

export interface ActiveOrdersRuntimeReport {
    pageErrors: string[];
    consoleErrors: string[];
    failedApiCalls: string[];
}

export class ActiveOrdersPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly pageHeading: Locator;
    readonly ordersModeRadio: Locator;
    readonly searchInput: Locator;
    readonly deeplinkRoot: Locator;
    readonly deeplinkDivider: Locator;
    readonly deeplinkField: Locator;
    readonly deeplinkIcon: Locator;
    readonly deeplinkInput: Locator;
    readonly copyButton: Locator;
    readonly copiedToast: Locator;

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
        if (res.url().includes('/v1/orders/') && res.request().method() !== 'OPTIONS' && res.status() >= 400) {
            this.failedApiCalls.push(`${res.request().method()} ${res.status()} ${res.url()}`);
        }
    };

    constructor(page: Page, baseUrl: string) {
        this.page = page;
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.pageHeading = page.getByText('Відгуки і пропозиції', { exact: true });
        this.ordersModeRadio = page.locator('label.ant-radio-button-wrapper').nth(1);
        this.searchInput = page.getByPlaceholder(/Пошу/i).first();
        this.deeplinkRoot = page.locator('.order-deeplink');
        this.deeplinkDivider = page.locator('.order-deeplink__divider');
        this.deeplinkField = page.locator('.order-deeplink__field');
        this.deeplinkIcon = this.deeplinkField.locator('svg').first();
        this.deeplinkInput = page.getByRole('textbox', { name: 'Deeplink' });
        this.copyButton = this.deeplinkField.getByRole('button', { name: 'Копіювати' });
        this.copiedToast = page.getByText('Скопійовано!', { exact: true });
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

    stopRuntimeGuard(): ActiveOrdersRuntimeReport {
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
        expect(this.pageErrors, `Unexpected uncaught page errors: ${this.pageErrors.join(' | ')}`).toEqual([]);
        expect(this.consoleErrors, `Unexpected console.error logs: ${this.consoleErrors.join(' | ')}`).toEqual([]);
        expect(this.failedApiCalls, `Unexpected failed /v1/orders/ calls: ${this.failedApiCalls.join(' | ')}`).toEqual(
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

    async gotoActiveOrdersTab(): Promise<void> {
        await this.page.goto(`${this.baseUrl}/activeOrders`, { waitUntil: 'domcontentloaded' });
        await expect(this.pageHeading).toBeVisible({ timeout: 15_000 });
        await expect(this.ordersModeRadio).toBeVisible({ timeout: 15_000 });

        const listResponsePromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/v1/orders/order/?') && res.request().method() === 'GET' && res.status() === 200,
            { timeout: 15_000 }
        );

        await this.ordersModeRadio.click();
        await listResponsePromise;
        await expect(this.page.getByText(/^Order\s+\S+/).first()).toBeVisible({ timeout: 15_000 });
    }

    async gotoActiveOrdersExpectUnauthenticatedRedirect(): Promise<void> {
        const orderStatuses: number[] = [];
        const onRes = (res: { url: () => string; status: () => number; request: () => { method: () => string } }) => {
            if (res.url().includes('/v1/orders/order/') && res.request().method() !== 'OPTIONS') {
                orderStatuses.push(res.status());
            }
        };
        this.page.on('response', onRes);
        try {
            await this.page.goto(`${this.baseUrl}/activeOrders`, { waitUntil: 'domcontentloaded' });
            await this.page.waitForURL((url) => url.pathname.includes('/login'), { timeout: 15_000 });
            await expect(this.deeplinkField).toBeHidden();
            for (const status of orderStatuses) {
                expect([401, 403, 404]).toContain(status);
            }
        } finally {
            this.page.off('response', onRes);
        }
    }

    async selectOrderByName(
        orderName: string,
        expectedFormNumber: string,
        options?: { waitForDetailId?: string }
    ): Promise<void> {
        const expectedHeader = this.page.getByText(`Order ${expectedFormNumber}`, { exact: true });
        if (!options?.waitForDetailId && (await expectedHeader.isVisible().catch(() => false))) {
            return;
        }
        await expect(this.searchInput).toBeVisible({ timeout: 10_000 });
        await this.searchInput.fill('');
        await this.searchInput.fill(orderName);

        // Scope search click to the left list pane (exclude the right-hand detail header)
        const card = this.page
            .locator('div')
            .filter({ has: this.searchInput })
            .last()
            .locator('..')
            .getByText(orderName, { exact: false })
            .first();
        await expect(card).toBeVisible({ timeout: 10_000 });

        if (options?.waitForDetailId) {
            const detailResPromise = this.page.waitForResponse(
                (res) =>
                    res.url().includes(`/v1/orders/order/${options.waitForDetailId}/`) &&
                    res.request().method() === 'GET',
                { timeout: 15_000 }
            );
            await card.click();
            await detailResPromise;
        } else {
            await card.click();
        }
        await expect(expectedHeader).toBeVisible({ timeout: 15_000 });
    }

    async assertDeeplinkVisible(expectedUrl: string): Promise<void> {
        await expect(this.deeplinkRoot).toBeVisible({ timeout: 10_000 });
        await expect(this.deeplinkDivider).toBeVisible();
        await expect(this.deeplinkField).toBeVisible();
        await expect(this.deeplinkIcon).toBeVisible();
        await expect(this.deeplinkInput).toBeVisible();
        await expect(this.deeplinkInput).toHaveAttribute('readonly', '');
        await expect(this.deeplinkInput).toHaveAttribute('title', expectedUrl);
        await expect(this.deeplinkInput).toHaveValue(expectedUrl);
        await expect(this.copyButton).toBeVisible();
        await expect(this.copyButton).toContainText('Копіювати');
    }

    async assertDeeplinkHidden(expectedFormNumber: string): Promise<void> {
        await expect(this.page.getByText(`Order ${expectedFormNumber}`, { exact: true })).toBeVisible({
            timeout: 10_000,
        });
        await expect(this.deeplinkDivider).toBeHidden();
        await expect(this.deeplinkField).toBeHidden();
        await expect(this.deeplinkInput).toBeHidden();
        await expect(this.copyButton).toBeHidden();
    }

    async copyDeeplinkAndVerifyClipboard(expectedUrl: string): Promise<void> {
        await expect(this.copyButton).toBeVisible({ timeout: 10_000 });
        // Clear clipboard first so stale clipboard contents can never cause a false positive
        await this.page.evaluate(() => {
            const nav = (
                globalThis as unknown as { navigator: { clipboard: { writeText: (t: string) => Promise<void> } } }
            ).navigator;
            return nav.clipboard.writeText('');
        });
        await this.copyButton.click();
        await expect(this.copiedToast).toBeVisible({ timeout: 5_000 });
        const clipboardValue = await this.page.evaluate(() => {
            const nav = (globalThis as unknown as { navigator: { clipboard: { readText: () => Promise<string> } } })
                .navigator;
            return nav.clipboard.readText();
        });
        expect(clipboardValue).toBe(expectedUrl);
    }

    async assertReadonlyInputCannotBeEdited(expectedUrl: string): Promise<void> {
        await this.deeplinkInput.click();
        await this.page.keyboard.press('Backspace');
        await this.page.keyboard.type('MUTATED');
        await expect(this.deeplinkInput).toHaveValue(expectedUrl);
    }

    async assertNoHorizontalOverflow(): Promise<void> {
        await expect
            .poll(
                async () => {
                    const metrics = await this.page.evaluate(() => {
                        const g = globalThis as unknown as {
                            document: {
                                documentElement: { scrollWidth: number };
                                querySelector: (s: string) => {
                                    getBoundingClientRect: () => {
                                        left: number;
                                        right: number;
                                        width: number;
                                    };
                                } | null;
                            };
                            getComputedStyle: (el: unknown) => {
                                overflow?: string;
                                textOverflow?: string;
                            };
                            innerWidth: number;
                        };
                        const inputEl = g.document.querySelector('.order-deeplink__url');
                        const btnEl = g.document.querySelector('.order-deeplink__copy');
                        const inputBox = inputEl?.getBoundingClientRect();
                        const btnBox = btnEl?.getBoundingClientRect();
                        const inputStyle = inputEl ? g.getComputedStyle(inputEl) : null;
                        return {
                            pageFits: g.document.documentElement.scrollWidth <= g.innerWidth + 2,
                            nonOverlapping:
                                Boolean(inputBox && btnBox) && (inputBox?.right ?? 0) <= (btnBox?.left ?? 0) + 1,
                            copyInsideViewport: Boolean(btnBox) && (btnBox?.right ?? 0) <= g.innerWidth + 1,
                            inputTruncates:
                                inputStyle?.textOverflow === 'ellipsis' || inputStyle?.overflow === 'hidden',
                        };
                    });
                    return (
                        metrics.pageFits &&
                        metrics.nonOverlapping &&
                        metrics.copyInsideViewport &&
                        metrics.inputTruncates
                    );
                },
                {
                    timeout: 5_000,
                    message: 'Deeplink header must fit viewport, avoid input/button overlap, and clip overflowing URL',
                }
            )
            .toBe(true);
    }

    async assertDeeplinkBoundaryResult(
        expectVisible: boolean,
        expectedFormNumber: string,
        expectedClipboardValue?: string
    ): Promise<void> {
        if (expectVisible && typeof expectedClipboardValue === 'string') {
            await this.assertDeeplinkVisible(expectedClipboardValue);
            await this.assertNoHorizontalOverflow();
            await this.copyDeeplinkAndVerifyClipboard(expectedClipboardValue);
            return;
        }
        await this.assertDeeplinkHidden(expectedFormNumber);
    }
}
