import { expect, test } from '@playwright/test';
import { requireDsbBillingWebEnv, requireDsbShiftApiEnv } from '@config/env.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { dashboardPendingPageSchema, type DashboardPendingPage } from '@shared/api/dsb/schemas/dashboard.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    formatKyivDateTime,
    PENDING_UI_RENDER_VARIANTS,
    type PendingUiVariantCase,
} from '@shared/helpers/dashboardPendingCases.js';
import { createDsbShiftForRating } from '@shared/helpers/dsbShiftRatingFlow.js';
import { DashboardPage, type PendingTableRow } from '@tests/web/dsb/crm/pages/DashboardPage.js';

function assertPendingRowMatchesVariant(row: PendingTableRow, variant: PendingUiVariantCase): void {
    for (const fragment of variant.expectedStatusFragments) {
        expect(
            row.status,
            `Expected "${fragment}" in «Статус» cell for ${variant.label} (got "${row.status}")`
        ).toContain(fragment);
    }
    expect(row.user, `Unexpected «Користувач» cell for ${variant.label}`).toBe(variant.expectedUserText);
    expect(row.reason, `Unexpected «Причина відміни» cell for ${variant.label}`).toBe(variant.expectedReasonText);
}

test.describe(
    'DSB dashboard live table — https://redmine.eco-n-tech.co.uk/issues/23591',
    {
        tag: [
            '@dsb_crm', // product
            '@prod', // environment
            '@prod_safe', // safety
            '@smoke', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[DSBCRM-DASH-007] Both Tenant Admin and Agent see renamed table «Відгуки чекають підтвердження або Відхилені» with 7 columns including «Статус», «Користувач», «Причина відміни» and zero runtime errors', async ({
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
    }
);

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
        test('[DSBCRM-DASH-009] Pending/Refused table renders «Статус» (Чекає / Відхилено Kyiv time), «Користувач», «Причина відміни» (text or dash), and escapes XSS in both full_name and reason', async ({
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

                const xssTriggered = await page.evaluate(() => {
                    const win = globalThis as unknown as {
                        __xssPending23591?: unknown;
                        __xssPending23591Reason?: unknown;
                    };
                    return Boolean(win.__xssPending23591 || win.__xssPending23591Reason);
                });
                expect(xssTriggered, 'XSS payload in rejected_by.full_name or reason must NOT execute').toBe(false);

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

        test('[DSBCRM-DASH-008] Live BE->FE parity: applied shift shows funnel badge «відхилені або непідтверджені», «Чекає N дн.», and dashes; after Agent refuse, row displays «Відхилено DD.MM.YYYY HH:mm», actor ПІБ in «Користувач», and reason (or dash)', async ({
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
                const appliedPendingPayload = assertSchema(
                    dashboardPendingPageSchema,
                    await (await appliedPendingPromise).json(),
                    'POST /api/v1/tenants/dashboard/pending/ (applied)'
                );

                const apiAppliedRow = appliedPendingPayload.results.find(
                    (r) => r.contractor_shift_id === ctx.contractorShiftId
                );
                expect(apiAppliedRow, 'Live /pending/ API must return the applied shift').toBeDefined();
                expect(apiAppliedRow!.rejected_by).toBeNull();

                // Verify funnel badge text & table row with dash
                await dashboard.assertFunnelRejectedOrUnconfirmedBadgeVisible();
                await dashboard.assertPendingTableStructure();
                const uiAppliedRow = await dashboard.waitForPendingRowByContractor(apiAppliedRow!.full_name, (r) =>
                    r.status.includes('Чекає')
                );
                expect(uiAppliedRow.status).toMatch(/Чекає/i);
                expect(uiAppliedRow.user).toMatch(/^[-—–]$/);
                expect(uiAppliedRow.reason).toMatch(/^[-—–]$/);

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
                const refusedPendingPayload = assertSchema(
                    dashboardPendingPageSchema,
                    await (await refusedPendingPromise).json(),
                    'POST /api/v1/tenants/dashboard/pending/ (refused)'
                );

                const apiRefusedRow = refusedPendingPayload.results.find(
                    (r) => r.contractor_shift_id === ctx.contractorShiftId
                );
                expect(apiRefusedRow, 'Live /pending/ API must retain the refused shift').toBeDefined();
                expect(apiRefusedRow!.rejected_by).not.toBeNull();
                expect(apiRefusedRow!.rejected_by!.position).toBe('агент');

                const expectedKyivTime = formatKyivDateTime(apiRefusedRow!.rejected_by!.rejected_at);
                const uiRefusedRow = await dashboard.waitForPendingRowByContractor(apiRefusedRow!.full_name, (r) =>
                    r.status.includes(expectedKyivTime)
                );
                expect(uiRefusedRow.status).toContain('Відхилено');
                expect(uiRefusedRow.status).toContain(expectedKyivTime);
                expect(uiRefusedRow.user).toContain(apiRefusedRow!.rejected_by!.full_name);

                // Funnel badge still visible for unconfirmed refused shift
                await dashboard.assertFunnelRejectedOrUnconfirmedBadgeVisible();
                dashboard.assertZeroRuntimeErrors();

                // Strict BE->FE reason parity (#23591 v2)
                expect(
                    Object.prototype.hasOwnProperty.call(apiRefusedRow!.rejected_by!, 'reason'),
                    'BE /pending/ must return rejected_by.reason (#23591)'
                ).toBe(true);
                const expectedReason = apiRefusedRow!.rejected_by!.reason?.trim() || '—';
                expect(uiRefusedRow.reason).toBe(expectedReason);
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });
    }
);
