import { expect, type Page, type Response } from '@playwright/test';

export class CrmOrderLunchPage {
    constructor(private readonly page: Page) {}

    async changeLunch(orderId: string): Promise<Response> {
        const actions = this.page.locator('div:has(> button:has-text("Відмінити"))').last();
        await actions.locator('button').first().click();
        const duration = this.page.getByRole('combobox', { name: 'Тривалість обідньої перерви' });
        const durationSelector = this.page.locator('.ant-select-selector').filter({ has: duration });
        await expect(durationSelector).toContainText('30 хв');
        await durationSelector.click({ timeout: 10000 });
        await duration.press('ArrowDown');
        await duration.press('Enter');
        const payment = this.page.getByRole('combobox', { name: 'Обідня перерва', exact: true });
        const paymentSelector = this.page.locator('.ant-select-selector').filter({ has: payment });
        await paymentSelector.click({ timeout: 10000 });
        await this.page
            .locator('.ant-select-dropdown:visible')
            .getByText('Не оплачується — віднімається від робочого часу', { exact: true })
            .click({ timeout: 10000 });
        await expect(durationSelector).toContainText('35 хв');
        await expect(paymentSelector).toContainText('Не оплачується');
        const response = this.page.waitForResponse(
            (res) => res.url().includes(orderId) && res.request().method() === 'PATCH'
        );
        await this.page.getByRole('button', { name: 'Зберегти', exact: true }).click();
        return response;
    }

    async readLunch(expected: string): Promise<string> {
        const payment = this.page.locator('.page-block').filter({
            has: this.page.getByText('Обідня перерва:', { exact: true }),
        });
        const value = payment
            .locator('.interval-rates')
            .filter({
                has: this.page.getByText('Обідня перерва:', { exact: true }),
            })
            .locator('.interval-rates__value');
        await expect(value).toHaveText(expected);
        return value.innerText();
    }
    async readMobileLunch(expected: string): Promise<string> {
        await this.page.getByRole('button', { name: /Оплата/ }).click();
        const row = this.page.locator('.text--14').filter({
            has: this.page.getByText('Обідня перерва:', { exact: true }),
        });
        const value = row.locator('.text--semi');
        await expect(value).toHaveText(expected);
        return value.innerText();
    }
}
