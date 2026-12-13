import { expect, test } from '@playwright/test';
import { requireDsbBillingWebEnv, requireDsbShiftApiEnv } from '@config/env.js';
import { DjangoAdminApi } from '@shared/api/common/djangoAdminApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { dashboardOverviewSchema, type DashboardOverview } from '@shared/api/dsb/schemas/dashboard.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { buildTodayExplicitSchedule } from '@shared/helpers/dashboardWorkedCases.js';
import { createDsbShiftForRating } from '@shared/helpers/dsbShiftRatingFlow.js';
import { DashboardPage } from '@tests/web/dsb/crm/pages/DashboardPage.js';

function waitForDashboardOverviewResponse(page: DashboardPage['page']): Promise<DashboardOverview> {
    return page
        .waitForResponse(
            (res) =>
                res.url().endsWith('/api/v1/tenants/dashboard/') &&
                res.request().method() === 'POST' &&
                res.status() === 200,
            { timeout: 20_000 }
        )
        .then(async (res) =>
            assertSchema(dashboardOverviewSchema, await res.json(), 'POST /api/v1/tenants/dashboard/')
        );
}

test.describe(
    'DSB Dashboard Funnel with_worked Web UI (Positive Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23570',
    {
        tag: [
            '@dsb_crm', // product / layer
            '@prod_safe', // env safety (read-only)
            '@smoke', // suite level
            '@positive', // test type
            '@orders', // feature
        ],
    },
    () => {
        test('[DSBCRM-DASH-012] Both Tenant Admin and Agent see «Відпрацьовано змін» and «Підтверджено керуючим» matching live API funnel.with_worked and funnel.with_rated with zero runtime errors', async ({
            page,
            browser,
        }) => {
            test.setTimeout(60_000);
            const webEnv = requireDsbBillingWebEnv();
            const shiftEnv = requireDsbShiftApiEnv();
            const adminDashboard = new DashboardPage(page, webEnv.crmWebUrl);
            adminDashboard.startRuntimeGuard();
            let adminCounts: { worked: number; rated: number };
            try {
                // 1. Tenant Admin
                const adminOverviewPromise = waitForDashboardOverviewResponse(page);
                await adminDashboard.loginAs(webEnv.adminEmail, webEnv.adminPassword);
                await adminDashboard.gotoDashboard();
                const adminOverview = await adminOverviewPromise;
                adminCounts = await adminDashboard.assertFunnelWorkedParity(adminOverview);
                expect(adminCounts.worked).toBeGreaterThanOrEqual(adminCounts.rated);
                adminDashboard.assertZeroRuntimeErrors();
            } finally {
                adminDashboard.stopRuntimeGuard();
            }

            // 2. Agent in a fresh, isolated browser context
            const agentContext = await browser.newContext();
            const agentPage = await agentContext.newPage();
            const agentDashboard = new DashboardPage(agentPage, webEnv.crmWebUrl);
            agentDashboard.startRuntimeGuard();
            try {
                const agentOverviewPromise = waitForDashboardOverviewResponse(agentPage);
                await agentDashboard.loginAs(shiftEnv.agentEmail, shiftEnv.agentPassword);
                await agentDashboard.gotoDashboard();
                const agentOverview = await agentOverviewPromise;
                const agentCounts = await agentDashboard.assertFunnelWorkedParity(agentOverview);
                expect(agentCounts.worked).toBe(adminCounts.worked);
                expect(agentCounts.rated).toBe(adminCounts.rated);
                agentDashboard.assertZeroRuntimeErrors();
            } finally {
                agentDashboard.stopRuntimeGuard();
                await agentContext.close();
            }
        });
    }
);

test.describe(
    'DSB Dashboard Funnel with_worked Web UI (Positive Live Hybrid E2E) — https://redmine.eco-n-tech.co.uk/issues/23570',
    {
        tag: [
            '@dsb_crm', // product / layer
            '@mutating', // seeds a same-day direct-agreed shift on dev (cleaned up in afterEach)
            '@regression', // suite level
            '@positive', // test type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ mode: 'serial' });

        let cleanup: CleanupRegistry;

        test.beforeEach(() => {
            cleanup = new CleanupRegistry();
        });

        test.afterEach(async () => {
            await cleanup.runAll();
        });

        test('[DSBCRM-DASH-013] Hybrid API + UI (#23510): same-day direct-agreed shift (no completed transition) increments both «Відпрацьовано змін» and «Підтверджено керуючим» by +1 on / without >100% anomaly', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const webEnv = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, webEnv.crmWebUrl);
            const djangoAdmin = new DjangoAdminApi({ product: 'dsb' });

            dashboard.startRuntimeGuard();
            try {
                // 1. Capture baseline UI & live API funnel counts on default 7-day window
                const baselineOverviewPromise = waitForDashboardOverviewResponse(page);
                await dashboard.loginAs(webEnv.adminEmail, webEnv.adminPassword);
                await dashboard.gotoDashboard();
                const baselineOverview = await baselineOverviewPromise;
                const baselineUi = await dashboard.assertFunnelWorkedParity(baselineOverview);

                // 2. Seed same-day assigned shift via API with explicit today schedule inside the 7-day window and set directly to agreed via Django Admin (#23510)
                const explicitSchedule = buildTodayExplicitSchedule(baselineOverview.period.date_to);
                const ctx = await createDsbShiftForRating({
                    testId: 'DSBCRM-DASH-013',
                    targetStage: 'assigned',
                    explicitSchedule,
                    cleanup,
                    alwaysCleanup: true,
                });
                expect(
                    ctx.schedule.startDate >= baselineOverview.period.date_from &&
                        ctx.schedule.startDate <= baselineOverview.period.date_to,
                    `Seeded shift date ${ctx.schedule.startDate} must fall within dashboard period [${baselineOverview.period.date_from}, ${baselineOverview.period.date_to}]`
                ).toBe(true);
                await djangoAdmin.updateContractorShiftStatus(ctx.contractorShiftId, 'agreed');

                // 3. Reload / and verify exact +1 UI & API delta on both stages without >100% anomaly
                const updatedOverviewPromise = waitForDashboardOverviewResponse(page);
                await page.reload({ waitUntil: 'domcontentloaded' });
                await dashboard.gotoDashboard();
                const updatedOverview = await updatedOverviewPromise;
                expect(updatedOverview.period).toEqual(baselineOverview.period);
                const updatedUi = await dashboard.assertFunnelWorkedParity(updatedOverview);

                expect(updatedOverview.funnel.with_worked).toBe(baselineOverview.funnel.with_worked + 1);
                expect(updatedOverview.funnel.with_rated).toBe(baselineOverview.funnel.with_rated + 1);
                expect(updatedUi.worked).toBe(baselineUi.worked + 1);
                expect(updatedUi.rated).toBe(baselineUi.rated + 1);

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });
    }
);
