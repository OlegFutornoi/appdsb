import { expect, test } from '@playwright/test';
import { requireDsbBillingWebEnv } from '@config/env.js';
import { PENDING_UI_RENDER_VARIANTS } from '@shared/helpers/dashboardPendingCases.js';
import { DashboardPage } from '@tests/web/dsb/crm/pages/DashboardPage.js';

test.describe(
    'DSB Dashboard Pending & Refused Web UI (Negative & Boundary) — https://redmine.eco-n-tech.co.uk/issues/23591',
    {
        tag: [
            '@dsb_crm', // product / layer
            '@prod_safe', // env safety (read-only)
            '@regression', // suite level
            '@negative', // test type
            '@boundary', // empty state & responsive boundary
            '@security', // unauthenticated access guard
            '@orders', // feature
        ],
    },
    () => {
        test('[DSBCRM-DASH-010] Unauthenticated visitor is redirected to /login and never receives 200 from /v1/tenants/dashboard/pending/', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, env.crmWebUrl);
            await dashboard.gotoDashboardExpectUnauthenticatedRedirect();
            expect(page.url()).toContain('/login');
            await expect(dashboard.pendingTableHeading).toBeHidden({ timeout: 5_000 });
        });

        test('[DSBCRM-DASH-011] Empty pending/refused state renders cleanly without page overflow across 1024px and 768px viewports', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, env.crmWebUrl);
            dashboard.startRuntimeGuard();
            try {
                await page.route('**/api/v1/tenants/dashboard/pending/', async (route) => {
                    if (route.request().method() === 'OPTIONS') {
                        await route.continue();
                        return;
                    }
                    await route.fulfill({
                        status: 200,
                        contentType: 'application/json',
                        body: JSON.stringify({ count: 0, next: null, previous: null, results: [] }),
                    });
                });

                const emptyPendingPromise = page.waitForResponse(
                    (res) =>
                        res.url().endsWith('/api/v1/tenants/dashboard/pending/') &&
                        res.request().method() === 'POST' &&
                        res.status() === 200,
                    { timeout: 20_000 }
                );
                await dashboard.loginAs(env.adminEmail, env.adminPassword);
                await dashboard.gotoDashboard();
                await emptyPendingPromise;
                await dashboard.assertPendingTableStructure();

                await expect
                    .poll(async () => (await dashboard.getPendingTableRows()).length, { timeout: 10_000 })
                    .toBe(0);

                for (const viewport of [
                    { width: 1024, height: 768 },
                    { width: 768, height: 1024 },
                ]) {
                    await page.setViewportSize(viewport);
                    const overflow = await page.evaluate(() => {
                        const win = globalThis as unknown as {
                            innerWidth: number;
                            document: { documentElement: { scrollWidth: number } };
                        };
                        return win.document.documentElement.scrollWidth - win.innerWidth;
                    });
                    expect(
                        overflow,
                        `Unexpected page horizontal overflow (${overflow}px) at ${viewport.width}px`
                    ).toBeLessThanOrEqual(2);
                }

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-DASH-015] Populated 7-column table with long full_name and reason keeps page horizontal overflow <= 2px at 1024px and 768px', async ({
            page,
        }) => {
            const env = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, env.crmWebUrl);
            dashboard.startRuntimeGuard();
            try {
                await page.route('**/api/v1/tenants/dashboard/pending/', async (route) => {
                    if (route.request().method() === 'OPTIONS') {
                        await route.continue();
                        return;
                    }
                    await route.fulfill({
                        status: 200,
                        contentType: 'application/json',
                        body: JSON.stringify({
                            count: PENDING_UI_RENDER_VARIANTS.length,
                            next: null,
                            previous: null,
                            results: PENDING_UI_RENDER_VARIANTS.map((v) => v.item),
                        }),
                    });
                });

                const populatedPendingPromise = page.waitForResponse(
                    (res) =>
                        res.url().endsWith('/api/v1/tenants/dashboard/pending/') &&
                        res.request().method() === 'POST' &&
                        res.status() === 200,
                    { timeout: 20_000 }
                );
                await dashboard.loginAs(env.adminEmail, env.adminPassword);
                await dashboard.gotoDashboard();
                await populatedPendingPromise;
                await dashboard.assertPendingTableStructure();
                await expect
                    .poll(async () => (await dashboard.getPendingTableRows()).length, { timeout: 15_000 })
                    .toBe(PENDING_UI_RENDER_VARIANTS.length);

                for (const viewport of [
                    { width: 1024, height: 768 },
                    { width: 768, height: 1024 },
                ]) {
                    await page.setViewportSize(viewport);
                    const overflow = await page.evaluate(() => {
                        const win = globalThis as unknown as {
                            innerWidth: number;
                            document: { documentElement: { scrollWidth: number } };
                        };
                        return win.document.documentElement.scrollWidth - win.innerWidth;
                    });
                    expect(
                        overflow,
                        `Populated 7-col table caused page horizontal overflow (${overflow}px) at ${viewport.width}px`
                    ).toBeLessThanOrEqual(2);
                }

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });
    }
);
