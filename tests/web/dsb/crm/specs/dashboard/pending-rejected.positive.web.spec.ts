import { expect, test } from '@playwright/test';
import { requireDsbBillingWebEnv, requireDsbShiftApiEnv } from '@config/env.js';
import type { DashboardPendingPage } from '@shared/api/dsb/schemas/dashboard.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    formatKyivDateTime,
    PENDING_UI_RENDER_VARIANTS,
    type PendingUiVariantCase,
} from '@shared/helpers/dashboardPendingCases.js';
import { createDsbShiftForRating } from '@shared/helpers/dsbShiftRatingFlow.js';
import { DashboardPage, type PendingTableRow } from '@tests/web/dsb/crm/pages/DashboardPage.js';

function assertPendingRowMatchesVariant(row: PendingTableRow, variant: PendingUiVariantCase): void {
    expect(row.waiting, `Waiting tag missing for ${variant.label}`).toMatch(/Чекає|\d+/);
    if (variant.expectDashOnly) {
        expect(row.rejectedBy, `Applied row must show dash in «Відхилено»`).toMatch(/^[-—–]$/);
        return;
    }
    for (const fragment of variant.expectedRejectedTextFragments) {
        expect(
            row.rejectedBy,
            `Expected "${fragment}" in «Відхилено» cell for ${variant.label} (got "${row.rejectedBy}")`
        ).toContain(fragment);
    }
}

test.describe(
    'DSB Dashboard Pending & Refused Web UI (Positive Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23591',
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
        test('[DSBCRM-DASH-007] Both Tenant Admin and Agent see renamed table «Відгуки чекають підтвердження або Відхилені» with 6 columns including «Відхилено» and zero runtime errors', async ({
            page,
        }) => {
            const webEnv = requireDsbBillingWebEnv();
            const shiftEnv = requireDsbShiftApiEnv();
            const dashboard = new DashboardPage(page, webEnv.crmWebUrl);
            dashboard.startRuntimeGuard();
            try {
                // 1. Tenant Admin
                await dashboard.loginAs(webEnv.adminEmail, webEnv.adminPassword);
                await dashboard.gotoDashboard();
                await dashboard.assertPendingTableStructure();

                // 2. Agent in a fresh session (clear storage/cookies)
                await page.context().clearCookies();
                await page.evaluate(() => {
                    (globalThis as unknown as { localStorage: { clear: () => void } }).localStorage.clear();
                });
                await dashboard.loginAs(shiftEnv.agentEmail, shiftEnv.agentPassword);
                await dashboard.gotoDashboard();
                await dashboard.assertPendingTableStructure();
                await expect(dashboard.pendingTableHeading).toBeVisible();

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-DASH-009] Pending/Refused table renders all rejected_by role positions, Система/автоматично, dash for applied, Kyiv DD.MM.YYYY HH:mm time, and escapes XSS safely', async ({
            page,
        }) => {
            const webEnv = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, webEnv.crmWebUrl);
            const syntheticPayload: DashboardPendingPage = {
                count: PENDING_UI_RENDER_VARIANTS.length,
                next: null,
                previous: null,
                results: PENDING_UI_RENDER_VARIANTS.map((v) => v.item),
            };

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
                        body: JSON.stringify(syntheticPayload),
                    });
                });

                await dashboard.loginAs(webEnv.adminEmail, webEnv.adminPassword);
                await dashboard.gotoDashboard();
                await dashboard.assertPendingTableStructure();

                for (const variant of PENDING_UI_RENDER_VARIANTS) {
                    const row = await dashboard.waitForPendingRowByContractor(variant.item.full_name);
                    assertPendingRowMatchesVariant(row, variant);
                }

                const xssTriggered = await page.evaluate(() =>
                    Boolean((globalThis as unknown as { __xssPending23591?: unknown }).__xssPending23591)
                );
                expect(xssTriggered, 'XSS payload in rejected_by.full_name must NOT execute').toBe(false);

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });
    }
);

