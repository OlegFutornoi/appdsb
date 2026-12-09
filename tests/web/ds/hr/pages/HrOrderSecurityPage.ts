import { expect, type Locator, type Page } from '@playwright/test';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    companyExternalBootstrapSchema,
    type CompanyExternalBootstrap,
} from '@shared/api/ds/schemas/companySecurity.schema.js';

export interface HrOrderSecurityRuntimeReport {
    pageErrors: string[];
    consoleErrors: string[];
    failedApiCalls: string[];
}

export class HrOrderSecurityPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly phoneTabButton: Locator;
    readonly phoneInput: Locator;
    readonly loginSubmitButton: Locator;
    readonly otpFirstInput: Locator;
    readonly otpConfirmButton: Locator;
    readonly continueWithOtpButton: Locator;
    readonly createOrderMenuItem: Locator;
    readonly step2Tab: Locator;
    readonly securityRequiredCheckbox: Locator;
    readonly securityNameInput: Locator;
    readonly securityContactInput: Locator;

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
        this.phoneTabButton = page.getByRole('button', { name: 'Телефон' });
        this.phoneInput = page.locator('input[placeholder*="+38"], input[type="tel"], input').first();
        this.loginSubmitButton = page.locator('button[type="submit"]').first();
        this.otpFirstInput = page.locator('input[type="tel"]').first();
        this.otpConfirmButton = page.getByRole('button', { name: 'Увійти' });
        this.continueWithOtpButton = page.getByRole('button', { name: /Продовжити входити по коду/i }).first();
        this.createOrderMenuItem = page.locator('li[title="Створення замовлення"]');
        this.step2Tab = page.locator('.ant-steps-item').filter({ hasText: /^2$/ }).first();
        this.securityRequiredCheckbox = page.locator('#is_security_check_required');
        this.securityNameInput = page.locator('#security_name');
        this.securityContactInput = page.locator('#security_contact');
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

    stopRuntimeGuard(): HrOrderSecurityRuntimeReport {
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

    async gotoWorkspaceExpectUnauthenticatedRedirect(): Promise<void> {
        const bootstrapStatuses: number[] = [];
        const onRes = (res: { url: () => string; status: () => number; request: () => { method: () => string } }) => {
            if (res.url().includes('/v1/companies/company/external/') && res.request().method() !== 'OPTIONS') {
                bootstrapStatuses.push(res.status());
            }
        };
        this.page.on('response', onRes);
        try {
            await this.page.goto(`${this.baseUrl}/workspace`, { waitUntil: 'domcontentloaded' });
            await this.page.waitForURL((url) => url.pathname.includes('/login'), { timeout: 15_000 });
            await expect(this.securityRequiredCheckbox).toBeHidden();
            for (const status of bootstrapStatuses) {
                expect(
                    [401, 403, 404],
                    `Unauthenticated /workspace external company bootstrap returned ${status}`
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

        // Intermediate "Set password / Continue with OTP" prompt may appear for OTP-only HR accounts
        await expect(this.continueWithOtpButton.or(this.createOrderMenuItem)).toBeVisible({ timeout: 15_000 });
        if (await this.continueWithOtpButton.isVisible().catch(() => false)) {
            await this.continueWithOtpButton.click();
        }
        await expect(this.createOrderMenuItem).toBeVisible({ timeout: 15_000 });
    }

    async openCreateOrderStep2AndCaptureBootstrap(): Promise<CompanyExternalBootstrap> {
        const bootstrapPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/v1/companies/company/external/') &&
                res.request().method() === 'GET' &&
                res.status() === 200,
            { timeout: 15_000 }
        );
        await this.createOrderMenuItem.click();
        const res = await bootstrapPromise;
        const parsed = assertSchema(
            companyExternalBootstrapSchema,
            await res.json(),
            'GET /v1/companies/company/external/{hrUserId}/'
        );

        await expect(this.step2Tab).toBeVisible({ timeout: 15_000 });
        await this.step2Tab.click();
        await expect(this.securityRequiredCheckbox).toBeVisible({ timeout: 10_000 });
        await expect(this.securityNameInput).toBeVisible({ timeout: 10_000 });
        await expect(this.securityContactInput).toBeVisible({ timeout: 10_000 });
        return parsed;
    }

    async assertPrefilledSecurityValues(expected: {
        isRequired: boolean;
        name: string;
        contact: string;
    }): Promise<void> {
        await expect(this.securityRequiredCheckbox).toBeChecked({ checked: expected.isRequired, timeout: 5_000 });
        await expect(this.securityNameInput).toHaveValue(expected.name, { timeout: 5_000 });
        await expect(this.securityContactInput).toHaveValue(expected.contact, { timeout: 5_000 });
    }

    async overrideOrderSecurityFields(fields: { isRequired: boolean; name: string; contact: string }): Promise<void> {
        await expect(this.securityRequiredCheckbox).toBeVisible({ timeout: 10_000 });
        await this.securityRequiredCheckbox.setChecked(fields.isRequired);
        await expect(this.securityRequiredCheckbox).toBeChecked({ checked: fields.isRequired });
        await this.securityNameInput.fill(fields.name);
        await this.securityContactInput.fill(fields.contact);
        await expect(this.securityNameInput).toHaveValue(fields.name);
        await expect(this.securityContactInput).toHaveValue(fields.contact);
    }
}
