import { expect, type Locator, type Page } from '@playwright/test';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    companySecurityUpdateSchema,
    type CompanySecurityUpdate,
} from '@shared/api/ds/schemas/companySecurity.schema.js';

export interface CompanySecurityRuntimeReport {
    pageErrors: string[];
    consoleErrors: string[];
    failedApiCalls: string[];
}

export interface CapturedCompanySecurityPatch {
    method: string;
    status: number;
    contentType: string;
    body: CompanySecurityUpdate;
}

export class CompanySecurityPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly securitySectionHeading: Locator;
    readonly editSecurityButton: Locator;
    readonly securityNameInput: Locator;
    readonly securityContactInput: Locator;
    readonly securityRequiredCheckbox: Locator;
    readonly saveSecurityButton: Locator;
    readonly cancelSecurityButton: Locator;
    readonly createCompanyButton: Locator;
    readonly createCompanyFormCheckbox: Locator;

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
        this.securitySectionHeading = page.getByText('Служба безпеки', { exact: true }).first();
        this.editSecurityButton = page.getByRole('button', { name: 'Редагувати' }).first();
        this.securityNameInput = page.getByPlaceholder('Введіть імʼя та прізвище').first();
        this.securityContactInput = page
            .getByPlaceholder('Введіть телефон, пошту або назву месенджера і нікнейм')
            .first();
        this.securityRequiredCheckbox = page
            .locator('label', { hasText: /Обов.?язкова перевірка кандидатів службою безпеки/ })
            .first()
            .getByRole('checkbox');
        this.saveSecurityButton = page.getByRole('button', { name: 'Зберегти' }).first();
        this.cancelSecurityButton = page.getByRole('button', { name: 'Скасувати' }).first();
        this.createCompanyButton = page.getByRole('button', { name: /Створити компанію/i }).first();
        this.createCompanyFormCheckbox = page
            .locator('.ant-modal:visible, .ant-drawer:visible, form')
            .filter({ has: page.locator('label', { hasText: /Обов.?язкова перевірка кандидатів службою безпеки/ }) })
            .first()
            .locator('label', { hasText: /Обов.?язкова перевірка кандидатів службою безпеки/ })
            .first()
            .getByRole('checkbox');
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

    stopRuntimeGuard(): CompanySecurityRuntimeReport {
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
        expect(
            this.failedApiCalls,
            `Unexpected failed /v1/companies/ calls: ${this.failedApiCalls.join(' | ')}`
        ).toEqual([]);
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

    async gotoCompanyDetail(companyId: string): Promise<void> {
        const companyGetPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(`/v1/companies/company/${companyId}/`) &&
                res.request().method() === 'GET' &&
                res.status() === 200,
            { timeout: 15_000 }
        );
        await this.page.goto(`${this.baseUrl}/companies/${companyId}`, { waitUntil: 'domcontentloaded' });
        await companyGetPromise;
        await expect(this.securitySectionHeading).toBeVisible({ timeout: 15_000 });
        await expect(this.editSecurityButton).toBeVisible({ timeout: 15_000 });
    }

    async gotoCompanyDetailExpectUnauthenticatedRedirect(companyId: string): Promise<void> {
        const companyStatuses: number[] = [];
        const onRes = (res: { url: () => string; status: () => number; request: () => { method: () => string } }) => {
            if (res.url().includes(`/v1/companies/company/${companyId}/`) && res.request().method() !== 'OPTIONS') {
                companyStatuses.push(res.status());
            }
        };
        this.page.on('response', onRes);
        try {
            await this.page.goto(`${this.baseUrl}/companies/${companyId}`, { waitUntil: 'domcontentloaded' });
            await this.page.waitForURL((url) => url.pathname.includes('/login'), { timeout: 15_000 });
            await expect(this.securitySectionHeading).toBeHidden();
            for (const status of companyStatuses) {
                expect([401, 403, 404]).toContain(status);
            }
        } finally {
            this.page.off('response', onRes);
        }
    }

    async openSecurityEditor(): Promise<void> {
        await expect(this.editSecurityButton).toBeVisible({ timeout: 10_000 });
        await this.editSecurityButton.click();
        await expect(this.securityNameInput).toBeVisible({ timeout: 10_000 });
        await expect(this.securityContactInput).toBeVisible({ timeout: 10_000 });
        await expect(this.securityRequiredCheckbox).toBeVisible({ timeout: 10_000 });
        await expect(this.saveSecurityButton).toBeVisible({ timeout: 10_000 });
    }

    async setSecurityCheckbox(checked: boolean): Promise<void> {
        await expect(this.securityRequiredCheckbox).toBeVisible({ timeout: 10_000 });
        await this.securityRequiredCheckbox.setChecked(checked);
        await expect(this.securityRequiredCheckbox).toBeChecked({ checked });
    }

    async saveSecurityFieldsAndCapture(
        companyId: string,
        fields: { isRequired?: boolean; name?: string; contact?: string }
    ): Promise<CapturedCompanySecurityPatch> {
        await this.openSecurityEditor();
        if (fields.name !== undefined) {
            await this.securityNameInput.fill(fields.name);
        }
        if (fields.contact !== undefined) {
            await this.securityContactInput.fill(fields.contact);
        }
        if (fields.isRequired !== undefined) {
            await this.setSecurityCheckbox(fields.isRequired);
        }

        const patchPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(`/v1/companies/company/${companyId}/`) &&
                (res.request().method() === 'PATCH' || res.request().method() === 'PUT'),
            { timeout: 15_000 }
        );
        await this.saveSecurityButton.click();
        const res = await patchPromise;
        const req = res.request();
        expect(req.method(), 'Company security edit must use PATCH (not PUT) per #23557').toBe('PATCH');
        expect(res.status(), `PATCH /v1/companies/company/${companyId}/ must return 200`).toBe(200);

        const parsed = assertSchema(
            companySecurityUpdateSchema,
            await res.json(),
            `PATCH /v1/companies/company/${companyId}/`
        );
        await expect(this.saveSecurityButton).toBeHidden({ timeout: 10_000 });
        await expect(this.editSecurityButton).toBeVisible({ timeout: 10_000 });
        return {
            method: req.method(),
            status: res.status(),
            contentType: req.headers()['content-type'] ?? '',
            body: parsed,
        };
    }

    async editDraftAndCancelVerifyZeroRequests(
        companyId: string,
        draft: { name: string; contact: string; toggleCheckbox?: boolean }
    ): Promise<void> {
        const mutationRequests: string[] = [];
        const onReq = (req: { url: () => string; method: () => string }) => {
            if (
                req.url().includes(`/v1/companies/company/${companyId}/`) &&
                (req.method() === 'PATCH' || req.method() === 'PUT')
            ) {
                mutationRequests.push(`${req.method()} ${req.url()}`);
            }
        };
        this.page.on('request', onReq);
        try {
            await this.openSecurityEditor();
            await this.securityNameInput.fill(draft.name);
            await this.securityContactInput.fill(draft.contact);
            if (draft.toggleCheckbox) {
                await this.securityRequiredCheckbox.click();
            }
            await this.cancelSecurityButton.click();
            await expect(this.saveSecurityButton).toBeHidden({ timeout: 10_000 });
            await expect(this.editSecurityButton).toBeVisible({ timeout: 10_000 });
            expect(mutationRequests, 'Clicking Скасувати must fire zero PATCH/PUT requests').toEqual([]);
        } finally {
            this.page.off('request', onReq);
        }
    }

    async assertSecurityFieldsInEditor(expected: {
        isRequired: boolean;
        name: string;
        contact: string;
    }): Promise<void> {
        await this.openSecurityEditor();
        await expect(this.securityNameInput).toHaveValue(expected.name, { timeout: 5_000 });
        await expect(this.securityContactInput).toHaveValue(expected.contact, { timeout: 5_000 });
        await expect(this.securityRequiredCheckbox).toBeChecked({ checked: expected.isRequired });
        await this.cancelSecurityButton.click();
        await expect(this.saveSecurityButton).toBeHidden({ timeout: 5_000 });
    }

    async openCreateCompanyFormAndAssertSecurityCheckbox(): Promise<void> {
        await this.page.goto(`${this.baseUrl}/companies`, { waitUntil: 'domcontentloaded' });
        await expect(this.createCompanyButton).toBeVisible({ timeout: 15_000 });
        await this.createCompanyButton.click();
        await expect(this.createCompanyFormCheckbox).toBeVisible({ timeout: 10_000 });
        await expect(this.createCompanyFormCheckbox).toBeEnabled();
        await expect(this.createCompanyFormCheckbox).not.toBeChecked();
    }
}
