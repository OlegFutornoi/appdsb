import { expect, type Locator, type Page, type Response } from '@playwright/test';
import { PROMO_CAMPAIGN_TABLE_HEADERS, isoToDisplayDate } from '@shared/helpers/dsbCampaignWebCases.js';

export interface CampaignWizardInput {
    name: string;
    description?: string;
    rewardValue?: string;
    badge: string;
    store: string;
    period: [string, string];
}

export class PromoCampaignsPage {
    constructor(private readonly page: Page) {}

    get searchInput(): Locator {
        return this.page.getByPlaceholder('Пошук...');
    }

    get createButton(): Locator {
        return this.page.getByRole('button', { name: 'Створити кампанію', exact: true });
    }

    get filtersButton(): Locator {
        return this.page.getByRole('button', { name: 'Фільтри', exact: true });
    }

    get launchButton(): Locator {
        return this.page.getByRole('button', { name: 'Запустити кампанію', exact: true });
    }

    get nextButton(): Locator {
        return this.page.getByRole('button', { name: 'Далі', exact: true });
    }

    get badgeInput(): Locator {
        return this.page.getByPlaceholder('+10% кешбек бонусів');
    }

    get rewardInput(): Locator {
        return this.page.getByPlaceholder('10', { exact: true });
    }

    get exportButton(): Locator {
        return this.page.getByRole('button', { name: /Вивантажити|Експорт/i }).first();
    }

    async clickNextStep(): Promise<void> {
        await this.nextButton.click();
    }

    async assertBadgeBoundaryCase(input: string, expectedSaved: string, expectedLength: number): Promise<void> {
        await this.badgeInput.fill(input);
        await expect(this.badgeInput).toHaveValue(expectedSaved);
        await expect(this.page.getByText(`${expectedLength}/40`, { exact: true })).toBeVisible();
    }

    async assertLocationsCounter(text: string): Promise<void> {
        await expect(this.page.getByText(text, { exact: true })).toBeVisible();
    }

    async triggerReportExport(campaignId: string): Promise<Response> {
        await expect(this.exportButton).toBeVisible();
        const exportPromise = this.page.waitForResponse(
            (r) => r.request().method() === 'GET' && r.url().includes(`/promo-campaigns/${campaignId}/report/export`)
        );
        await this.exportButton.click();
        return exportPromise;
    }

    get tableRows(): Locator {
        return this.page.locator('tbody tr');
    }

    rowByName(name: string): Locator {
        return this.tableRows.filter({ has: this.page.getByRole('button', { name, exact: true }) }).first();
    }

