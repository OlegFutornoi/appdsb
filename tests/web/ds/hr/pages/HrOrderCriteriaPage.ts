import { expect, type Locator, type Page } from '@playwright/test';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    experienceRequirementsPageSchema,
    keyRequirementsPageSchema,
    orderAdvantagesPageSchema,
    type ExperienceRequirementItem,
    type KeyRequirementItem,
    type OrderAdvantageItem,
} from '@shared/api/ds/schemas/feedFilters.schema.js';

export interface HrOrderCriteriaRuntimeReport {
    pageErrors: string[];
    consoleErrors: string[];
    failedApiCalls: string[];
}

export interface CapturedHrCriteriaDictionaries {
    orderAdvantages: OrderAdvantageItem[];
    keyRequirements: KeyRequirementItem[];
    experienceRequirements: ExperienceRequirementItem[];
}

export class HrOrderCriteriaPage {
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
    readonly step3Tab: Locator;
    readonly positionNameInput: Locator;
    readonly responsibilitiesInput: Locator;
    readonly ageFromInput: Locator;
    readonly ageToInput: Locator;
    readonly nextStepButton: Locator;
    readonly orderAdvantagesFormItem: Locator;
    readonly keyRequirementsFormItem: Locator;
    readonly experienceFormItem: Locator;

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
        this.step3Tab = page.locator('.ant-steps-item').filter({ hasText: /^3$/ }).first();
        this.positionNameInput = page
            .locator('.ant-form-item')
            .filter({ hasText: 'Назва позиції' })
            .locator('input')
            .first();
        this.responsibilitiesInput = page.locator('#job_responsibilities');
        this.ageFromInput = page.locator('#age_from');
        this.ageToInput = page.locator('#age_to');
        this.nextStepButton = page.getByRole('button', { name: 'Наступний крок' }).first();
        this.orderAdvantagesFormItem = page
            .locator('.ant-form-item')
            .filter({ has: page.locator('label[for="order_advantages"]') })
            .first();
        this.keyRequirementsFormItem = page
            .locator('.ant-form-item')
            .filter({ has: page.locator('label[for="key_requirements"]') })
            .first();
        this.experienceFormItem = page
            .locator('.ant-form-item')
            .filter({ has: page.locator('label[for="experience_requirements2"]') })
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

    stopRuntimeGuard(): HrOrderCriteriaRuntimeReport {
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
        const dictStatuses: number[] = [];
        const onRes = (res: { url: () => string; status: () => number; request: () => { method: () => string } }) => {
            const url = res.url();
            if (
                (url.includes('/v1/orders/order-advantages/') ||
                    url.includes('/v1/orders/key-requirements/') ||
                    url.includes('/v1/orders/expirience-requirements/')) &&
                res.request().method() !== 'OPTIONS'
            ) {
                dictStatuses.push(res.status());
            }
        };
        this.page.on('response', onRes);
        try {
            await this.page.goto(`${this.baseUrl}/workspace`, { waitUntil: 'domcontentloaded' });
            await this.page.waitForURL((url) => url.pathname.includes('/login'), { timeout: 15_000 });
            await expect(this.orderAdvantagesFormItem).toBeHidden();
            await expect(this.keyRequirementsFormItem).toBeHidden();
            for (const status of dictStatuses) {
                expect([401, 403], `Unauthenticated criteria dictionary call returned HTTP ${status}`).toContain(
                    status
                );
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
        await this.page.keyboard.type(otp, { delay: 50 });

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

    async openCancelledOrderAndVerifyWorkingShift(params: { formNumber: string; street: string }): Promise<void> {
        const ordersMenu = this.page.locator('li[title="Мої замовлення"]').first();
        await expect(ordersMenu).toBeVisible({ timeout: 10_000 });
        await ordersMenu.click();

        const archivedTab = this.page
            .getByRole('tab', { name: /Архівні/i })
            .or(this.page.getByText(/Архівні/i))
            .first();
        await expect(archivedTab).toBeVisible({ timeout: 10_000 });
        await archivedTab.click();

        // Locate the exact cancelled order row by its unique street + form_number and verify it has 1 live shift
        const orderRow = this.page.getByRole('row').filter({ hasText: params.street }).first();
        await expect(orderRow).toBeVisible({ timeout: 15_000 });
        await expect(orderRow).toContainText(params.formNumber.split(':')[0]);
        await expect(orderRow).toContainText('0 / 1 / 0');

        const expandBtn = orderRow.getByRole('button', { name: 'Розгорнути' });
        await expect(expandBtn).toBeVisible({ timeout: 10_000 });
        await expect(expandBtn).toBeEnabled({ timeout: 10_000 });
        await expandBtn.click({ timeout: 10_000 });

        // Verify the expanded nested shifts table renders the live working contractor shift row
        const nestedTable = this.page.locator('table table').first();
        await expect(nestedTable).toBeVisible({ timeout: 15_000 });
        await expect(nestedTable.getByRole('columnheader', { name: 'Працівник' })).toBeVisible({ timeout: 5_000 });
        await expect(nestedTable.locator('tbody tr').first()).toBeVisible({ timeout: 10_000 });
        await expect(nestedTable.locator('tbody tr').first()).toContainText('₴/год');
    }

    async openCreateOrderAndCaptureDictionaries(): Promise<CapturedHrCriteriaDictionaries> {
        const advPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/v1/orders/order-advantages/') &&
                res.request().method() === 'GET' &&
                res.status() === 200,
            { timeout: 15_000 }
        );
        const keyReqPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/v1/orders/key-requirements/') &&
                res.request().method() === 'GET' &&
                res.status() === 200,
            { timeout: 15_000 }
        );
        const expReqPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes('/v1/orders/expirience-requirements/') &&
                res.request().method() === 'GET' &&
                res.status() === 200,
            { timeout: 15_000 }
        );

        await this.createOrderMenuItem.click();

        const [advRes, keyReqRes, expReqRes] = await Promise.all([advPromise, keyReqPromise, expReqPromise]);
        const orderAdvantages = assertSchema(
            orderAdvantagesPageSchema,
            await advRes.json(),
            'GET /v1/orders/order-advantages/'
        ).results;
        const keyRequirements = assertSchema(
            keyRequirementsPageSchema,
            await keyReqRes.json(),
            'GET /v1/orders/key-requirements/'
        ).results;
        const experienceRequirements = assertSchema(
            experienceRequirementsPageSchema,
            await expReqRes.json(),
            'GET /v1/orders/expirience-requirements/'
        ).results;

        await expect(this.step2Tab).toBeVisible({ timeout: 15_000 });
        return { orderAdvantages, keyRequirements, experienceRequirements };
    }

