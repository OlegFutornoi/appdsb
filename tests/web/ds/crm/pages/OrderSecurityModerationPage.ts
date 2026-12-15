import { expect, type Locator, type Page } from '@playwright/test';

export interface OrderSecurityModerationRuntimeReport {
    pageErrors: string[];
    consoleErrors: string[];
    failedApiCalls: string[];
}

export class OrderSecurityModerationPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly moderationApproveButton: Locator;
    readonly applyRequestsSearchInput: Locator;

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
        this.moderationApproveButton = page.getByRole('button', { name: 'Підтвердити' }).first();
        this.applyRequestsSearchInput = page.locator('input[placeholder*="Ім"], input[placeholder*="Пошук"]').first();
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

    stopRuntimeGuard(): OrderSecurityModerationRuntimeReport {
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

    async approveOrderOnModeration(orderId: string, orderTitle: string): Promise<void> {
        const listPromise = this.page.waitForResponse(
            (res) => res.url().includes('/v1/orders/') && res.request().method() === 'GET' && res.status() === 200,
            { timeout: 15_000 }
        );
        await this.page.goto(`${this.baseUrl}/orders`, { waitUntil: 'domcontentloaded' });
        await listPromise;

        const orderCard = this.page.locator('.card-order-wrap').filter({ hasText: orderTitle }).first();
        await expect(orderCard).toBeVisible({ timeout: 15_000 });
        await orderCard.click();

        await expect(this.moderationApproveButton).toBeVisible({ timeout: 10_000 });
        await expect(this.moderationApproveButton).toBeEnabled();

        const approvePromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(orderId) &&
                ['POST', 'PATCH', 'PUT'].includes(res.request().method()) &&
                res.status() >= 200 &&
                res.status() < 300,
            { timeout: 15_000 }
        );
        await this.moderationApproveButton.click();
        const res = await approvePromise;
        expect(res.status(), 'Approving order on moderation must return 2xx').toBeGreaterThanOrEqual(200);
        expect(res.status(), 'Approving order on moderation must return 2xx').toBeLessThan(300);
    }

    candidateCard(contractorPhone: string, orderTitle?: string): Locator {
        let locator = this.page
            .locator('div')
            .filter({ hasText: contractorPhone })
            .filter({ has: this.page.getByRole('button', { name: 'Відмовити' }) });
        if (orderTitle) {
            locator = locator.filter({ hasText: orderTitle });
        }
        return locator.last();
    }

    async openApplyRequestsAndVerifySecurityCheckGate(contractorPhone: string, orderTitle: string): Promise<void> {
        await this.page.goto(`${this.baseUrl}/activeOrders`, { waitUntil: 'domcontentloaded' });
        const card = this.candidateCard(contractorPhone);
        await expect(card).toBeVisible({ timeout: 15_000 });
        await card.click();

        // Confirm right-hand detail panel loaded our seeded order
        await expect(this.page.getByText(orderTitle).first()).toBeVisible({ timeout: 10_000 });

        // 1. Security Check badge/accordion must be visible
        const sbHeader = card.getByText('На перевірці СБ', { exact: true }).first();
        await expect(sbHeader).toBeVisible({ timeout: 10_000 });

        // 2. Main shift confirmation button (sibling of Відмовити) must be DISABLED while SB check is pending
        const mainApproveBtn = card.getByRole('button', { name: 'Підтвердити' }).last();
        await expect(mainApproveBtn).toBeVisible({ timeout: 10_000 });
        await expect(mainApproveBtn).toBeDisabled();
    }

    async confirmSecurityCheckInUiAndVerifyUnlock(contractorPhone: string, contractorShiftId: string): Promise<void> {
        const card = this.candidateCard(contractorPhone);
        const sbHeader = card.getByText('На перевірці СБ', { exact: true }).first();
        await sbHeader.click();

        // Inside expanded "На перевірці СБ" block: both Підтвердити and Відхилити appear
        const sbRejectBtn = card.getByRole('button', { name: 'Відхилити' }).first();
        const sbApproveBtn = card.getByRole('button', { name: 'Підтвердити' }).first();
        await expect(sbRejectBtn).toBeVisible({ timeout: 10_000 });
        await expect(sbApproveBtn).toBeVisible({ timeout: 10_000 });
        await expect(sbApproveBtn).toBeEnabled();

        const confirmPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(contractorShiftId) &&
                res.url().includes('confirm-security-check') &&
                res.request().method() === 'POST',
            { timeout: 15_000 }
        );
        await sbApproveBtn.click();
        const confirmRes = await confirmPromise;
        expect(confirmRes.status(), 'POST confirm-security-check must return 200').toBe(200);

        // After Security Check passes, "На перевірці СБ" clears and the main shift Підтвердити button unlocks!
        const mainApproveBtn = card.getByRole('button', { name: 'Підтвердити' }).last();
        await expect(mainApproveBtn).toBeEnabled({ timeout: 15_000 });
    }

    async gotoActiveOrdersExpectUnauthenticatedRedirect(): Promise<void> {
        const apiResponses: Array<{ url: string; status: number }> = [];
        const listener = (res: { url: () => string; status: () => number }): void => {
            if (res.url().includes('/v1/orders/apply-requests')) {
                apiResponses.push({ url: res.url(), status: res.status() });
            }
        };
        this.page.on('response', listener);
        try {
            await this.page.goto(`${this.baseUrl}/activeOrders`, { waitUntil: 'domcontentloaded' });
            await this.page.waitForURL((url) => url.pathname.includes('/login'), { timeout: 15_000 });
            await expect(this.page.locator('#email')).toBeVisible({ timeout: 10_000 });
            for (const entry of apiResponses) {
                expect(
                    [401, 403],
                    `Unauthenticated /activeOrders must not leak apply-requests data (${entry.status} ${entry.url})`
                ).toContain(entry.status);
            }
        } finally {
            this.page.off('response', listener);
        }
    }

    async rejectSecurityCheckInUi(contractorPhone: string, contractorShiftId: string): Promise<void> {
        const card = this.candidateCard(contractorPhone);
        const sbHeader = card.getByText('На перевірці СБ', { exact: true }).first();
        await expect(sbHeader).toBeVisible({ timeout: 10_000 });
        await sbHeader.click();

        const sbRejectBtn = card.getByRole('button', { name: 'Відхилити' }).first();
        await expect(sbRejectBtn).toBeVisible({ timeout: 10_000 });
        await expect(sbRejectBtn).toBeEnabled();

        const rejectPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(contractorShiftId) &&
                res.url().includes('reject-security-check') &&
                res.request().method() === 'POST',
            { timeout: 15_000 }
        );
        await sbRejectBtn.click();
        const rejectRes = await rejectPromise;
        expect(rejectRes.status(), 'POST reject-security-check must return 200').toBe(200);

        await expect(sbHeader).toBeHidden({ timeout: 15_000 });
    }

    async assignUnlockedShiftInUi(contractorPhone: string, contractorId: string): Promise<void> {
        const card = this.candidateCard(contractorPhone);
        const mainApproveBtn = card.getByRole('button', { name: 'Підтвердити' }).last();
        await expect(mainApproveBtn).toBeVisible({ timeout: 10_000 });
        await expect(mainApproveBtn).toBeEnabled({ timeout: 10_000 });

        const assignPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(`/v1/orders/open-shift/${contractorId}/open/`) && res.request().method() === 'PATCH',
            { timeout: 15_000 }
        );
        await mainApproveBtn.click();
        const assignRes = await assignPromise;
        expect(assignRes.status(), 'PATCH open-shift assign must return 200').toBe(200);
    }

    async assertDecoyCardWithoutSecurityGate(contractorPhone: string, orderTitle: string): Promise<void> {
        await this.page.goto(`${this.baseUrl}/activeOrders`, { waitUntil: 'domcontentloaded' });
        const card = this.candidateCard(contractorPhone, orderTitle);
        await expect(card).toBeVisible({ timeout: 15_000 });
        await card.click();

        await expect(card.getByText(orderTitle).first()).toBeVisible({ timeout: 10_000 });
        await expect(card.getByText('На перевірці СБ', { exact: true })).toHaveCount(0);

        const mainApproveBtn = card.getByRole('button', { name: 'Підтвердити' }).last();
        await expect(mainApproveBtn).toBeVisible({ timeout: 10_000 });
        await expect(mainApproveBtn).toBeEnabled({ timeout: 10_000 });
    }
}
