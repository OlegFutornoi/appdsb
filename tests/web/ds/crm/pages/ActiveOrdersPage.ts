import { expect, type Locator, type Page } from '@playwright/test';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { orderCloneResponseSchema } from '@shared/api/common/schemas/order.schema.js';

export interface ActiveOrdersRuntimeReport {
    pageErrors: string[];
    consoleErrors: string[];
    failedApiCalls: string[];
}

export type CrmOrderFilterStatusLabel = 'Активні' | 'На паузі' | 'Архівні';
export type CrmOrderFilterDateLabel = 'Сьогодні' | 'Завтра';

export interface CapturedOrderSummary {
    id: string;
    name: string;
    status: string;
    is_open: boolean;
}

export interface CapturedOrdersListRequest {
    url: string;
    searchParams: URLSearchParams;
    statuses: string[];
    isOpen: string | null;
    search: string | null;
    dateEndFrom: string | null;
    dateEndTo: string | null;
    count: number;
    items: CapturedOrderSummary[];
}

const ALL_STATUS_LABELS: readonly CrmOrderFilterStatusLabel[] = ['Активні', 'На паузі', 'Архівні'];

export class ActiveOrdersPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly pageHeading: Locator;
    readonly applyRequestsModeRadio: Locator;
    readonly ordersModeRadio: Locator;
    readonly searchInput: Locator;
    readonly clearSearchButton: Locator;
    readonly filterButton: Locator;
    readonly filterPopover: Locator;
    readonly pickerDropdown: Locator;
    readonly filterChips: Locator;
    readonly leftListPane: Locator;
    readonly loadMoreButton: Locator;
    readonly cloneOrderButton: Locator;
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
        this.applyRequestsModeRadio = page.locator('label.ant-radio-button-wrapper').nth(0);
        this.ordersModeRadio = page.locator('label.ant-radio-button-wrapper').nth(1);
        this.searchInput = page.getByPlaceholder(/Пошу/i).first();
        this.clearSearchButton = page.locator('.ant-input-clear-icon').first();
        this.filterButton = page
            .locator('button.btn.btn-secondary')
            .filter({ hasNotText: /Клонувати|Відмінити/ })
            .first();
        this.filterPopover = page.locator('.ant-popover:visible').first();
        this.pickerDropdown = page.locator('.ant-picker-dropdown:visible').first();
        this.filterChips = page.locator('.ant-tag');
        this.leftListPane = page.locator('div').filter({ has: this.searchInput }).last().locator('..');
        this.loadMoreButton = page.getByRole('button', { name: /Показати більше/i });
        this.cloneOrderButton = page.getByRole('button', { name: 'Клонувати' }).first();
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

    assertZeroRuntimeErrors(options?: { allowedHttpStatuses?: number[] }): void {
        const allowed = options?.allowedHttpStatuses ?? [];
        const isAllowedStatusMsg = (msg: string): boolean =>
            allowed.some(
                (code) =>
                    msg.includes(`status code ${code}`) ||
                    msg.includes(`status of ${code}`) ||
                    msg.includes(` ${code} `) ||
                    msg.startsWith(`${code} `)
            );

        const unexpectedPageErrors = this.pageErrors.filter((m) => !isAllowedStatusMsg(m));
        const unexpectedConsoleErrors = this.consoleErrors.filter((m) => !isAllowedStatusMsg(m));
        const unexpectedApiCalls = this.failedApiCalls.filter((m) => !isAllowedStatusMsg(m));

        expect(unexpectedPageErrors, `Unexpected uncaught page errors: ${unexpectedPageErrors.join(' | ')}`).toEqual(
            []
        );
        expect(
            unexpectedConsoleErrors,
            `Unexpected console.error logs: ${unexpectedConsoleErrors.join(' | ')}`
        ).toEqual([]);
        expect(unexpectedApiCalls, `Unexpected failed /v1/orders/ calls: ${unexpectedApiCalls.join(' | ')}`).toEqual(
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

    private waitForOrdersListResponse(predicate?: (url: URL) => boolean): Promise<CapturedOrdersListRequest> {
        return this.page
            .waitForResponse(
                (res) => {
                    if (res.request().method() !== 'GET' || res.status() !== 200) return false;
                    if (!res.url().includes('/v1/orders/order/?')) return false;
                    const parsed = new URL(res.url());
                    return predicate ? predicate(parsed) : true;
                },
                { timeout: 15_000 }
            )
            .then(async (res) => {
                const parsed = new URL(res.url());
                const json = (await res.json()) as {
                    count?: number;
                    results?: Array<Record<string, unknown>>;
                };
                const rawItems = Array.isArray(json) ? (json as Array<Record<string, unknown>>) : (json.results ?? []);
                const items: CapturedOrderSummary[] = rawItems.map((item) => ({
                    id: String(item.id ?? ''),
                    name: String(item.name ?? ''),
                    status: String(item.status ?? ''),
                    is_open: Boolean(item.is_open),
                }));
                return {
                    url: res.url(),
                    searchParams: parsed.searchParams,
                    statuses: parsed.searchParams.getAll('status'),
                    isOpen: parsed.searchParams.get('is_open'),
                    search: parsed.searchParams.get('search'),
                    dateEndFrom: parsed.searchParams.get('date_end_from'),
                    dateEndTo: parsed.searchParams.get('date_end_to'),
                    count: typeof json.count === 'number' ? json.count : items.length,
                    items,
                };
            });
    }

    async gotoActiveOrdersTabAndCapture(): Promise<CapturedOrdersListRequest> {
        await this.page.goto(`${this.baseUrl}/activeOrders`, { waitUntil: 'domcontentloaded' });
        await expect(this.pageHeading).toBeVisible({ timeout: 15_000 });
        await expect(this.ordersModeRadio).toBeVisible({ timeout: 15_000 });

        const responsePromise = this.waitForOrdersListResponse();
        await this.ordersModeRadio.click();
        const captured = await responsePromise;
        await expect(this.searchInput).toBeVisible({ timeout: 10_000 });
        return captured;
    }

    async searchOrdersAndCapture(query: string): Promise<CapturedOrdersListRequest> {
        await expect(this.searchInput).toBeVisible({ timeout: 10_000 });
        const trimmed = query.trim();
        const responsePromise = this.waitForOrdersListResponse((url) =>
            trimmed.length > 0 ? url.searchParams.get('search') === query : !url.searchParams.has('search')
        );
        await this.searchInput.fill(query);
        return responsePromise;
    }

    async clearSearchAndCapture(): Promise<CapturedOrdersListRequest> {
        const responsePromise = this.waitForOrdersListResponse((url) => !url.searchParams.get('search'));
        if (await this.clearSearchButton.isVisible().catch(() => false)) {
            await this.clearSearchButton.click();
        } else {
            await this.searchInput.fill('');
        }
        return responsePromise;
    }

    async openFiltersPopover(): Promise<void> {
        if (await this.filterPopover.isVisible().catch(() => false)) {
            return;
        }
        await expect(this.filterButton).toBeVisible({ timeout: 10_000 });
        await this.filterButton.click();
        await expect(this.filterPopover).toBeVisible({ timeout: 5_000 });
    }

    async applyFiltersAndCapture(options: {
        statuses: readonly CrmOrderFilterStatusLabel[];
        datePreset?: CrmOrderFilterDateLabel;
    }): Promise<CapturedOrdersListRequest> {
        await this.openFiltersPopover();
        const desired = new Set(options.statuses);

        for (const label of ALL_STATUS_LABELS) {
            const checkboxLabel = this.filterPopover.locator('label', { hasText: label }).first();
            await expect(checkboxLabel).toBeVisible({ timeout: 5_000 });
            const isChecked = await checkboxLabel.getByRole('checkbox').isChecked();
            if (isChecked !== desired.has(label)) {
                await checkboxLabel.click();
            }
        }

        if (options.datePreset) {
            const radioLabel = this.filterPopover.locator('label', { hasText: options.datePreset }).first();
            await expect(radioLabel).toBeVisible({ timeout: 5_000 });
            await radioLabel.click();
        }

        const responsePromise = this.waitForOrdersListResponse();
        await this.filterPopover.getByRole('button', { name: 'Застосувати' }).click();
        const captured = await responsePromise;
        await expect(this.filterPopover).toBeHidden({ timeout: 5_000 });
        return captured;
    }

    async clearAllFiltersAndCapture(): Promise<CapturedOrdersListRequest> {
        await this.openFiltersPopover();
        const responsePromise = this.waitForOrdersListResponse();
        await this.filterPopover.getByText('Очистити всі', { exact: true }).click();
        const captured = await responsePromise;
        await expect(this.filterPopover).toBeHidden({ timeout: 5_000 });
        return captured;
    }

    async removeFilterChipAndCapture(chipLabel: CrmOrderFilterStatusLabel): Promise<CapturedOrdersListRequest> {
        const chip = this.filterChips.filter({ hasText: chipLabel }).first();
        await expect(chip).toBeVisible({ timeout: 5_000 });
        const closeIcon = chip.locator('.ant-tag-close-icon, svg').first();
        const responsePromise = this.waitForOrdersListResponse();
        await closeIcon.click();
        return responsePromise;
    }

    async getActiveFilterChipLabels(): Promise<string[]> {
        const texts = await this.filterChips.allTextContents();
        return texts.map((t) => t.trim()).filter(Boolean);
    }

    async assertSearchInputValue(expected: string): Promise<void> {
        await expect(this.searchInput).toHaveValue(expected, { timeout: 5_000 });
    }

    async assertActiveFilterChips(expected: readonly string[]): Promise<void> {
        await expect
            .poll(() => this.getActiveFilterChipLabels(), {
                timeout: 5_000,
                message: `Expected active filter chips to equal [${expected.join(', ')}]`,
            })
            .toEqual([...expected]);
    }

    async toggleFilterDraftAndDismissWithoutApplying(statusLabel: CrmOrderFilterStatusLabel): Promise<void> {
        const firedOrderRequests: string[] = [];
        const onReq = (req: { url: () => string; method: () => string }) => {
            if (req.url().includes('/v1/orders/order/?') && req.method() === 'GET') {
                firedOrderRequests.push(req.url());
            }
        };
        this.page.on('request', onReq);
        try {
            await this.openFiltersPopover();
            const checkboxLabel = this.filterPopover.locator('label', { hasText: statusLabel }).first();
            await expect(checkboxLabel).toBeVisible({ timeout: 5_000 });
            await checkboxLabel.click();
            const heading = this.pageHeading;
            await heading.click();
            await expect(this.filterPopover).toBeHidden({ timeout: 5_000 });
            expect(
                firedOrderRequests,
                'Dismissing unapplied filter draft must not trigger /v1/orders/order/ requests'
            ).toEqual([]);
        } finally {
            this.page.off('request', onReq);
        }
    }

    async applyCustomDateRangeAndCapture(options: {
        statuses: readonly CrmOrderFilterStatusLabel[];
        startDateIso: string;
        endDateIso: string;
    }): Promise<CapturedOrdersListRequest> {
        await this.openFiltersPopover();
        const desired = new Set(options.statuses);

        for (const label of ALL_STATUS_LABELS) {
            const checkboxLabel = this.filterPopover.locator('label', { hasText: label }).first();
            await expect(checkboxLabel).toBeVisible({ timeout: 5_000 });
            const isChecked = await checkboxLabel.getByRole('checkbox').isChecked();
            if (isChecked !== desired.has(label)) {
                await checkboxLabel.click();
            }
        }

        const customRadio = this.filterPopover.locator('label', { hasText: 'Свій період' }).first();
        await expect(customRadio).toBeVisible({ timeout: 5_000 });
        await customRadio.click();

        const startInput = this.filterPopover.getByPlaceholder('Початкова дата');
        await expect(startInput).toBeVisible({ timeout: 5_000 });
        await startInput.click();
        await expect(this.pickerDropdown).toBeVisible({ timeout: 5_000 });

        await this.pickerDropdown.locator(`.ant-picker-cell-in-view[title="${options.startDateIso}"]`).first().click();
        await this.pickerDropdown.locator(`.ant-picker-cell-in-view[title="${options.endDateIso}"]`).first().click();
        await this.pickerDropdown.getByRole('button', { name: 'Застосувати' }).click();
        await expect(this.pickerDropdown).toBeHidden({ timeout: 5_000 });

        const responsePromise = this.waitForOrdersListResponse(
            (url) =>
                url.searchParams.get('date_end_from') === options.startDateIso &&
                url.searchParams.get('date_end_to') === options.endDateIso
        );
        await this.filterPopover.getByRole('button', { name: 'Застосувати' }).click();
        const captured = await responsePromise;
        await expect(this.filterPopover).toBeHidden({ timeout: 5_000 });
        return captured;
    }

    async switchToApplyRequestsAndBackToOrders(): Promise<void> {
        await this.applyRequestsModeRadio.click();
        await expect(this.applyRequestsModeRadio).toHaveClass(/ant-radio-button-wrapper-checked/, { timeout: 5_000 });
        await this.ordersModeRadio.click();
        await expect(this.ordersModeRadio).toHaveClass(/ant-radio-button-wrapper-checked/, { timeout: 5_000 });
        await expect(this.searchInput).toBeVisible({ timeout: 10_000 });
    }

    async clickLoadMoreAndVerify(
        page0: CapturedOrdersListRequest,
        expected: {
            statuses: readonly string[];
            search?: string;
            isOpen?: 'true' | 'false';
        }
    ): Promise<CapturedOrdersListRequest> {
        expect(
            page0.count,
            `Expected > 1 page of orders (count > ${page0.items.length}) to verify Показати більше pagination`
        ).toBeGreaterThan(page0.items.length);
        await expect(this.loadMoreButton).toBeVisible({ timeout: 10_000 });
        const responsePromise = this.waitForOrdersListResponse((url) => Number(url.searchParams.get('offset')) > 0);
        await this.loadMoreButton.click();
        const captured = await responsePromise;
        expect(Number(captured.searchParams.get('offset')), 'Load More must send positive offset').toBeGreaterThan(0);
        expect(captured.items.length, 'Load More page must return at least 1 order').toBeGreaterThan(0);
        const page0Ids = new Set(page0.items.map((item) => item.id));
        const duplicates = captured.items.filter((item) => page0Ids.has(item.id)).map((item) => item.id);
        expect(duplicates, 'Load More page must not duplicate page-0 order IDs').toEqual([]);
        this.assertListResponseMatchesFilter(captured, expected);
        return captured;
    }

    async assertOrderVisibleInList(nameFragment: string): Promise<void> {
        await expect(this.leftListPane.getByText(nameFragment, { exact: false }).first()).toBeVisible({
            timeout: 10_000,
        });
    }

    async assertOrderHiddenInList(nameFragment: string): Promise<void> {
        await expect(this.leftListPane.getByText(nameFragment, { exact: false })).toHaveCount(0, {
            timeout: 10_000,
        });
    }

    async assertEmptyListState(): Promise<void> {
        await expect(this.leftListPane.getByText(/₴\/год/)).toHaveCount(0, { timeout: 10_000 });
    }

    async assertCloneButtonVisible(): Promise<void> {
        await expect(this.cloneOrderButton).toBeVisible({ timeout: 10_000 });
        await expect(this.cloneOrderButton).toBeEnabled({ timeout: 5_000 });
    }

    async cloneSelectedOrderAndCapture(expectedSourceOrderId: string): Promise<{ status: number; clonedId: string }> {
        await this.assertCloneButtonVisible();
        const responsePromise = this.page.waitForResponse(
            (res) =>
                res.request().method() === 'POST' &&
                res.url().includes(`/v1/orders/order/${expectedSourceOrderId}/clone/`),
            { timeout: 15_000 }
        );
        await this.cloneOrderButton.click();
        const res = await responsePromise;
        expect(res.status(), `POST /v1/orders/order/${expectedSourceOrderId}/clone/ must return 201`).toBe(201);
        const parsed = assertSchema(
            orderCloneResponseSchema,
            await res.json(),
            `POST /v1/orders/order/${expectedSourceOrderId}/clone/`
        );
        return { status: res.status(), clonedId: parsed.id };
    }

    assertListResponseMatchesFilter(
        captured: CapturedOrdersListRequest,
        expected: {
            statuses: readonly string[];
            search?: string;
            isOpen?: 'true' | 'false';
            requireDateEnd?: boolean;
        }
    ): void {
        expect(new Set(captured.statuses), `Unexpected status params in ${captured.url}`).toEqual(
            new Set(expected.statuses)
        );
        if (expected.isOpen !== undefined) {
            expect(captured.isOpen, `Unexpected is_open param in ${captured.url}`).toBe(expected.isOpen);
        }
        if (expected.search !== undefined) {
            expect(captured.search, `Unexpected search param in ${captured.url}`).toBe(expected.search);
        } else {
            expect(captured.search ?? '', `Expected empty search param in ${captured.url}`).toBe('');
        }
        if (expected.requireDateEnd) {
            expect(captured.dateEndFrom, `Expected date_end_from in ${captured.url}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
            expect(captured.dateEndTo, `Expected date_end_to in ${captured.url}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        }
        const allowed = new Set(expected.statuses);
        const leaked = captured.items.filter((item) => !allowed.has(item.status));
        expect(
            leaked.map((i) => `${i.id}:${i.name}[${i.status}]`),
            `Response leaked orders outside allowed statuses [${expected.statuses.join(', ')}]`
        ).toEqual([]);
    }

    async assertOrderHeaderVisible(formNumber: string): Promise<void> {
        await expect(this.page.getByText(`Order ${formNumber}`, { exact: true })).toBeVisible({ timeout: 15_000 });
    }

    async cancelSelectedOrderAndCapture(orderId: string): Promise<number> {
        const cancelBtn = this.page.getByRole('button', { name: 'Відмінити' }).first();
        await expect(cancelBtn).toBeVisible({ timeout: 10_000 });
        await cancelBtn.click({ timeout: 10_000 });

        const confirmResPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(`/v1/orders/external/${orderId}/change-status/`) &&
                res.request().method() === 'POST',
            { timeout: 15_000 }
        );
        const modalConfirmBtn = this.page
            .locator('.ant-modal-confirm-btns button, .ant-modal-footer button')
            .filter({ hasText: /Так|Підтвердити|Відмінити|OK/i })
            .last();
        await expect(modalConfirmBtn).toBeVisible({ timeout: 5_000 });
        await modalConfirmBtn.click({ timeout: 10_000 });
        const cancelRes = await confirmResPromise;
        return cancelRes.status();
    }

    async attemptProtectedShiftRemovalInEditUi(orderId: string): Promise<{ status: number; errorVisible: boolean }> {
        const actionGroup = this.page.locator('div:has(> button:has-text("Відмінити"))').last();
        const editBtn = actionGroup.locator('button').first();
        await expect(editBtn).toBeVisible({ timeout: 10_000 });
        await editBtn.click({ timeout: 10_000 });

        const saveBtn = this.page.getByRole('button', { name: /Зберегти/i }).first();
        await expect(saveBtn).toBeVisible({ timeout: 10_000 });

        // Scope strictly to the "Зміни" section containing "Додати зміну" (no page-wide index)
        const shiftsSection = this.page
            .locator('div')
            .filter({ has: this.page.getByRole('button', { name: 'Додати зміну' }) })
            .filter({ hasText: 'Зміни' })
            .last();
        const shiftRowIconBtns = shiftsSection
            .locator('button:visible')
            .filter({ has: this.page.locator('svg') })
            .filter({ hasText: /^$/ });
        // Inside the "Зміни" section, each shift row has [edit-time, delete-shift] icon buttons
        const removeShiftBtn = shiftRowIconBtns.nth(1);
        await expect(removeShiftBtn).toBeVisible({ timeout: 10_000 });
        await removeShiftBtn.click({ timeout: 10_000 });

        const responsePromise = this.page.waitForResponse(
            (res) => res.url().includes(`/v1/orders/external/${orderId}/`) && res.request().method() === 'PATCH',
            { timeout: 15_000 }
        );
        await saveBtn.click({ timeout: 10_000 });
        const res = await responsePromise;

        const errorLocator = this.page
            .locator('.ant-message-error, .ant-notification-notice-error, .ant-alert-error, [role="alert"]')
            .first();
        const errorVisible = await errorLocator
            .waitFor({ state: 'visible', timeout: 8_000 })
            .then(() => true)
            .catch(() => false);
        return { status: res.status(), errorVisible };
    }
}