    private escapeRegExp(value: string): string {
        return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    async openCampaigns(): Promise<Response> {
        const loaded = this.page.waitForResponse(
            (r) => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/v1/tenants/promo-campaigns/')
        );
        await this.page.locator('li[title="Просування"]').click();
        const response = await loaded;
        expect(response.status()).toBe(200);
        await expect(this.page).toHaveURL(/\/promo-campaigns\/?(?:\?.*)?$/);
        for (const heading of PROMO_CAMPAIGN_TABLE_HEADERS) {
            await expect(this.page.getByRole('columnheader', { name: heading, exact: true })).toBeVisible();
        }
        return response;
    }

    async search(query: string): Promise<Response> {
        const responsePromise = this.page.waitForResponse((r) => {
            if (r.request().method() !== 'GET') return false;
            const url = new URL(r.url());
            if (!url.pathname.endsWith('/v1/tenants/promo-campaigns/')) return false;
            const searchParam = url.searchParams.get('search') ?? '';
            const offset = Number(url.searchParams.get('offset') ?? '0');
            return offset === 0 && (query === '' ? searchParam === '' : searchParam.includes(query));
        });
        await this.searchInput.fill(query);
        const res = await responsePromise;
        expect(res.status()).toBe(200);
        return res;
    }

    async openWizard(): Promise<void> {
        await this.createButton.click();
        await expect(this.page.getByPlaceholder('Введіть назву...')).toBeVisible();
    }

    async fillWizardBasicStep(name: string, description?: string): Promise<void> {
        await this.page.getByPlaceholder('Введіть назву...').fill(name);
        if (description !== undefined) {
            const descInput = this.page.locator('textarea').first();
            await descInput.fill(description);
        }
    }

    async fillWizardBadgeStep(badge: string, rewardValue = '10'): Promise<void> {
        await this.page.getByPlaceholder('10', { exact: true }).fill(rewardValue);
        await this.page.getByPlaceholder('+10% кешбек бонусів').fill(badge);
    }

    async fillWizardPeriodStep(period: [string, string]): Promise<void> {
        const dates = this.page.getByPlaceholder('дд.мм.рррр');
        for (const [index, date] of period.entries()) {
            await dates.nth(index).fill(date);
            await dates.nth(index).press('Tab');
        }
    }

    async selectWizardStore(store: string): Promise<void> {
        const search = this.page.getByPlaceholder('Пошук за назвою або адресою...');
        await search.fill(store);
        const option = this.page.getByText(new RegExp(`·\\s*${this.escapeRegExp(store)}$`)).first();
        await expect(option).toBeVisible();
        await option.click();
    }

    async previewCampaign(name: string, badge: string, store: string, period: [string, string]): Promise<void> {
        const next = this.page.getByRole('button', { name: 'Далі', exact: true });
        await this.openWizard();
        await this.fillWizardBasicStep(name);
        await next.click();
        await this.fillWizardBadgeStep(badge, '10');
        await next.click();
        await this.fillWizardPeriodStep(period);
        await next.click();
        await this.selectWizardStore(store);
        await expect(this.page.getByText('1/100', { exact: true })).toBeVisible();
        await expect(this.page.getByText(badge, { exact: true })).toHaveCount(2);
        await expect(this.launchButton).toBeEnabled();
    }

    async createCampaignViaWizard(input: CampaignWizardInput): Promise<Response> {
        const next = this.page.getByRole('button', { name: 'Далі', exact: true });
        await this.openWizard();
        await this.fillWizardBasicStep(input.name, input.description);
        await next.click();
        await this.fillWizardBadgeStep(input.badge, input.rewardValue ?? '10');
        await next.click();
        await this.fillWizardPeriodStep(input.period);
        await next.click();
        await this.selectWizardStore(input.store);
        await expect(this.launchButton).toBeEnabled();

        const createdPromise = this.page.waitForResponse(
            (r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/v1/tenants/promo-campaigns/')
        );
        await this.launchButton.click();
        return createdPromise;
    }

    async openRowMenu(campaignName: string): Promise<string[]> {
        const row = this.rowByName(campaignName);
        await expect(row).toBeVisible();
        await row.getByRole('button', { name: 'Дії', exact: true }).click();
        const items = this.page.locator('[role="menuitem"], .ant-dropdown-menu-item');
        await expect(items.first()).toBeVisible();
        const texts = await items.allInnerTexts();
        return texts.map((t) => t.trim()).filter(Boolean);
    }

    async clickRowMenuAction(campaignName: string, actionLabel: RegExp | string): Promise<void> {
        const row = this.rowByName(campaignName);
        await expect(row).toBeVisible();
        await row.getByRole('button', { name: 'Дії', exact: true }).click();
        const item = this.page.locator('[role="menuitem"], .ant-dropdown-menu-item').filter({ hasText: actionLabel });
        await expect(item.first()).toBeVisible();
        await item.first().click();
    }

    async toggleCampaignViaMenu(
        campaignName: string,
        action: 'deactivate' | 'activate',
        campaignId: string
    ): Promise<Response> {
        const label = action === 'deactivate' ? /Вимкнути|Деактивувати/i : /Увімкнути|Активувати/i;
        const responsePromise = this.page.waitForResponse(
            (r) => r.request().method() === 'POST' && r.url().includes(`/promo-campaigns/${campaignId}/${action}/`)
        );
        await this.clickRowMenuAction(campaignName, label);
        return responsePromise;
    }

    async deleteCampaignViaMenu(campaignName: string, campaignId: string): Promise<Response> {
        const deletePromise = this.page.waitForResponse(
            (r) =>
                r.request().method() === 'DELETE' &&
                new URL(r.url()).pathname.endsWith(`/v1/tenants/promo-campaigns/${campaignId}/`)
        );
        await this.clickRowMenuAction(campaignName, /Видалити/i);
        await expect(this.page.getByText('Видалити кампанію?', { exact: true })).toBeVisible();
        await this.page.getByRole('button', { name: 'Видалити', exact: true }).click();
        return deletePromise;
    }

    async editScheduledCampaign(
        campaignName: string,
        campaignId: string,
        updates: { name: string; description: string }
    ): Promise<Response> {
        await this.clickRowMenuAction(campaignName, /Редагувати/i);
        await expect(this.page).toHaveURL(new RegExp(`/promo-campaigns/${campaignId}$`));
        await this.page.getByPlaceholder('Введіть назву...').fill(updates.name);
        await this.page.getByPlaceholder('Для себе: умови, мета кампанії').fill(updates.description);
        const patchPromise = this.page.waitForResponse(
            (r) =>
                r.request().method() === 'PATCH' &&
                new URL(r.url()).pathname.endsWith(`/v1/tenants/promo-campaigns/${campaignId}/`)
        );
        await this.page.getByRole('button', { name: 'Зберегти', exact: true }).click();
        return patchPromise;
    }

    async cancelScheduledEdit(campaignName: string, campaignId: string): Promise<void> {
        await this.clickRowMenuAction(campaignName, /Редагувати/i);
        await expect(this.page).toHaveURL(new RegExp(`/promo-campaigns/${campaignId}$`));
        await this.page.getByPlaceholder('Введіть назву...').fill(`${campaignName} UNSAVED`);
        await this.page.getByRole('button', { name: 'Скасувати', exact: true }).click();
        await expect(this.page).toHaveURL(/\/promo-campaigns\/?(?:\?.*)?$/);
    }

    async openRowReport(campaignName: string): Promise<Response> {
        const row = this.rowByName(campaignName);
        await expect(row).toBeVisible();
        const reportPromise = this.page.waitForResponse(
            (r) =>
                r.request().method() === 'GET' &&
                /\/v1\/tenants\/promo-campaigns\/[^/]+\/report\/?$/.test(new URL(r.url()).pathname)
        );
        await row.getByRole('button', { name: 'Звіт', exact: true }).click();
        const res = await reportPromise;
        expect(res.status()).toBe(200);
        return res;
    }

    async clickPaginationPage(pageNumber: number): Promise<Response> {
        const expectedOffset = (pageNumber - 1) * 10;
        const pagePromise = this.page.waitForResponse((r) => {
            if (r.request().method() !== 'GET') return false;
            const url = new URL(r.url());
            if (!url.pathname.endsWith('/v1/tenants/promo-campaigns/')) return false;
            return Number(url.searchParams.get('offset') ?? '0') === expectedOffset;
        });
        await this.page.getByRole('button', { name: String(pageNumber), exact: true }).click();
        const res = await pagePromise;
        expect(res.status()).toBe(200);
        return res;
    }

    async assertRowMatchesApi(campaign: {
        name: string;
        badge_text: string;
        date_from: string;
        date_to: string;
        locations_count: number;
        shifts_count?: number;
    }): Promise<void> {
        const row = this.rowByName(campaign.name);
        await expect(row).toBeVisible();
        await expect(row).toContainText(campaign.badge_text);
        await expect(row).toContainText(isoToDisplayDate(campaign.date_from));
        await expect(row).toContainText(isoToDisplayDate(campaign.date_to));
        await expect(row).toContainText(String(campaign.locations_count));
        if (campaign.shifts_count !== undefined) {
            await expect(row).toContainText(String(campaign.shifts_count));
        }
    }

    async filterByStatus(statusLabel: string, expectedApiStatus?: string): Promise<Response> {
        await this.filtersButton.click();
        const option = this.page
            .locator('label')
            .filter({ hasText: new RegExp(`^${statusLabel}$`) })
            .first();
        await expect(option).toBeVisible();
        await option.click();
        const responsePromise = this.page.waitForResponse((r) => {
            if (r.request().method() !== 'GET') return false;
            const url = new URL(r.url());
            if (!url.pathname.endsWith('/v1/tenants/promo-campaigns/')) return false;
            const statusParam = url.searchParams.get('status') ?? '';
            return expectedApiStatus ? statusParam === expectedApiStatus : statusParam === '';
        });
        await this.page.getByRole('button', { name: 'Застосувати', exact: true }).click();
        const res = await responsePromise;
        expect(res.status()).toBe(200);
        return res;
    }

    async assertActiveEditFieldLocks(crmBaseUrl: string, campaignId: string): Promise<void> {
        await this.page.goto(`${crmBaseUrl}/promo-campaigns/${campaignId}`, { waitUntil: 'domcontentloaded' });
        await expect(this.page.getByPlaceholder('Введіть назву...')).toBeEnabled({ timeout: 15_000 });
        await expect(this.page.getByPlaceholder('Для себе: умови, мета кампанії')).toBeEnabled();
        await this.page
            .getByRole('button', { name: /Період/ })
            .first()
            .click();
        const dates = this.page.getByPlaceholder('дд.мм.рррр');
        await expect(dates.nth(0)).toBeDisabled();
        await expect(dates.nth(1)).toBeEnabled();
    }

    async assertAgentDirectDetailReadOnly(crmBaseUrl: string, campaignId: string): Promise<void> {
        await this.page.goto(`${crmBaseUrl}/promo-campaigns/${campaignId}`, { waitUntil: 'domcontentloaded' });
        await expect(this.page.getByPlaceholder('Введіть назву...')).toBeDisabled({ timeout: 15_000 });
        await expect(this.page.getByPlaceholder('Для себе: умови, мета кампанії')).toBeDisabled();
        await expect(this.page.getByRole('button', { name: 'Зберегти', exact: true })).toBeHidden();
    }

    async assertEmptyNameBlocksAdvance(): Promise<void> {
        await this.nextButton.click();
        await expect(this.page.getByText('Обовʼязкове поле', { exact: true })).toBeVisible();
        await expect(this.page.getByPlaceholder('Введіть назву...')).toBeVisible();
    }

    async assertNextPageDisjointIfPresent(page1Body: { count: number; results: Array<{ id: string }> }): Promise<void> {
        if (page1Body.count <= page1Body.results.length) return;
        const page2Res = await this.clickPaginationPage(2);
        const page2Body = (await page2Res.json()) as { results: Array<{ id: string }> };
        const page1Ids = new Set(page1Body.results.map((r) => r.id));
        for (const row of page2Body.results) {
            expect(page1Ids.has(row.id), `Page 2 campaign ${row.id} must not repeat page 1`).toBe(false);
        }
    }

    async assertLaunchBlockedWithZeroLocations(): Promise<void> {
        await this.launchButton.click();
        await expect(this.page.getByText(/оберіть.*локац|мінімум 1|виберіть.*локац|хоча б одну/i).first()).toBeVisible({
            timeout: 5_000,
        });
        await expect(this.page.getByText('0/100', { exact: true })).toBeVisible();
    }

    async assertReversedDatesBlocked(): Promise<void> {
        await this.nextButton.click();
        await expect(this.page.getByPlaceholder('дд.мм.рррр').first()).toBeVisible();
        await expect(this.page.getByPlaceholder('Пошук за назвою або адресою...')).toBeHidden();
    }

    async assertConflictErrorVisible(): Promise<void> {
        await expect(this.page.getByText(/конфлікт|вже.*кампан|зайняті|іншій кампанії/i).first()).toBeVisible({
            timeout: 10_000,
        });
    }

    async assertNoHorizontalOverflow(): Promise<void> {
        const hasOverflow = await this.page.evaluate(() => {
            const doc = (
                globalThis as unknown as {
                    document: { documentElement: { scrollWidth: number; clientWidth: number } };
                }
            ).document;
            return doc.documentElement.scrollWidth > doc.documentElement.clientWidth + 1;
        });
        expect(hasOverflow, 'Page must not have horizontal overflow').toBe(false);
    }
}
