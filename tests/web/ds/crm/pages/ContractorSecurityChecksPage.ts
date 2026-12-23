import { expect, type Locator, type Page } from '@playwright/test';
import { ActiveOrdersPage } from '@tests/web/ds/crm/pages/ActiveOrdersPage.js';

export type SecurityCheckUiStatusLabel = 'На перевірці' | 'Пройдено' | 'Не пройдено';

export class ContractorSecurityChecksPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly activeOrders: ActiveOrdersPage;
    readonly sbTab: Locator;
    readonly sectionHeading: Locator;
    readonly addCheckButton: Locator;
    readonly addModalTitle: Locator;
    readonly editModalTitle: Locator;
    readonly activeModal: Locator;
    readonly statusSegmented: Locator;
    readonly companySelect: Locator;
    readonly dateInput: Locator;
    readonly commentInput: Locator;
    readonly cancelModalButton: Locator;
    readonly submitAddButton: Locator;
    readonly submitSaveButton: Locator;
    readonly confirmDialog: Locator;

    constructor(page: Page, baseUrl: string) {
        this.page = page;
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.activeOrders = new ActiveOrdersPage(page, baseUrl);
        this.sbTab = page.getByRole('tab', { name: 'Перевірки СБ' });
        this.sectionHeading = page.getByText('Перевірки служби безпеки', { exact: true });
        this.addCheckButton = page.getByRole('button', { name: 'Додати перевірку' });
        this.addModalTitle = page.getByText('Додати перевірку службою безпеки', { exact: true });
        this.editModalTitle = page.getByText('Змінити статус перевірки', { exact: true });
        this.activeModal = page.locator('.ant-modal-content:visible').first();
        this.statusSegmented = this.activeModal.locator('.ant-segmented.sb-check-status-segmented');
        this.companySelect = this.activeModal.locator('.ant-select').first();
        this.dateInput = this.activeModal.locator('input[placeholder="дд/мм/рррр"]').first();
        this.commentInput = this.activeModal.locator('textarea').first();
        this.cancelModalButton = this.activeModal.getByRole('button', { name: 'Скасувати' });
        this.submitAddButton = this.activeModal.getByRole('button', { name: 'Додати' });
        this.submitSaveButton = this.activeModal.getByRole('button', { name: 'Зберегти' });
        this.confirmDialog = page
            .locator('.ant-modal-confirm:visible, .ant-modal-content:visible')
            .filter({ hasNotText: 'Змінити статус перевірки' })
            .last();
    }

    startRuntimeGuard(): void {
        this.activeOrders.startRuntimeGuard();
    }

    stopRuntimeGuard(): void {
        this.activeOrders.stopRuntimeGuard();
    }

    assertZeroRuntimeErrors(): void {
        this.activeOrders.assertZeroRuntimeErrors();
    }

    async loginAs(email: string, password: string): Promise<void> {
        await this.activeOrders.loginAs(email, password);
    }

    async openContractorSecurityChecksTab(contractorId: string): Promise<void> {
        await this.page.goto(`${this.baseUrl}/contractors/contractor/${contractorId}`, {
            waitUntil: 'domcontentloaded',
        });
        await expect(this.sbTab).toBeVisible({ timeout: 15_000 });
        const getPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(`/v1/users/crm/contractors/${contractorId}/security-checks/`) &&
                res.request().method() === 'GET' &&
                res.status() === 200,
            { timeout: 15_000 }
        );
        await this.sbTab.click();
        await getPromise;
        await expect(this.sectionHeading).toBeVisible({ timeout: 10_000 });
    }

    async openAddModal(): Promise<void> {
        await expect(this.addCheckButton).toBeVisible({ timeout: 10_000 });
        await this.addCheckButton.click();
        await expect(this.addModalTitle).toBeVisible({ timeout: 10_000 });
    }

    async openEditModalForCompany(companyName: string): Promise<void> {
        const card = this.page.getByText(companyName, { exact: true }).first();
        await expect(card).toBeVisible({ timeout: 10_000 });
        await card.click();
        await expect(this.editModalTitle).toBeVisible({ timeout: 10_000 });
    }

    async selectStatus(statusLabel: SecurityCheckUiStatusLabel): Promise<void> {
        const option = this.statusSegmented
            .locator('label.ant-segmented-item')
            .filter({ hasText: new RegExp(`^${statusLabel}$`) });
        await expect(option).toBeVisible({ timeout: 10_000 });
        await option.click();
    }

    async selectCompany(companyName: string): Promise<void> {
        await expect(this.companySelect).toBeVisible({ timeout: 10_000 });
        await this.companySelect.click();
        const searchInput = this.companySelect.locator('input[role="combobox"]');
        if (await searchInput.isVisible().catch(() => false)) {
            await searchInput.fill(companyName);
        }
        const dropdownOption = this.page
            .locator('.ant-select-dropdown:visible .ant-select-item-option')
            .filter({ hasText: companyName })
            .first();
        await expect(dropdownOption).toBeVisible({ timeout: 10_000 });
        await dropdownOption.click();
    }

    async fillDate(ddMmYyyy: string): Promise<void> {
        const normalizedDisplay = ddMmYyyy.replace(/\//g, '.');
        const [day, month, year] = normalizedDisplay.split('.');
        await expect(this.dateInput).toBeVisible({ timeout: 10_000 });
        await this.dateInput.click();
        const pickerDropdown = this.page.locator('.ant-picker-dropdown:visible');
        await expect(pickerDropdown).toBeVisible({ timeout: 5_000 });
        const isoCell = pickerDropdown.locator(`td.ant-picker-cell-in-view[title="${year}-${month}-${day}"]`);
        if (await isoCell.isVisible().catch(() => false)) {
            await isoCell.click();
        } else {
            await this.dateInput.press('ControlOrMeta+a');
            await this.dateInput.press('Backspace');
            await this.dateInput.fill(normalizedDisplay);
            await this.dateInput.press('Enter');
        }
        await expect(pickerDropdown).toBeHidden({ timeout: 5_000 });
        await expect(this.dateInput).toHaveValue(normalizedDisplay, { timeout: 5_000 });
    }

    async fillComment(comment: string): Promise<void> {
        await expect(this.commentInput).toBeVisible({ timeout: 10_000 });
        await this.commentInput.fill(comment);
    }

    async submitAddExpectSuccess(contractorId: string): Promise<number> {
        const postPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(`/v1/users/crm/contractors/${contractorId}/security-checks/`) &&
                res.request().method() === 'POST',
            { timeout: 15_000 }
        );
        await this.submitAddButton.click();
        const res = await postPromise;
        expect(res.ok(), `POST security-check must succeed, got ${res.status()}`).toBe(true);
        await expect(this.addModalTitle).toBeHidden({ timeout: 10_000 });
        return res.status();
    }

    async submitSaveExpectDirectPatch(contractorId: string): Promise<number> {
        const patchPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(`/v1/users/crm/contractors/${contractorId}/security-checks/`) &&
                res.request().method() === 'PATCH',
            { timeout: 15_000 }
        );
        await this.submitSaveButton.click();
        const res = await patchPromise;
        expect(res.status(), 'PATCH security-check must return 200').toBe(200);
        await expect(this.editModalTitle).toBeHidden({ timeout: 10_000 });
        return res.status();
    }

    async submitSaveCapturePatchPayload(
        contractorId: string
    ): Promise<{ status: number; payload: Record<string, unknown> }> {
        const patchPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(`/v1/users/crm/contractors/${contractorId}/security-checks/`) &&
                res.request().method() === 'PATCH',
            { timeout: 15_000 }
        );
        await this.submitSaveButton.click();
        const res = await patchPromise;
        await expect(this.confirmDialog, 'Confirm dialog must not appear for direct PATCH').toHaveCount(0);
        const rawBody = res.request().postData();
        expect(rawBody, 'PATCH request must include a JSON body').toBeTruthy();
        const payload = JSON.parse(rawBody!) as Record<string, unknown>;
        expect(res.status(), 'PATCH security-check must return 200').toBe(200);
        await expect(this.editModalTitle).toBeHidden({ timeout: 10_000 });
        return { status: res.status(), payload };
    }

    async clickSaveExpectConfirmDialog(): Promise<void> {
        await this.submitSaveButton.click();
        await expect(this.confirmDialog).toBeVisible({ timeout: 10_000 });
    }

    async confirmFailedStatusDialog(contractorId: string): Promise<number> {
        const patchPromise = this.page.waitForResponse(
            (res) =>
                res.url().includes(`/v1/users/crm/contractors/${contractorId}/security-checks/`) &&
                res.request().method() === 'PATCH',
            { timeout: 15_000 }
        );
        const confirmBtn = this.confirmDialog.getByRole('button', { name: /Підтвердити|Так|Зберегти|ОК|OK/i }).first();
        await expect(confirmBtn).toBeVisible({ timeout: 10_000 });
        await confirmBtn.click();
        const res = await patchPromise;
        expect(res.status(), 'PATCH security-check to failed must return 200').toBe(200);
        await expect(this.editModalTitle).toBeHidden({ timeout: 10_000 });
        return res.status();
    }

    async cancelConfirmDialog(): Promise<void> {
        const cancelBtn = this.confirmDialog.getByRole('button', { name: /Скасувати|Ні/i }).first();
        await expect(cancelBtn).toBeVisible({ timeout: 10_000 });
        await cancelBtn.click();
        await expect(this.editModalTitle).toBeVisible({ timeout: 10_000 });
    }

    async assertCardVisible(options: {
        companyName: string;
        badgeText: string;
        comment?: string;
        dateText?: string;
    }): Promise<void> {
        await expect(this.page.getByText(options.companyName, { exact: true }).first()).toBeVisible({
            timeout: 10_000,
        });
        await expect(this.page.getByText(options.badgeText, { exact: true }).first()).toBeVisible({
            timeout: 10_000,
        });
        if (options.comment) {
            await expect(this.page.getByText(options.comment, { exact: false }).first()).toBeVisible({
                timeout: 10_000,
            });
        }
        if (options.dateText) {
            await expect(this.page.getByText(options.dateText, { exact: false }).first()).toBeVisible({
                timeout: 10_000,
            });
        }
    }

    async assertNoDeleteButtonInEditModal(): Promise<void> {
        await expect(this.activeModal.getByRole('button', { name: /Видалити|Delete/i })).toHaveCount(0);
    }

    async assertCompanyValidationErrorVisible(): Promise<void> {
        await expect(this.activeModal.locator('.ant-form-item-explain-error').first()).toBeVisible({
            timeout: 10_000,
        });
    }

    async closeModalWithCancel(): Promise<void> {
        await this.cancelModalButton.click();
        await expect(this.addModalTitle).toBeHidden({ timeout: 10_000 });
    }

    trackSecurityCheckPatchRequests(): { urls: string[]; stop: () => void } {
        const urls: string[] = [];
        const onReq = (req: { method: () => string; url: () => string }): void => {
            if (req.method() === 'PATCH' && req.url().includes('/security-checks/')) {
                urls.push(req.url());
            }
        };
        this.page.on('request', onReq);
        return {
            urls,
            stop: () => this.page.off('request', onReq),
        };
    }
}
