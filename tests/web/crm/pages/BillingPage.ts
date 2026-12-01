import fs from 'node:fs';
import { expect, type Locator, type Page } from '@playwright/test';
import type { BillingDashboard, BillingSnapshotSummary } from '@shared/api/dsb/schemas/billing.schema.js';
import { formatPeriodMonthUk } from '@shared/helpers/billingAssertions.js';
import { formatUahRegex } from '@shared/helpers/pdfReader.js';

export class BillingPage {
    readonly page: Page;
    readonly baseUrl: string;
    readonly pageTitle: Locator;
    readonly currentPeriodSection: Locator;
    readonly paymentProfileHeading: Locator;
    readonly invoicesHeading: Locator;
    readonly searchInput: Locator;
    readonly startDateInput: Locator;
    readonly endDateInput: Locator;

    constructor(page: Page, baseUrl: string) {
        this.page = page;
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.pageTitle = page.getByRole('heading', { name: 'Оплати та рахунки' });
        this.currentPeriodSection = page.getByText('Поточний період');
        this.paymentProfileHeading = page.getByText('Платіжний профіль');
        this.invoicesHeading = page.getByText('Рахунки', { exact: true });
        this.searchInput = page.getByPlaceholder('Пошук...');
        this.startDateInput = page.getByPlaceholder('Початок');
        this.endDateInput = page.getByPlaceholder('Кінець');
    }

