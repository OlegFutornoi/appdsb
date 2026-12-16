import { expect, type Locator, type Page } from '@playwright/test';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { companyHotListResponseSchema } from '@shared/api/dsb/schemas/storePromotions.schema.js';

export interface LocationsPromoRuntimeReport {
    pageErrors: string[];
    consoleErrors: string[];
    failedApiCalls: string[];
}

export interface CapturedCompaniesListRequest {
    url: string;
    ordering: string | null;
    search: string | null;
    status: number;
    results: Array<{
        id: string;
        name: string;
        shop_number?: string | null;
        is_hot: boolean;
    }>;
}

export interface CapturedStorePromoPut {
    url: string;
    status: number;
    requestBody: {
        promo_month?: string;
        dry_run?: boolean;
        replace?: boolean;
        shops?: Array<{ client_id?: string; shop_number?: string; is_active?: boolean }>;
    };
    responseData: unknown;
}

export class LocationsPromoPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly pageTitle: Locator;
    readonly searchInput: Locator;
    readonly promoteLocationsButton: Locator;
    readonly hotColumnHeader: Locator;
    readonly modal: Locator;
    readonly modalCounter: Locator;
    readonly modalSelect: Locator;
    readonly modalSelectInput: Locator;
    readonly modalMonthPicker: Locator;
    readonly modalSubmitButton: Locator;
    readonly modalCancelButton: Locator;
    readonly tableRows: Locator;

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
        const url = res.url();
        const isTracked =
            url.includes('/companies/company') ||
            url.includes('/orders/store-promotions') ||
            url.includes('/tenants/promo-campaigns');
        if (isTracked && res.request().method() !== 'OPTIONS' && res.status() >= 400) {
            this.failedApiCalls.push(`${res.request().method()} ${res.status()} ${url}`);
        }
    };

    constructor(page: Page, baseUrl: string) {
        this.page = page;
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.pageTitle = page.getByRole('heading', { name: 'Налаштування локацій' });
        this.searchInput = page.getByPlaceholder('Пошук...');
        this.promoteLocationsButton = page.getByRole('button', { name: 'Рекламувати локації' });
        this.hotColumnHeader = page.locator('th').filter({ hasText: 'Гарячі' }).first();
        this.modal = page.locator('.store-promo-modal .ant-modal-content');
        this.modalCounter = page.locator('.store-promo-modal__counter');
        this.modalSelect = page.locator('.store-promo-modal__select');
        this.modalSelectInput = page.locator('.store-promo-modal__select input[type="search"]');
        this.modalMonthPicker = page.locator('.store-promo-modal__month');
        this.modalSubmitButton = this.modal.getByRole('button', { name: 'Рекламувати локації' });
        this.modalCancelButton = this.modal.getByRole('button', { name: 'Скасувати' });
        this.tableRows = page.locator('.ant-table-tbody tr.ant-table-row');
    }

    startRuntimeGuard(): void {
        this.pageErrors.length = 0;
        this.consoleErrors.length = 0;
        this.failedApiCalls.length = 0;
        if (!this.guardAttached) {
            this.page.on('pageerror', this.onPageError);
            this.page.on('console', this.onConsole);
            this.page.on('response', this.onResponse);
            this.guardAttached = true;
        }
    }

    stopRuntimeGuard(): LocationsPromoRuntimeReport {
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

    assertZeroRuntimeErrors(options?: { allowFailedApiCalls?: boolean }): void {
        expect(this.pageErrors, `Unexpected uncaught page errors: ${this.pageErrors.join(' | ')}`).toEqual([]);
        const unexpectedConsoleErrors = options?.allowFailedApiCalls
            ? this.consoleErrors.filter((m) => !m.includes('status of 400'))
            : this.consoleErrors;
        expect(
            unexpectedConsoleErrors,
            `Unexpected console.error logs: ${unexpectedConsoleErrors.join(' | ')}`
        ).toEqual([]);
        if (!options?.allowFailedApiCalls) {
            expect(this.failedApiCalls, `Unexpected >=400 API calls: ${this.failedApiCalls.join(' | ')}`).toEqual([]);
        }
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

    async gotoLocations(): Promise<void> {
        await this.page.goto(`${this.baseUrl}/locations`, { waitUntil: 'domcontentloaded' });
        await expect(this.pageTitle).toBeVisible({ timeout: 15_000 });
        await expect(this.promoteLocationsButton).toBeVisible({ timeout: 15_000 });
    }

    async gotoLocationsExpectUnauthenticatedRedirect(): Promise<void> {
        const apiStatuses: number[] = [];
        const onResponse = (res: {
            url: () => string;
            status: () => number;
            request: () => { method: () => string };
        }) => {
            const url = res.url();
            if (
                (url.includes('/companies/company') || url.includes('/orders/store-promotions')) &&
                res.request().method() !== 'OPTIONS'
            ) {
                apiStatuses.push(res.status());
            }
        };
        this.page.on('response', onResponse);
        try {
            await this.page.goto(`${this.baseUrl}/locations`, { waitUntil: 'load' });
            await this.page.waitForURL((url) => url.pathname.includes('/login'), { timeout: 15_000 });
            await expect(this.pageTitle).toBeHidden({ timeout: 5_000 });
            for (const status of apiStatuses) {
                expect([401, 403], `Unauthenticated /locations leaked HTTP ${status}`).toContain(status);
            }
        } finally {
            this.page.off('response', onResponse);
        }
    }

    async searchTableAndCapture(query: string): Promise<CapturedCompaniesListRequest> {
        const resPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/companies/company/') &&
                res.request().method() === 'GET' &&
                (query === '' || new URL(res.url()).searchParams.get('search') === query),
            { timeout: 15_000 }
        );
        await this.searchInput.fill(query);
        const res = await resPromise;
        const parsedUrl = new URL(res.url());
        const json = assertSchema(
            companyHotListResponseSchema,
            await res.json(),
            'GET /v1/companies/company/ (locations table)'
        );
        return {
            url: res.url(),
            ordering: parsedUrl.searchParams.get('ordering'),
            search: parsedUrl.searchParams.get('search'),
            status: res.status(),
            results: json.results,
        };
    }

    async clickHotSortAndCapture(expectedOrdering: string): Promise<CapturedCompaniesListRequest> {
        const resPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/companies/company/') &&
                res.request().method() === 'GET' &&
                new URL(res.url()).searchParams.get('ordering') === expectedOrdering,
            { timeout: 15_000 }
        );
        await this.hotColumnHeader.click();
        const res = await resPromise;
        const parsedUrl = new URL(res.url());
        const json = assertSchema(
            companyHotListResponseSchema,
            await res.json(),
            'GET /v1/companies/company/ (locations table)'
        );
        return {
            url: res.url(),
            ordering: parsedUrl.searchParams.get('ordering'),
            search: parsedUrl.searchParams.get('search'),
            status: res.status(),
            results: json.results,
        };
    }

    rowByLocationName(nameFragment: string): Locator {
        return this.tableRows.filter({ hasText: nameFragment }).first();
    }

    async toggleRowFlameAndCapture(nameFragment: string): Promise<CapturedStorePromoPut> {
        const row = this.rowByLocationName(nameFragment);
        await expect(row).toBeVisible({ timeout: 10_000 });
        const flameButton = row
            .locator('button[aria-label="Рекламувати локацію"], button[aria-label="Зняти з реклами"]')
            .first();
        await expect(flameButton).toBeVisible({ timeout: 10_000 });

        const putPromise = this.page.waitForResponse(
            (res) => res.url().includes('/orders/store-promotions/') && res.request().method() === 'PUT',
            { timeout: 15_000 }
        );
        await flameButton.click();
        const res = await putPromise;
        const rawReq = res.request().postData();
        const requestBody = rawReq ? (JSON.parse(rawReq) as CapturedStorePromoPut['requestBody']) : {};
        const responseData = await res.json().catch(() => null);
        return {
            url: res.url(),
            status: res.status(),
            requestBody,
            responseData,
        };
    }

    async assertRowHotBadgeState(nameFragment: string, expectedHot: boolean): Promise<void> {
        const row = this.rowByLocationName(nameFragment);
        await expect(row).toBeVisible({ timeout: 10_000 });
        const badge = row.getByText('Гаряча', { exact: true });
        if (expectedHot) {
            await expect(badge).toBeVisible({ timeout: 10_000 });
        } else {
            await expect(badge).toBeHidden({ timeout: 10_000 });
        }
    }

    async openPromoModal(): Promise<void> {
        const promoGetPromise = this.page.waitForResponse(
            (res) => res.url().includes('/orders/store-promotions/') && res.request().method() === 'GET',
            { timeout: 15_000 }
        );
        await this.promoteLocationsButton.click();
        await expect(this.modal).toBeVisible({ timeout: 10_000 });
        await promoGetPromise;
    }

    async closePromoModal(): Promise<void> {
        await this.modalCancelButton.click();
        await expect(this.modal).toBeHidden({ timeout: 10_000 });
    }

    async getModalChipLabels(): Promise<string[]> {
        return this.modal.locator('.store-promo-chip__label').allTextContents();
    }

    async searchInModal(query: string): Promise<void> {
        await this.modalSelect.click();
        const resPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/companies/company/') &&
                res.request().method() === 'GET' &&
                new URL(res.url()).searchParams.get('search') === query,
            { timeout: 15_000 }
        );
        await this.modalSelectInput.fill(query);
        await resPromise;
    }

    async selectModalOptionByText(nameFragment: string): Promise<void> {
        const option = this.page
            .locator('.store-promo-modal__dropdown .store-promo-option')
            .filter({ hasText: nameFragment })
            .first();
        await expect(option).toBeVisible({ timeout: 10_000 });
        await option.click();
    }

    async removeModalChipByText(nameFragment: string): Promise<void> {
        const chip = this.modal.locator('.store-promo-chip').filter({ hasText: nameFragment }).first();
        await expect(chip).toBeVisible({ timeout: 10_000 });
        await chip.locator('.store-promo-chip__remove').click();
    }

    async submitModalAndCapture(): Promise<CapturedStorePromoPut> {
        const putPromise = this.page.waitForResponse(
            (res) => res.url().includes('/orders/store-promotions/') && res.request().method() === 'PUT',
            { timeout: 15_000 }
        );
        await this.modalSubmitButton.click();
        const res = await putPromise;
        const rawReq = res.request().postData();
        const requestBody = rawReq ? (JSON.parse(rawReq) as CapturedStorePromoPut['requestBody']) : {};
        const responseData = await res.json().catch(() => null);
        return {
            url: res.url(),
            status: res.status(),
            requestBody,
            responseData,
        };
    }

    async assertToastVisible(textFragment: string | RegExp): Promise<void> {
        await expect(this.page.locator('.ant-message-notice').filter({ hasText: textFragment }).first()).toBeVisible({
            timeout: 10_000,
        });
    }

    async assertToastDoesNotContain(forbiddenText: string): Promise<void> {
        await expect
            .poll(async () => (await this.page.locator('.ant-message-notice').allTextContents()).join('\n'))
            .not.toContain(forbiddenText);
    }

    async assertModalEmptySearchState(): Promise<void> {
        await expect(this.page.locator('.store-promo-modal__dropdown').getByText('Локацій не знайдено')).toBeVisible({
            timeout: 10_000,
        });
    }

    async getRenderedLocationNames(): Promise<string[]> {
        return this.tableRows.evaluateAll((rows) => rows.map((row) => (row.textContent ?? '').trim()));
    }

    /**
     * Spec-truth check for `#23656` / `#23679`: Admin sidebar must expose a
     * «Реклама» / «Просування» navigation item.
     */
    async assertAdminPromoCampaignsMenuVisible(): Promise<void> {
        const menuItem = this.page.locator(
            'li.ant-menu-item[title*="Реклама"], li.ant-menu-item[title*="Просування"], a[href*="promo-campaigns"]'
        );
        await expect(menuItem.first()).toBeVisible({ timeout: 5_000 });
    }

    /**
     * Spec-truth check for `#23523` items #2–#3: CRM order view must render
     * «Гаряча пропозиція» marker and elevated `+10%` rate (`promoHourlyRate`).
     */
    async openOrderSummaryAndAssertHotOffer(orderId: string, promoHourlyRate: string): Promise<void> {
        await this.page.goto(`${this.baseUrl}/orderSummary/${orderId}`, { waitUntil: 'domcontentloaded' });
        await expect(this.page.getByText(/Гаряча пропозиція/i).first()).toBeVisible({ timeout: 5_000 });
        await expect(this.page.getByText(promoHourlyRate).first()).toBeVisible({ timeout: 5_000 });
    }
}
