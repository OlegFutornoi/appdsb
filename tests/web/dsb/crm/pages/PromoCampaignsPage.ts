import { expect, type Page } from '@playwright/test';

export class PromoCampaignsPage {
    constructor(private readonly page: Page) {}

    async openCampaigns() {
        const loaded = this.page.waitForResponse(
            (r) => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/v1/tenants/promo-campaigns/')
        );
        await this.page.locator('li[title="Просування"]').click();
        expect((await loaded).status()).toBe(200);
        await expect(this.page).toHaveURL(/\/promo-campaigns\/?(?:\?.*)?$/);
        for (const heading of ['Кампанія', 'Статус', 'Локацій', 'Змін', 'Звіт']) {
            await expect(this.page.getByRole('columnheader', { name: heading, exact: true })).toBeVisible();
        }
    }

    async previewCampaign(name: string, badge: string, store: string, period: [string, string]) {
        const next = this.page.getByRole('button', { name: 'Далі', exact: true });
        await this.page.getByText('Створити кампанію', { exact: true }).click();
        await this.page.getByPlaceholder('Введіть назву...').fill(name);
        await next.click();
        await this.page.getByPlaceholder('10', { exact: true }).fill('10');
        await this.page.getByPlaceholder('+10% кешбек бонусів').fill(badge);
        await next.click();
        const dates = this.page.getByPlaceholder('дд.мм.рррр');
        for (const [index, date] of period.entries()) {
            await dates.nth(index).fill(date);
            await dates.nth(index).press('Tab');
        }
        await next.click();
        const search = this.page.getByPlaceholder('Пошук за назвою або адресою...');
        await search.fill(store);
        await this.page.getByText(`Магазин · ${store}`, { exact: true }).click();
        await expect(this.page.getByText('1/100', { exact: true })).toBeVisible();
        await expect(this.page.getByText(badge, { exact: true })).toHaveCount(2);
        await expect(this.page.getByRole('button', { name: 'Запустити кампанію' })).toBeEnabled();
    }
}