    async loginAs(email: string, password: string): Promise<void> {
        await this.page.goto(`${this.baseUrl}/login`, { waitUntil: 'domcontentloaded' });
        const emailInput = this.page.locator('#email');
        await emailInput.waitFor({ state: 'visible', timeout: 15_000 });
        await emailInput.fill(email);
        await this.page.locator('#password').fill(password);
        await this.page.locator('button[type="submit"]').click();
        await this.page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15_000 });
    }

    async gotoBilling(): Promise<void> {
        await this.page.goto(`${this.baseUrl}/billing`, { waitUntil: 'domcontentloaded' });
        await expect(this.pageTitle).toBeVisible({ timeout: 15_000 });
        await expect(this.invoicesHeading).toBeVisible({ timeout: 15_000 });
    }

    async gotoBillingExpectDenied(): Promise<void> {
        const billingStatuses: number[] = [];
        const onResponse = (res: {
            url: () => string;
            status: () => number;
            request: () => { method: () => string };
        }) => {
            if (res.url().includes('/tenants/billing') && res.request().method() !== 'OPTIONS') {
                billingStatuses.push(res.status());
            }
        };
        this.page.on('response', onResponse);
        try {
            // Wait for SPA hydration & either redirect away from /billing or the /tenants/billing API rejection
            const settledPromise = Promise.race([
                this.page.waitForURL((url) => !url.pathname.includes('/billing'), { timeout: 10_000 }),
                this.page.waitForResponse(
                    (res) => res.url().includes('/tenants/billing') && res.request().method() !== 'OPTIONS',
                    { timeout: 10_000 }
                ),
            ]).catch(() => undefined);
            await this.page.goto(`${this.baseUrl}/billing`, { waitUntil: 'load' });
            await settledPromise;
            await expect(this.pageTitle).toBeHidden({ timeout: 5_000 });
            for (const status of billingStatuses) {
                expect([401, 403], `Non-admin browser session received HTTP ${status} from billing API`).toContain(
                    status
                );
            }
        } finally {
            this.page.off('response', onResponse);
        }
    }

    async assertCurrentPeriod(dashboard: BillingDashboard): Promise<void> {
        await expect(this.currentPeriodSection).toBeVisible();
        const { nominative } = formatPeriodMonthUk(dashboard.current_month.period);
        await expect(this.page.getByText(nominative).first()).toBeVisible();
        await expect(
            this.page.getByText(String(dashboard.current_month.active_contractors_count), { exact: true }).first()
        ).toBeVisible();

        for (const tier of dashboard.pricing_tiers) {
            if (tier.is_individual) {
                await expect(this.page.getByText('Інд', { exact: true })).toBeVisible();
            } else if (tier.unit_price !== null) {
                const priceNum = Number(tier.unit_price);
                await expect(this.page.getByText(`$${priceNum}`, { exact: true }).first()).toBeVisible();
            }
        }
    }

    async assertPaymentProfile(dashboard: BillingDashboard): Promise<void> {
        await expect(this.paymentProfileHeading).toBeVisible();
        // Per Redmine #123480: edit modal is not wired to BE, so profile edit button must not trigger fake edits
        const editBtn = this.page.getByRole('button', { name: 'Редагувати' });
        await expect(editBtn).toHaveCount(0);

        if (dashboard.requisites === null) {
            await expect(
                this.page.locator('body'),
                'Payment Profile must come from backend requisites, not hardcoded ТОВ «ФОРА» when API requisites=null'
            ).not.toContainText('UA303071230000026007010063208');
        } else {
            const expectedName = dashboard.requisites.company_name || dashboard.requisites.name;
            expect(expectedName, 'Configured requisites must include company_name or name').toBeTruthy();
            await expect(this.page.getByText(expectedName!).first()).toBeVisible();
            if (dashboard.requisites.iban) {
                await expect(this.page.getByText(dashboard.requisites.iban).first()).toBeVisible();
            }
        }
    }

    async assertSnapshotCard(snapshot: BillingSnapshotSummary): Promise<void> {
        const { nominative, reportButtonMonth } = formatPeriodMonthUk(snapshot.period);
        await expect(this.page.getByText(nominative).first()).toBeVisible({ timeout: 15_000 });
        await expect(this.page.getByText(`${snapshot.active_contractors_count} корист.`).first()).toBeVisible();

        // Per Redmine #123480: "Прострочено" is out of scope; only "Оплачено" / "Не сплачено" allowed
        await expect(this.page.getByText('Прострочено')).toHaveCount(0);
        const expectedStatusLabel = snapshot.payment_status === 'paid' ? 'Оплачено' : 'Не сплачено';
        await expect(
            this.page.getByText(expectedStatusLabel, { exact: true }).first(),
            `Snapshot card must display payment status badge "${expectedStatusLabel}"`
        ).toBeVisible();

        if (snapshot.total_uah !== null) {
            await expect(
                this.page.getByText(formatUahRegex(snapshot.total_uah)).first(),
                `Snapshot card must show gross UAH total with VAT (${snapshot.total_uah}), not net amount`
            ).toBeVisible();
        }

        await expect(this.page.getByRole('button', { name: /Рахунок/ }).first()).toBeVisible();
        await expect(
            this.page.getByRole('button', { name: new RegExp(`Звіт за ${reportButtonMonth}`) }).first()
        ).toBeVisible();
    }

    async searchSnapshots(query: string): Promise<void> {
        await expect(this.searchInput).toBeVisible();
        await this.searchInput.fill(query);
    }

    async assertSnapshotMonthVisible(periodIso: string): Promise<void> {
        const { nominative } = formatPeriodMonthUk(periodIso);
        await expect(this.page.getByText(nominative).first()).toBeVisible();
    }

    async assertSnapshotMonthHidden(periodIso: string): Promise<void> {
        const { nominative } = formatPeriodMonthUk(periodIso);
        await expect(this.page.getByText(nominative)).toHaveCount(0, { timeout: 5_000 });
    }

    async downloadPdfFromButton(buttonRegex: RegExp, expectedFilenamePrefix: string): Promise<number> {
        const button = this.page.getByRole('button', { name: buttonRegex }).first();
        await expect(button).toBeVisible({ timeout: 15_000 });

        const responsePromise = this.page.waitForResponse(
            (res) =>
                res.request().method() === 'GET' && (res.url().includes('/invoice') || res.url().includes('/report')),
            { timeout: 15_000 }
        );
        const downloadPromise = this.page.waitForEvent('download', { timeout: 15_000 });

        await button.click();
        const [response, download] = await Promise.all([responsePromise, downloadPromise]);

        expect(response.status(), `Expected 200 OK from ${response.url()}`).toBe(200);
        expect(download, `Expected browser file download from ${buttonRegex.source}`).not.toBeNull();
        let bytes = 0;
        if (download) {
            expect(download.suggestedFilename()).toMatch(new RegExp(`^${expectedFilenamePrefix}.*\\.pdf$`));
            const filePath = await download.path();
            expect(filePath).toBeTruthy();
            if (filePath) {
                const buf = fs.readFileSync(filePath);
                expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
                expect(buf.length).toBeGreaterThan(1024);
                bytes = buf.length;
            }
        }
        return bytes;
    }
}
