import { expect, type Page } from '@playwright/test';
import { HrOrderSecurityPage } from '@tests/web/ds/hr/pages/HrOrderSecurityPage.js';
import { HrOrderAddressPage } from '@tests/web/ds/hr/pages/HrOrderAddressPage.js';
import { ORDER_ADDRESS_DATASETS } from '@tests/web/ds/hr/specs/order-address-tab/support/orderAddressFixtures.js';

export class HrOrderLunchPage {
    constructor(
        private readonly page: Page,
        private readonly baseUrl: string
    ) {}

    async openSchedule(phone: string, otp: string): Promise<void> {
        const securityPage = new HrOrderSecurityPage(this.page, this.baseUrl);
        const addressPage = new HrOrderAddressPage(this.page, this.baseUrl);
        await addressPage.mockDatasetRoutes(ORDER_ADDRESS_DATASETS.D5);
        await securityPage.loginWithPhoneOtp(phone, otp);
        await securityPage.createOrderMenuItem.click();
        await this.page.locator('#company_name').fill('AQATEST');
        await this.page.locator('#short_description').fill('AQATEST test');
        const next = this.page.getByRole('button', { name: 'Наступний крок' });
        await next.click();
        await this.page.locator('#order_advantages .ant-spin').waitFor({ state: 'hidden' });
        await this.page.locator('#category').fill('Касир');
        await this.page.locator('.ant-select-item-option').getByText('Касир', { exact: true }).click();
        await this.page.locator('#job_responsibilities').fill('AQATEST tasks');
        await this.page.locator('#order_advantages').getByText('Форма', { exact: true }).click();
        await this.page.locator('#age_from').fill('18');
        await this.page.locator('#age_to').fill('60');
        await next.click();
        await this.page.getByText('Фiзична витривалість', { exact: true }).click();
        await this.page.getByText('IНН', { exact: true }).click();
        await next.click();
        await next.click();
        await expect(this.page.getByText('Обідня перерва', { exact: true })).toBeVisible();
    }

    async selectThirtyMinutes(): Promise<string> {
        const duration = this.page.getByRole('combobox', { name: 'Тривалість обідньої перерви' });
        await duration.scrollIntoViewIfNeeded();
        await duration.click();
        await duration.press('Home');
        for (let index = 0; index < 5; index += 1) {
            await duration.press('ArrowDown');
        }
        await duration.press('Enter');
        await expect(this.page.locator('.ant-select-selector').filter({ has: duration })).toContainText('30 хв');
        const payment = this.page.getByText('Оплачується як робочий час', { exact: true });
        await expect(payment).toBeVisible();
        return payment.innerText();
    }
}
