import { expect, type Locator, type Page } from '@playwright/test';

export interface OnboardingChecklistRuntimeReport {
    pageErrors: string[];
    consoleErrors: string[];
    failedApiCalls: string[];
}

export class OnboardingChecklistPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly phoneTabButton: Locator;
    readonly phoneInput: Locator;
    readonly requestCodeButton: Locator;
    readonly otpFirstInput: Locator;
    readonly loginConfirmButton: Locator;
    readonly continueWithOtpButton: Locator;
    readonly checklistHeading: Locator;
    readonly celebrationHeading: Locator;
    readonly workspaceLandmark: Locator;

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
        this.phoneTabButton = page.getByRole('button', { name: /Телефон/i }).first();
        this.phoneInput = page.getByPlaceholder('+38...');
        this.requestCodeButton = page.getByRole('button', { name: 'Отримати код' });
        this.otpFirstInput = page.locator('input[type="tel"]').first();
        this.loginConfirmButton = page.getByRole('button', { name: 'Увійти' });
        this.continueWithOtpButton = page.getByRole('button', { name: /Продовжити входити по коду/i }).first();
        this.checklistHeading = page.getByText('Швидкий старт', { exact: true }).first();
        this.celebrationHeading = page.getByText(/Готово,\s*вітаємо/i).first();
        this.workspaceLandmark = page.getByText(/Контроль змін|Усі активні|Замовлення/i).first();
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

    stopRuntimeGuard(): OnboardingChecklistRuntimeReport {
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
        expect(this.pageErrors, `Unexpected page errors: ${this.pageErrors.join(' | ')}`).toEqual([]);
        expect(this.consoleErrors, `Unexpected console.error logs: ${this.consoleErrors.join(' | ')}`).toEqual([]);
        expect(this.failedApiCalls, `Unexpected failed /v1/ API calls: ${this.failedApiCalls.join(' | ')}`).toEqual([]);
    }

    assertZeroPageErrors(): void {
        expect(this.pageErrors, `Unexpected uncaught page errors: ${this.pageErrors.join(' | ')}`).toEqual([]);
    }

    async loginWithPhoneOtp(phone: string, otp: string): Promise<void> {
        await this.page.goto(`${this.baseUrl}/login`, { waitUntil: 'domcontentloaded' });
        const phoneTabVisible = await this.phoneTabButton.waitFor({ state: 'visible', timeout: 5_000 }).then(
            () => true,
            () => false
        );
        if (phoneTabVisible) {
            await this.phoneTabButton.click();
        }
        await expect(this.phoneInput).toBeVisible({ timeout: 15_000 });
        const localDigits = phone.replace(/^\+?38/, '').replace(/\D/g, '');
        await this.phoneInput.click();
        await this.phoneInput.fill(`+38${localDigits}`);
        await this.requestCodeButton.click();

        await expect(this.otpFirstInput).toBeVisible({ timeout: 15_000 });
        await this.otpFirstInput.click();
        await this.page.keyboard.type(otp, { delay: 40 });

        const mePromise = this.page.waitForResponse(
            (res) => res.url().includes('/v1/users/contact-person/me/') && res.status() === 200,
            { timeout: 15_000 }
        );
        await this.loginConfirmButton.click();
        await mePromise;

        const continueVisible = await this.continueWithOtpButton.waitFor({ state: 'visible', timeout: 4_000 }).then(
            () => true,
            () => false
        );
        if (continueVisible) {
            await this.continueWithOtpButton.click();
        }
        await this.page.waitForURL((u) => !u.pathname.includes('/login'), { timeout: 15_000 });
    }

    async gotoWorkspace(): Promise<void> {
        await this.page.goto(`${this.baseUrl}/workspace`, { waitUntil: 'domcontentloaded' });
    }

    async gotoWorkspaceAwaitingPortalFeatures(): Promise<void> {
        const pfPromise = this.page.waitForResponse(
            (res) => res.url().includes('/v1/users/portal-features/') && res.request().method() === 'GET',
            { timeout: 15_000 }
        );
        await this.page.goto(`${this.baseUrl}/workspace`, { waitUntil: 'domcontentloaded' });
        const response = await pfPromise;
        expect(response.status()).toBe(200);
        await expect(this.workspaceLandmark).toBeVisible({ timeout: 15_000 });
    }

    async gotoWorkspaceAwaitingOnboarding(): Promise<void> {
        const onbPromise = this.page.waitForResponse(
            (res) => res.url().includes('/v1/users/contact-person/onboarding/') && res.request().method() === 'GET',
            { timeout: 15_000 }
        );
        await this.page.goto(`${this.baseUrl}/workspace`, { waitUntil: 'domcontentloaded' });
        await onbPromise;
        await expect(this.workspaceLandmark).toBeVisible({ timeout: 15_000 });
    }

    async assertChecklistVisible(expectedFraction: string): Promise<void> {
        await expect(this.checklistHeading).toBeVisible({ timeout: 15_000 });
        await expect(this.page.getByText(expectedFraction, { exact: true }).first()).toBeVisible({ timeout: 10_000 });
    }

    async assertProgressRingVisible(expectedPercent: string): Promise<void> {
        await expect(this.page.getByText(expectedPercent, { exact: true }).first()).toBeVisible({ timeout: 10_000 });
    }

    async collapseChecklistViaCloseButton(): Promise<void> {
        const popupHeader = this.checklistHeading.locator('..');
        const closeBtn = popupHeader.locator('button').last();
        await expect(closeBtn).toBeVisible({ timeout: 10_000 });
        await closeBtn.click();
        await expect(this.checklistHeading).toBeHidden({ timeout: 10_000 });
    }

    async expandChecklistFromRing(percentText: string): Promise<void> {
        const ring = this.page.getByText(percentText, { exact: true }).first();
        await expect(ring).toBeVisible({ timeout: 10_000 });
        await ring.click();
        await expect(this.checklistHeading).toBeVisible({ timeout: 10_000 });
    }

    async clickActionButtonAndVerifyPath(buttonLabel: string, expectedPathFragment: string): Promise<void> {
        const btn = this.page.getByRole('button', { name: buttonLabel }).first();
        await expect(btn).toBeVisible({ timeout: 10_000 });
        await expect(btn).toBeEnabled();
        await btn.click();
        await this.page.waitForURL((u) => u.pathname.includes(expectedPathFragment), { timeout: 15_000 });
    }

    async expandStepByTitle(stepTitle: string): Promise<void> {
        const title = this.page.getByText(stepTitle, { exact: true }).first();
        await expect(title).toBeVisible({ timeout: 10_000 });
        await title.click();
    }

    async assertStepButtonDisabled(buttonLabel: string): Promise<void> {
        const btn = this.page.getByRole('button', { name: buttonLabel }).first();
        await expect(btn).toBeVisible({ timeout: 10_000 });
        await expect(btn).toBeDisabled();
    }

    async assertStepButtonEnabled(buttonLabel: string): Promise<void> {
        const btn = this.page.getByRole('button', { name: buttonLabel }).first();
        await expect(btn).toBeVisible({ timeout: 10_000 });
        await expect(btn).toBeEnabled();
    }

    async assertPlatformAssigningTextVisible(): Promise<void> {
        await expect(this.page.getByText(/Ми підбираємо виконавців/i).first()).toBeVisible({ timeout: 10_000 });
    }

    async assertPlatformAssigningTextHidden(): Promise<void> {
        await expect(this.page.getByText(/Ми підбираємо виконавців/i).first()).toBeHidden();
    }

    async assertStartCardVisibleAndClickStart(expectedPostStatus?: number): Promise<void> {
        await expect(this.page.getByText('Ваш чекліст налаштування', { exact: true }).first()).toBeVisible({
            timeout: 15_000,
        });
        const startBtn = this.page.getByRole('button', { name: 'Завершити налаштування' }).first();
        await expect(startBtn).toBeVisible({ timeout: 10_000 });
        const postPromise = this.page.waitForResponse(
            (res) => res.url().includes('/v1/users/contact-person/onboarding/') && res.request().method() === 'POST',
            { timeout: 15_000 }
        );
        await startBtn.click();
        const postRes = await postPromise;
        if (expectedPostStatus !== undefined) {
            expect(postRes.status(), `POST /onboarding/ expected HTTP ${expectedPostStatus}`).toBe(expectedPostStatus);
        }
    }

    async assertCelebrationVisibleAndDismiss(): Promise<void> {
        await expect(this.celebrationHeading).toBeVisible({ timeout: 15_000 });
        const celebrationCard = this.celebrationHeading.locator('..');
        const closeBtn = celebrationCard.locator('button').first();
        await expect(closeBtn).toBeVisible({ timeout: 10_000 });
        const postPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/v1/users/contact-person/onboarding/') &&
                res.request().method() === 'POST' &&
                res.status() === 200,
            { timeout: 15_000 }
        );
        await closeBtn.click();
        await postPromise;
    }

    async assertStartCardVisible(): Promise<void> {
        await expect(this.page.getByText('Ваш чекліст налаштування', { exact: true })).toBeVisible();
    }

    async assertWidgetHidden(): Promise<void> {
        await expect(this.page.getByText('Ваш чекліст налаштування', { exact: true })).toBeHidden();
        await expect(this.checklistHeading).toBeHidden();
        await expect(this.celebrationHeading).toBeHidden();
    }

    async assertUnknownActionTextNotVisible(): Promise<void> {
        await expect(this.page.getByText('Unknown action.')).toBeHidden();
    }
}
