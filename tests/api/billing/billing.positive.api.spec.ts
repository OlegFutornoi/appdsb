import { expect, test } from '@playwright/test';
import { requireDsbBillingApiEnv } from '@config/env.js';
import { BillingApi } from '@shared/api/admin/billingApi.js';
import {
    assertDashboardMath,
    assertInvoicePdfContent,
    assertReportPdfContent,
    assertSnapshotContractAndMath,
} from '@shared/helpers/billingAssertions.js';
import { extractPdfText } from '@shared/helpers/pdfReader.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

test.describe(
    'DSB Billing & Invoices API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23169',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@smoke', // suite level (fast smoke)
            '@regression', // suite level (full regression)
            '@positive', // test type
            '@prod_safe', // env safety (read-only)
            '@profile', // feature
        ],
    },
    () => {
        test('[DSB-BILLING-001] Tenant Admin billing dashboard matches Redmine #23169 contract, flat-tier math, and requisites', async () => {
            const env = requireDsbBillingApiEnv();
            const billingApi = new BillingApi({
                baseUrl: env.apiUrl,
                adminEmail: env.adminEmail,
                adminPassword: env.adminPassword,
            });

            const dashboard = await test.step('Fetch GET /v1/tenants/billing/ as Tenant Admin', () =>
                billingApi.getDashboard());

            await test.step('Verify flat pricing tier math, next_tier_at, and requisites presence', async () => {
                assertNoServerInfoLeak(dashboard);
                expect(dashboard.pricing_tiers.length).toBeGreaterThan(0);
                assertDashboardMath(dashboard);
            });
        });

        test('[DSB-BILLING-002] Billing snapshots list and detail preserve tiers, NBU conversion, VAT 20%, HTTPS URLs, and contractor breakdown', async () => {
            const env = requireDsbBillingApiEnv();
            const billingApi = new BillingApi({
                baseUrl: env.apiUrl,
                adminEmail: env.adminEmail,
                adminPassword: env.adminPassword,
            });

            const snapshot =
                await test.step('Fetch latest billable snapshot from GET /v1/tenants/billing/snapshots/', () =>
                    billingApi.getLatestBillableSnapshot());

            const detail = await test.step('Fetch snapshot detail GET /v1/tenants/billing/snapshots/<id>/', () =>
                billingApi.getSnapshotDetail(snapshot.id));

            await test.step('Verify snapshot math, VAT 20%, HTTPS PDF URLs, and contractor counts', async () => {
                assertNoServerInfoLeak(detail);
                expect(detail.id).toBe(snapshot.id);
                assertSnapshotContractAndMath(snapshot, detail);
            });
        });

        test('[DSB-BILLING-003] Snapshot Invoice PDF generates valid rakhunok-YYYY-MM.pdf with customer requisites, clean formatting, and VAT 20%', async () => {
            const env = requireDsbBillingApiEnv();
            const billingApi = new BillingApi({
                baseUrl: env.apiUrl,
                adminEmail: env.adminEmail,
                adminPassword: env.adminPassword,
            });

            const snapshot = await billingApi.getLatestBillableSnapshot();
            const ym = snapshot.period.slice(0, 7);

            const pdf = await test.step(`Download GET /v1/tenants/billing/snapshots/${snapshot.id}/invoice/`, () =>
                billingApi.downloadSnapshotPdf(snapshot.id, 'invoice'));

            await test.step('Validate PDF headers and extracted invoice text', async () => {
                expect(pdf.status).toBe(200);
                expect(pdf.contentType).toContain('application/pdf');
                expect(pdf.contentDisposition).toContain(`rakhunok-${ym}.pdf`);

                const parsed = extractPdfText(pdf.buffer);
                expect(parsed.pageCount).toBeGreaterThanOrEqual(1);
                assertInvoicePdfContent(parsed.text, snapshot);
            });
        });

        test('[DSB-BILLING-004] Snapshot Report PDF generates valid zvit-YYYY-MM.pdf with NBU rate, tier list, and active contractors table', async () => {
            const env = requireDsbBillingApiEnv();
            const billingApi = new BillingApi({
                baseUrl: env.apiUrl,
                adminEmail: env.adminEmail,
                adminPassword: env.adminPassword,
            });

            const snapshot = await billingApi.getLatestBillableSnapshot();
            const detail = await billingApi.getSnapshotDetail(snapshot.id);
            const ym = snapshot.period.slice(0, 7);

            const pdf = await test.step(`Download GET /v1/tenants/billing/snapshots/${snapshot.id}/report/`, () =>
                billingApi.downloadSnapshotPdf(snapshot.id, 'report'));

            await test.step('Validate PDF headers and extracted report text', async () => {
                expect(pdf.status).toBe(200);
                expect(pdf.contentType).toContain('application/pdf');
                expect(pdf.contentDisposition).toContain(`zvit-${ym}.pdf`);

                const parsed = extractPdfText(pdf.buffer);
                expect(parsed.pageCount).toBeGreaterThanOrEqual(1);
                assertReportPdfContent(parsed.text, detail);
            });
        });
    }
);