    async openStep2(): Promise<void> {
        await this.step2Tab.click();
        await expect(this.orderAdvantagesFormItem).toBeVisible({ timeout: 10_000 });
    }

    async assertStep2AdvantageChipsVisibleAndSelectable(requiredTitles: readonly string[]): Promise<void> {
        for (const title of requiredTitles) {
            const chip = this.orderAdvantagesFormItem.getByText(title, { exact: true }).first();
            await expect(chip, `Step 2 "Переваги замовлення" must render visible chip "${title}"`).toBeVisible({
                timeout: 10_000,
            });
        }

        // Toggle the first required chip on and verify interactive click works without errors
        const firstChip = this.orderAdvantagesFormItem.getByText(requiredTitles[0], { exact: true }).first();
        await firstChip.click();
    }

    async openStep3(): Promise<void> {
        const step3Btn = this.page.getByRole('button', { name: '3', exact: true }).first();
        await step3Btn.click();
        const isStep3Visible = await this.keyRequirementsFormItem.isVisible().catch(() => false);
        if (!isStep3Visible) {
            if (await this.positionNameInput.isVisible().catch(() => false)) {
                await this.positionNameInput.click();
                await this.positionNameInput.fill('Касир');
                const firstOption = this.page.locator('.ant-select-item-option').first();
                await expect(firstOption).toBeVisible({ timeout: 10_000 });
                await firstOption.click();
            }
            if (await this.responsibilitiesInput.isVisible().catch(() => false)) {
                await this.responsibilitiesInput.fill('AQATEST Step 2 -> Step 3 navigation check');
            }
            if (await this.ageFromInput.isVisible().catch(() => false)) {
                await this.ageFromInput.fill('18');
            }
            if (await this.ageToInput.isVisible().catch(() => false)) {
                await this.ageToInput.fill('60');
            }
            await this.nextStepButton.click();
        }
        await expect(this.keyRequirementsFormItem).toBeVisible({ timeout: 10_000 });
    }

    async assertStep3CriteriaVisibleAndSelectable(
        requiredKeyReqTitles: readonly string[],
        requiredExperienceTitles: readonly string[]
    ): Promise<void> {
        for (const title of requiredKeyReqTitles) {
            const chip = this.keyRequirementsFormItem.getByText(title, { exact: true }).first();
            await expect(chip, `Step 3 "Ключові вимоги" must render visible chip "${title}"`).toBeVisible({
                timeout: 10_000,
            });
            await chip.click();
        }

        await expect(this.experienceFormItem).toBeVisible({ timeout: 10_000 });
        for (const title of requiredExperienceTitles) {
            const option = this.experienceFormItem.getByText(title, { exact: true }).first();
            await expect(option, `Step 3 "Досвід" must render visible option "${title}"`).toBeVisible({
                timeout: 10_000,
            });
            await option.click();
        }
    }
}