test.describe(
    'DSB Dashboard Pending & Refused Web UI (Positive Live E2E) — https://redmine.eco-n-tech.co.uk/issues/23591',
    {
        tag: [
            '@dsb_crm', // product / layer
            '@mutating', // creates & refuses a real DSB shift on dev (cleaned up in afterEach)
            '@regression', // suite level
            '@positive', // test type
            '@orders', // feature
        ],
    },
    () => {
        let cleanup: CleanupRegistry;

        test.beforeEach(() => {
            cleanup = new CleanupRegistry();
        });

        test.afterEach(async () => {
            await cleanup.runAll();
        });

        test('[DSBCRM-DASH-008] Live BE->FE parity: applied shift shows funnel badge «відхилені або непідтверджені» and dash in «Відхилено»; after Agent refuse, row displays ПІБ, «агент», Kyiv DD.MM.YYYY HH:mm, and waiting tag', async ({
            page,
        }) => {
            const webEnv = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, webEnv.crmWebUrl);

            const ctx = await createDsbShiftForRating({
                testId: 'DSBCRM-DASH-008',
                targetStage: 'applied',
                cleanup,
                alwaysCleanup: true,
            });

            dashboard.startRuntimeGuard();
            try {
                // 1. Open Dashboard while shift is in `applied` state
                const appliedPendingPromise = page.waitForResponse(
                    (res) =>
                        res.url().endsWith('/api/v1/tenants/dashboard/pending/') &&
                        res.request().method() === 'POST' &&
                        res.status() === 200,
                    { timeout: 20_000 }
                );
                await dashboard.loginAs(webEnv.adminEmail, webEnv.adminPassword);
                await dashboard.gotoDashboard();
                const appliedPendingPayload = (await (await appliedPendingPromise).json()) as DashboardPendingPage;

                const apiAppliedRow = appliedPendingPayload.results.find(
                    (r) => r.contractor_shift_id === ctx.contractorShiftId
                );
                expect(apiAppliedRow, 'Live /pending/ API must return the applied shift').toBeDefined();
                expect(apiAppliedRow!.rejected_by).toBeNull();

                // Verify funnel badge text & table row with dash
                await dashboard.assertFunnelRejectedOrUnconfirmedBadgeVisible();
                await dashboard.assertPendingTableStructure();
                const uiAppliedRow = await dashboard.waitForPendingRowByContractor(apiAppliedRow!.full_name, (r) =>
                    /^[-—–]$/.test(r.rejectedBy)
                );
                expect(uiAppliedRow.rejectedBy).toMatch(/^[-—–]$/);
                expect(uiAppliedRow.waiting).toMatch(/Чекає|\d+/i);

                // 2. Refuse the shift as Agent via API
                const reasonId = await ctx.shiftsApi.getFirstActiveRefuseReasonId();
                await ctx.shiftsApi.refuseContractorShift(ctx.contractorId, ctx.contractorShiftId, reasonId, {
                    role: 'agent',
                });

                // 3. Reload dashboard and verify live BE->FE parity for refused row
                const refusedPendingPromise = page.waitForResponse(
                    (res) =>
                        res.url().endsWith('/api/v1/tenants/dashboard/pending/') &&
                        res.request().method() === 'POST' &&
                        res.status() === 200,
                    { timeout: 20_000 }
                );
                await page.reload({ waitUntil: 'domcontentloaded' });
                await dashboard.gotoDashboard();
                const refusedPendingPayload = (await (await refusedPendingPromise).json()) as DashboardPendingPage;

                const apiRefusedRow = refusedPendingPayload.results.find(
                    (r) => r.contractor_shift_id === ctx.contractorShiftId
                );
                expect(apiRefusedRow, 'Live /pending/ API must retain the refused shift').toBeDefined();
                expect(apiRefusedRow!.rejected_by).not.toBeNull();
                expect(apiRefusedRow!.rejected_by!.position).toBe('агент');

                const expectedKyivTime = formatKyivDateTime(apiRefusedRow!.rejected_by!.rejected_at);
                const uiRefusedRow = await dashboard.waitForPendingRowByContractor(apiRefusedRow!.full_name, (r) =>
                    r.rejectedBy.includes(expectedKyivTime)
                );
                expect(uiRefusedRow.rejectedBy).toContain(apiRefusedRow!.rejected_by!.full_name);
                expect(uiRefusedRow.rejectedBy).toContain('агент');
                expect(uiRefusedRow.rejectedBy).toContain(expectedKyivTime);
                expect(uiRefusedRow.waiting).toMatch(/Чекає|\d+/i);

                // Funnel badge still visible for unconfirmed refused shift
                await dashboard.assertFunnelRejectedOrUnconfirmedBadgeVisible();

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });
    }
);
