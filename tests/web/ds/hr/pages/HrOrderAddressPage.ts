import { expect, type Locator, type Page } from '@playwright/test';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    externalOrderAddressesPageSchema,
    type ExternalOrderAddressesPage,
} from '@shared/api/ds/schemas/orderAddresses.schema.js';
import {
    ADDRESS_TAB_LABELS,
    makeOrderCountPage,
    type OrderAddressDatasetMock,
} from '@tests/web/ds/hr/specs/order-address-tab/support/orderAddressFixtures.js';

export interface AddressTabSnapshot {
    text: string;
    selected: boolean;
    disabled: boolean;
}

export interface HrOrderAddressRuntimeReport {
    pageErrors: string[];
    consoleErrors: string[];
    failedApiCalls: string[];
}

export class HrOrderAddressPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly phoneTabButton: Locator;
    readonly phoneInput: Locator;
    readonly loginSubmitButton: Locator;
    readonly otpFirstInput: Locator;
    readonly otpConfirmButton: Locator;
    readonly continueWithOtpButton: Locator;
    readonly createOrderMenuItem: Locator;
    readonly addressModeTabs: Locator;
    readonly addressModeItems: Locator;
    readonly addressStepContainer: Locator;

    private readonly pageErrors: string[] = [];
    private readonly consoleErrors: string[] = [];
    private readonly failedApiCalls: string[] = [];
    private ignoredFailedUrlFragments: string[] = [];
    private guardAttached = false;

    private readonly onPageError = (err: Error): void => {
        this.pageErrors.push(err.message);
    };

    private readonly onConsole = (msg: { type: () => string; text: () => string }): void => {
        const text = msg.text();
        if (msg.type() === 'error') {
            if (this.ignoredFailedUrlFragments.some((frag) => text.includes(frag))) {
                return;
            }
            this.consoleErrors.push(text);
        }
    };

    private readonly onResponse = (res: {
        url: () => string;
        status: () => number;
        request: () => { method: () => string };
    }): void => {
        const url = res.url();
        if (url.includes('/v1/') && res.request().method() !== 'OPTIONS' && res.status() >= 400) {
            if (this.ignoredFailedUrlFragments.some((frag) => url.includes(frag))) {
                return;
            }
            this.failedApiCalls.push(`${res.request().method()} ${res.status()} ${url}`);
        }
    };

    constructor(page: Page, baseUrl: string) {
        this.page = page;
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.phoneTabButton = page.getByRole('button', { name: 'Телефон' });
        this.phoneInput = page.locator('input[placeholder*="+38"], input[type="tel"], input').first();
        this.loginSubmitButton = page.locator('button[type="submit"]').first();
        this.otpFirstInput = page.locator('input[type="tel"]').first();
        this.otpConfirmButton = page.getByRole('button', { name: 'Увійти' });
        this.continueWithOtpButton = page.getByRole('button', { name: /Продовжити входити по коду/i }).first();
        this.createOrderMenuItem = page.locator('li[title="Створення замовлення"]');
        this.addressModeTabs = page.locator('.step4-mode-tabs');
        this.addressModeItems = this.addressModeTabs.locator('.ant-segmented-item');
        this.addressStepContainer = page.locator('.page-block--inner').filter({ has: this.addressModeTabs });
    }

    startRuntimeGuard(ignoredFailedUrlFragments: string[] = []): void {
        if (this.guardAttached) return;
        this.pageErrors.length = 0;
        this.consoleErrors.length = 0;
        this.failedApiCalls.length = 0;
        this.ignoredFailedUrlFragments = [...ignoredFailedUrlFragments];
        this.page.on('pageerror', this.onPageError);
        this.page.on('console', this.onConsole);
        this.page.on('response', this.onResponse);
        this.guardAttached = true;
    }

    stopRuntimeGuard(): HrOrderAddressRuntimeReport {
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
        expect(this.failedApiCalls, `Unexpected failed API calls: ${this.failedApiCalls.join(' | ')}`).toEqual([]);
    }

    assertZeroPageErrors(): void {
        expect(this.pageErrors, `Unexpected uncaught page errors: ${this.pageErrors.join(' | ')}`).toEqual([]);
    }

    async mockDatasetRoutes(dataset: OrderAddressDatasetMock): Promise<void> {
        await this.page.route('**/v1/orders/external/addresses/**', async (route) => {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify(dataset.addressesPage),
            });
        });
        await this.page.route('**/v1/users/contact-person/orders/**', async (route) => {
            const url = new URL(route.request().url());
            const tab = url.searchParams.get('tab');
            const count =
                tab === 'my_active'
                    ? dataset.myActiveCount
                    : tab === 'archive'
                      ? dataset.archiveCount
                      : dataset.allActiveCount;
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify(makeOrderCountPage(count)),
            });
        });
    }

    async mockAddressesError(mode: 'status500' | 'abort'): Promise<void> {
        await this.page.route('**/v1/orders/external/addresses/**', async (route) => {
            if (mode === 'abort') {
                await route.abort('failed');
                return;
            }
            await route.fulfill({
                status: 500,
                contentType: 'application/json',
                body: JSON.stringify({ detail: 'Simulated internal error for QA' }),
            });
        });
    }

    async gotoOrderExpectUnauthenticatedRedirect(orderUserId: string): Promise<void> {
        const addressStatuses: number[] = [];
        const onRes = (res: { url: () => string; status: () => number; request: () => { method: () => string } }) => {
            if (res.url().includes('/v1/orders/external/addresses/') && res.request().method() !== 'OPTIONS') {
                addressStatuses.push(res.status());
            }
        };
        this.page.on('response', onRes);
        try {
            await this.page.goto(`${this.baseUrl}/order/${orderUserId}`, { waitUntil: 'domcontentloaded' });
            const guestPrompt = this.page.getByText('Вітаємо у ДоСправи!');
            await expect(guestPrompt).toBeVisible({ timeout: 15_000 });
            await expect(this.addressModeTabs).toBeHidden();
            for (const status of addressStatuses) {
                expect(
                    [401, 403, 404],
                    `Unauthenticated /order/${orderUserId} addresses call returned ${status}`
                ).toContain(status);
            }
        } finally {
            this.page.off('response', onRes);
        }
    }

    async loginWithPhoneOtp(phone: string, otp: string): Promise<void> {
        await this.page.goto(`${this.baseUrl}/login`, { waitUntil: 'domcontentloaded' });
        await expect(this.phoneTabButton).toBeVisible({ timeout: 15_000 });
        await this.phoneTabButton.click();
        await expect(this.phoneInput).toBeVisible({ timeout: 10_000 });
        await this.phoneInput.fill(phone);
        await this.loginSubmitButton.click();

        await expect(this.otpFirstInput).toBeVisible({ timeout: 15_000 });
        await this.otpFirstInput.click();
        await this.page.keyboard.type(otp, { delay: 60 });

        const mePromise = this.page.waitForResponse(
            (res) => res.url().includes('/v1/users/contact-person/me/') && res.status() === 200,
            { timeout: 15_000 }
        );
        await this.otpConfirmButton.click();
        await mePromise;

        await expect(this.continueWithOtpButton.or(this.createOrderMenuItem)).toBeVisible({ timeout: 15_000 });
        if (await this.continueWithOtpButton.isVisible().catch(() => false)) {
            await this.continueWithOtpButton.click();
        }
        await expect(this.createOrderMenuItem).toBeVisible({ timeout: 15_000 });
    }

    async openCreateOrderAndCaptureAddresses(): Promise<ExternalOrderAddressesPage> {
        const addressesPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/v1/orders/external/addresses/') &&
                res.request().method() === 'GET' &&
                res.status() === 200,
            { timeout: 15_000 }
        );
        await this.createOrderMenuItem.click();
        const res = await addressesPromise;
        const parsed = assertSchema(
            externalOrderAddressesPageSchema,
            await res.json(),
            'GET /v1/orders/external/addresses/'
        );
        await this.addressModeTabs.waitFor({ state: 'attached', timeout: 15_000 });
        await expect(this.addressModeItems).toHaveCount(3, { timeout: 10_000 });
        return parsed;
    }

    async openCreateOrderAllowingAddressFailure(): Promise<void> {
        const failedPromise = this.page
            .waitForResponse(
                (res) => res.url().includes('/v1/orders/external/addresses/') && res.request().method() === 'GET',
                { timeout: 15_000 }
            )
            .catch(() => null);
        await this.createOrderMenuItem.click();
        await failedPromise;
        await this.addressModeTabs.waitFor({ state: 'attached', timeout: 15_000 });
        await expect(this.addressModeItems).toHaveCount(3, { timeout: 10_000 });
    }

    async getAddressSegmentedState(): Promise<AddressTabSnapshot[]> {
        return this.addressModeItems.evaluateAll((els) =>
            els.map((el) => ({
                text: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
                selected: el.classList.contains('ant-segmented-item-selected'),
                disabled: el.classList.contains('ant-segmented-item-disabled'),
            }))
        );
    }

    async assertFirstAndSelectedTab(expectedFirstLabel: string): Promise<void> {
        const tabs = await this.getAddressSegmentedState();
        expect(tabs, 'Expected 3 address mode tabs in .step4-mode-tabs').toHaveLength(3);
        expect(tabs[0].text, `Expected first tab to contain "${expectedFirstLabel}"`).toContain(expectedFirstLabel);
        expect(tabs[0].selected, `Expected first tab "${tabs[0].text}" to be selected by default`).toBe(true);
        expect(tabs[0].disabled, `Expected first tab "${tabs[0].text}" to be enabled`).toBe(false);
    }

    async assertUploadListTabDisabled(): Promise<void> {
        const tabs = await this.getAddressSegmentedState();
        const uploadTab = tabs.find((t) => t.text.includes(ADDRESS_TAB_LABELS.UPLOAD_LIST));
        expect(uploadTab, 'Expected "Завантажити список" tab to exist').toBeDefined();
        expect(uploadTab?.disabled, 'Expected "Завантажити список" tab to be disabled').toBe(true);
    }

    async assertStep4TextContains(expectedText: string): Promise<void> {
        const text = await this.addressStepContainer.textContent();
        expect(text ?? '', `Expected Step 4 container to contain "${expectedText}"`).toContain(expectedText);
    }

    async switchAddressTabAndVerifySelected(label: string): Promise<void> {
        const target = this.addressModeItems.filter({ hasText: label });
        await expect(target).toHaveCount(1, { timeout: 10_000 });
        await target.dispatchEvent('click');
        await expect(target).toHaveClass(/ant-segmented-item-selected/, { timeout: 10_000 });
    }
}
