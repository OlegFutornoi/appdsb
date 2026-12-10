import { expect, type Locator, type Page } from '@playwright/test';

export interface WithdrawnApplyRequestsRuntimeReport {
    pageErrors: string[];
    consoleErrors: string[];
    failedApiCalls: string[];
}

export class WithdrawnApplyRequestsPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly searchInput: Locator;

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
        if (res.url().includes('/v1/') && res.request().method() !== 'OPTIONS' && res.status() >= 400) {
            this.failedApiCalls.push(`${res.request().method()} ${res.status()} ${res.url()}`);
        }
    };

    constructor(page: Page, baseUrl: string) {
        this.page = page;
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.searchInput = page
            .locator('input[placeholder*="Ім"], input[placeholder*="Телефон"], input[placeholder*="Пошук"]')
            .first();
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

    stopRuntimeGuard(): WithdrawnApplyRequestsRuntimeReport {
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
        expect(this.failedApiCalls, `Unexpected failed /v1/ API calls: ${this.failedApiCalls.join(' | ')}`).toEqual([]);
    }

    async loginAs(email: string, password: string): Promise<void> {
        await this.page.goto(`${this.baseUrl}/login`, { waitUntil: 'domcontentloaded' });
        const emailInput = this.page.locator('#email');
        await expect(emailInput).toBeVisible({ timeout: 15_000 });
        await emailInput.fill(email);
        await this.page.locator('#password').fill(password);
        await this.page.locator('button[type="submit"]').click();
        await this.page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15_000 });
    }

    async openApplyRequestsAndVerifyFlag(): Promise<string> {
        const listRespPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/orders/apply-requests/') &&
                res.request().method() === 'GET' &&
                res.status() === 200,
            { timeout: 15_000 }
        );
        await this.page.goto(`${this.baseUrl}/activeOrders`, { waitUntil: 'domcontentloaded' });
        const listResp = await listRespPromise;
        expect(listResp.url(), 'CRM apply-requests must send include_withdrawn=1').toContain('include_withdrawn=1');
        return listResp.url();
    }

    async filterByPhone(phone: string): Promise<void> {
        const digits = phone.replace(/^\+?38/, '');
        await expect(this.searchInput).toBeVisible({ timeout: 10_000 });
        await this.searchInput.fill(digits);
    }

    async selectAndDismissFullWithdrawnCard(phone: string, orderMarker: string, applyRequestId: string): Promise<void> {
        const banners = this.page.locator('.card-contractor--withdrawn-tag');
        await expect(banners.first()).toBeVisible({ timeout: 15_000 });

        const count = await banners.count();
        let matchedIdx = -1;
        for (let i = 0; i < count; i++) {
            await banners.nth(i).click();
            const isTargetOrder = await this.page
                .getByText(orderMarker)
                .first()
                .waitFor({ state: 'visible', timeout: 3_000 })
                .then(
                    () => true,
                    () => false
                );
            if (isTargetOrder) {
                matchedIdx = i;
                break;
            }
        }
        expect(matchedIdx, `Could not locate full-withdrawn card for order ${orderMarker}`).toBeGreaterThanOrEqual(0);

        const card = banners.nth(matchedIdx).locator('..');
        await expect(card).toContainText(phone);

        const dismissPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(`/orders/apply-requests/${applyRequestId}/dismiss/`) &&
                res.request().method() === 'POST',
            { timeout: 15_000 }
        );
        await card.locator('button').last().click();
        const dismissRes = await dismissPromise;
        expect(dismissRes.status(), 'POST dismiss must return 200').toBe(200);
        const body = (await dismissRes.json()) as { apply_request?: string; hidden?: boolean };
        expect(body.apply_request).toBe(applyRequestId);
        expect(body.hidden).toBe(true);
        await expect(this.page.getByText(orderMarker).first()).toBeHidden({ timeout: 10_000 });
    }

    async selectPartialWithdrawnCardAndVerify(contractorName: string, orderMarker: string): Promise<void> {
        const nameCandidates = this.page.getByText(contractorName, { exact: true });
        await expect(nameCandidates.first()).toBeVisible({ timeout: 15_000 });

        const count = await nameCandidates.count();
        let matched = false;
        for (let i = 0; i < count; i++) {
            await nameCandidates.nth(i).click();
            const isTargetOrder = await this.page
                .getByText(orderMarker)
                .first()
                .waitFor({ state: 'visible', timeout: 3_000 })
                .then(
                    () => true,
                    () => false
                );
            if (isTargetOrder) {
                matched = true;
                break;
            }
        }
        expect(matched, `Could not select candidate card for order ${orderMarker}`).toBe(true);

        const changedBanner = this.page.getByText('Кандидат змінив відгук').first();
        await expect(changedBanner).toBeVisible({ timeout: 10_000 });
        await expect(this.page.getByText(/відкликано о \d{2}:\d{2}/).first()).toBeVisible();
        await expect(this.page.getByText('Перевірте зміни праворуч і підтвердіть').first()).toBeVisible();
    }

    async approveRemainingShiftsOnPartialCard(): Promise<{ status: number; assignIds: string[] }> {
        const partialCard = this.page
            .locator('div')
            .filter({ hasText: 'Кандидат змінив відгук' })
            .filter({ has: this.page.getByRole('button', { name: 'Підтвердити' }) })
            .last();
        const approveBtn = partialCard.getByRole('button', { name: 'Підтвердити' }).last();
        await expect(approveBtn).toBeVisible({ timeout: 10_000 });
        await expect(approveBtn).toBeEnabled();

        const approvePromise = this.page.waitForResponse(
            (res) => res.url().includes('/orders/open-shift/') && ['PATCH', 'POST'].includes(res.request().method()),
            { timeout: 15_000 }
        );
        await approveBtn.click();
        const approveRes = await approvePromise;
        const rawPayload = approveRes.request().postData() ?? '{}';
        const parsed = JSON.parse(rawPayload) as { assign?: string[] };
        return {
            status: approveRes.status(),
            assignIds: Array.isArray(parsed.assign) ? parsed.assign : [],
        };
    }
}
