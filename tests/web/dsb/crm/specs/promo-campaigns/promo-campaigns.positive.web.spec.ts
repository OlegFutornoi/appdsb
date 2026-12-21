import { expect, test } from '@playwright/test';
import { requireDsbBillingWebEnv } from '@config/env.js';
import { formatKyivDisplayDate, isoToDisplayDate } from '@shared/helpers/dsbCampaignWebCases.js';
import {
    createCampaignWebContext,
    findFreeFutureWindow,
    findReportableCampaign,
    getRoleCredentials,
    registerCampaignCleanup,
    seedScheduledCampaign,
    type CampaignWebContext,
} from '@shared/helpers/dsbCampaignWebSetup.js';
import { DashboardPage } from '@tests/web/dsb/crm/pages/DashboardPage.js';
import { PromoCampaignsPage } from '@tests/web/dsb/crm/pages/PromoCampaignsPage.js';
import {
    day,
    resolveCampaignTestStoreName,
} from '@tests/web/dsb/crm/specs/promo-campaigns/support/promo-campaigns.positive.web.support.js';

test.describe(
    'DSB CRM promotion — https://redmine.eco-n-tech.co.uk/issues/23679',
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
        test('[DSBCRM-PROMO-001] Admin previews cashback for AQTEST through all four steps without publishing', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            const env = requireDsbBillingWebEnv();
            const dashboard = new DashboardPage(page, env.crmWebUrl);
            const promos = new PromoCampaignsPage(page);
            const writes: string[] = [];
            page.on('request', (req) => {
                if (
                    req.url().includes('/v1/tenants/promo-campaigns/') &&
                    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method())
                ) {
                    writes.push(req.method());
                }
            });
            const today = Date.now();
            const format = new Intl.DateTimeFormat('uk-UA', {
                timeZone: 'Europe/Kyiv',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            });
            dashboard.startRuntimeGuard();
            try {
                const storeName = await resolveCampaignTestStoreName();
                await dashboard.loginAs(env.adminEmail, env.adminPassword);
                await dashboard.gotoDashboard();
                await promos.openCampaigns();
                await promos.previewCampaign('AQTEST smoke', 'AQTEST +10%', storeName, [
                    day(format, today, 20),
                    day(format, today, 21),
                ]);
                expect(writes).toEqual([]);
                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });
    }
);

test.describe(
    'DSB CRM promo campaigns (Positive) — https://redmine.eco-n-tech.co.uk/issues/23679',
    {
        tag: [
            '@dsb_crm', // product
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        let ctx: CampaignWebContext | undefined;

        test.afterEach(async () => {
            if (ctx) {
                await ctx.cleanup.runAll();
                ctx = undefined;
            }
        });

        test('[DSBCRM-CAMPAIGN-001] Admin opens campaigns list and rendered rows match API payload', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            ctx = await createCampaignWebContext('c001');
            const dashboard = new DashboardPage(page, ctx.env.crmWebUrl);
            const promos = new PromoCampaignsPage(page);

            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await dashboard.gotoDashboard();
                const listRes = await promos.openCampaigns();
                const apiBody = (await listRes.json()) as {
                    count: number;
                    results: Array<{
                        id: string;
                        name: string;
                        badge_text: string;
                        date_from: string;
                        date_to: string;
                        locations_count: number;
                    }>;
                };
                expect(apiBody.count).toBeGreaterThanOrEqual(apiBody.results.length);
                await expect(promos.createButton).toBeVisible();
                for (const item of apiBody.results.slice(0, 3)) {
                    await promos.assertRowMatchesApi(item);
                }
                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-CAMPAIGN-002] Search by token, empty hit, clear, and pagination return exact disjoint pages', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            ctx = await createCampaignWebContext('c002');
            const window = await findFreeFutureWindow(ctx, 180, 2);
            const seeded = await seedScheduledCampaign(ctx, {
                name: `${ctx.runToken} SearchTarget`,
                offsetFrom: window.offsetFrom,
                offsetTo: window.offsetTo,
            });
            const dashboard = new DashboardPage(page, ctx.env.crmWebUrl);
            const promos = new PromoCampaignsPage(page);

            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await dashboard.gotoDashboard();
                const page1Res = await promos.openCampaigns();
                const page1Body = (await page1Res.json()) as {
                    count: number;
                    results: Array<{ id: string }>;
                };

                await promos.assertNextPageDisjointIfPresent(page1Body);

                const matchRes = await promos.search(ctx.runToken);
                const matchBody = (await matchRes.json()) as { results: Array<{ id: string }> };
                expect(matchBody.results.map((r) => r.id)).toEqual([seeded.id]);
                await promos.assertRowMatchesApi(seeded);

                const missRes = await promos.search(`${ctx.runToken}_NO_MATCH`);
                const missBody = (await missRes.json()) as { results: Array<{ id: string }> };
                expect(missBody.results).toEqual([]);

                const resetRes = await promos.search('');
                const resetBody = (await resetRes.json()) as { count: number };
                expect(resetBody.count).toBe(page1Body.count);

                const disabledRes = await promos.filterByStatus('Вимкнена', 'disabled');
                const disabledBody = (await disabledRes.json()) as {
                    results: Array<{ status: string }>;
                };
                expect(disabledBody.results.length).toBeGreaterThan(0);
                for (const item of disabledBody.results) {
                    expect(item.status).toBe('disabled');
                }
                await promos.filterByStatus('Усі');

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-CAMPAIGN-003] Admin creates a scheduled campaign via 4-step wizard and persists via API', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            ctx = await createCampaignWebContext('c003');
            const window = await findFreeFutureWindow(ctx, 220, 2);
            const campaignName = `${ctx.runToken} WizardCreate`;
            const badgeText = `${ctx.runToken} +10%`.slice(0, 40);
            const dashboard = new DashboardPage(page, ctx.env.crmWebUrl);
            const promos = new PromoCampaignsPage(page);

            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await dashboard.gotoDashboard();
                await promos.openCampaigns();

                const createRes = await promos.createCampaignViaWizard({
                    name: campaignName,
                    description: `Created by ${ctx.runToken}`,
                    badge: badgeText,
                    store: ctx.testStore.name,
                    period: [formatKyivDisplayDate(window.offsetFrom), formatKyivDisplayDate(window.offsetTo)],
                });
                expect(createRes.status()).toBe(201);
                const created = (await createRes.json()) as { id: string; status: string };
                registerCampaignCleanup(ctx, created.id);

                const persisted = await ctx.promoApi.getCampaign(ctx.adminToken, created.id);
                expect(persisted.name).toBe(campaignName);
                expect(persisted.badge_text).toBe(badgeText);
                expect(persisted.date_from).toBe(window.dateFrom);
                expect(persisted.date_to).toBe(window.dateTo);
                expect(persisted.status).toBe('scheduled');
                expect(persisted.locations_count).toBe(1);

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-CAMPAIGN-004] Admin opens scheduled campaign actions and sees edit option without accidental write', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            ctx = await createCampaignWebContext('c004');
            const window = await findFreeFutureWindow(ctx, 260, 2);
            const seeded = await seedScheduledCampaign(ctx, {
                name: `${ctx.runToken} EditCheck`,
                offsetFrom: window.offsetFrom,
                offsetTo: window.offsetTo,
            });
            const dashboard = new DashboardPage(page, ctx.env.crmWebUrl);
            const promos = new PromoCampaignsPage(page);
            const writes: string[] = [];
            page.on('request', (req) => {
                if (
                    req.url().includes(`/promo-campaigns/${seeded.id}`) &&
                    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method())
                ) {
                    writes.push(req.method());
                }
            });

            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await dashboard.gotoDashboard();
                await promos.openCampaigns();
                await promos.search(ctx.runToken);
                await promos.assertRowMatchesApi(seeded);

                const menuItems = await promos.openRowMenu(seeded.name);
                expect(menuItems.some((text) => text.includes('Редагувати'))).toBe(true);
                await page.keyboard.press('Escape');
                expect(writes).toEqual([]);

                const fresh = await ctx.promoApi.getCampaign(ctx.adminToken, seeded.id);
                expect(fresh.name).toBe(seeded.name);
                expect(fresh.date_from).toBe(seeded.date_from);
                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-CAMPAIGN-011] Admin and Agent open campaign report and totals match API', async ({ browser }) => {
            test.setTimeout(90_000);
            ctx = await createCampaignWebContext('c011');
            const reportTarget = await findReportableCampaign(ctx);
            const apiReport = await ctx.promoApi.getReport(ctx.adminToken, reportTarget.id);

            for (const role of ['admin', 'agent'] as const) {
                const roleCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
                const rolePage = await roleCtx.newPage();
                const dashboard = new DashboardPage(rolePage, ctx.env.crmWebUrl);
                const promos = new PromoCampaignsPage(rolePage);
                dashboard.startRuntimeGuard();
                try {
                    const creds = getRoleCredentials(ctx.env, role);
                    await dashboard.loginAs(creds.email, creds.password);
                    await dashboard.gotoDashboard();
                    await promos.openCampaigns();
                    await promos.search(reportTarget.name);
                    await expect(promos.rowByName(reportTarget.name)).toContainText(
                        isoToDisplayDate(reportTarget.date_from)
                    );
                    const reportRes = await promos.openRowReport(reportTarget.name);
                    const reportBody = (await reportRes.json()) as {
                        totals: { shifts: number };
                    };
                    expect(reportBody.totals.shifts).toBe(apiReport.totals.shifts);
                    dashboard.assertZeroRuntimeErrors();
                } finally {
                    dashboard.stopRuntimeGuard();
                    await roleCtx.close();
                }
            }
        });

        test('[DSBCRM-CAMPAIGN-012] Admin and Agent trigger XLSX report export and receive valid spreadsheet response', async ({
            browser,
        }) => {
            test.setTimeout(90_000);
            ctx = await createCampaignWebContext('c012');
            const reportTarget = await findReportableCampaign(ctx);

            for (const role of ['admin', 'agent'] as const) {
                const roleCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
                const rolePage = await roleCtx.newPage();
                const dashboard = new DashboardPage(rolePage, ctx.env.crmWebUrl);
                const promos = new PromoCampaignsPage(rolePage);
                dashboard.startRuntimeGuard();
                try {
                    const creds = getRoleCredentials(ctx.env, role);
                    await dashboard.loginAs(creds.email, creds.password);
                    await dashboard.gotoDashboard();
                    await promos.openCampaigns();
                    await promos.search(reportTarget.name);
                    await promos.openRowReport(reportTarget.name);

                    const exportRes = await promos.triggerReportExport(reportTarget.id);
                    expect(exportRes.status()).toBe(200);
                    expect(exportRes.headers()['content-type'] ?? '').toContain('spreadsheetml.sheet');
                    const payload = await exportRes.body();
                    expect(payload.byteLength).toBeGreaterThan(100);

                    dashboard.assertZeroRuntimeErrors();
                } finally {
                    dashboard.stopRuntimeGuard();
                    await roleCtx.close();
                }
            }
        });

        test('[DSBCRM-CAMPAIGN-005] Admin toggles scheduled campaign off/on and deletes it via UI with API verification', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            ctx = await createCampaignWebContext('c005');
            const window = await findFreeFutureWindow(ctx, 540, 2);
            const seeded = await seedScheduledCampaign(ctx, {
                name: `${ctx.runToken} ToggleDel`,
                offsetFrom: window.offsetFrom,
                offsetTo: window.offsetTo,
            });
            const dashboard = new DashboardPage(page, ctx.env.crmWebUrl);
            const promos = new PromoCampaignsPage(page);

            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await dashboard.gotoDashboard();
                await promos.openCampaigns();
                await promos.search(ctx.runToken);
                await promos.assertRowMatchesApi(seeded);

                const deactRes = await promos.toggleCampaignViaMenu(seeded.name, 'deactivate', seeded.id);
                expect(deactRes.status()).toBe(200);
                const afterDeact = await ctx.promoApi.getCampaign(ctx.adminToken, seeded.id);
                expect(afterDeact.status).toBe('disabled');
                expect(afterDeact.is_active).toBe(false);

                const actRes = await promos.toggleCampaignViaMenu(seeded.name, 'activate', seeded.id);
                expect(actRes.status()).toBe(200);
                const afterAct = await ctx.promoApi.getCampaign(ctx.adminToken, seeded.id);
                expect(afterAct.status).toBe('scheduled');
                expect(afterAct.is_active).toBe(true);

                const delRes = await promos.deleteCampaignViaMenu(seeded.name, seeded.id);
                expect(delRes.status()).toBe(204);
                expect((await ctx.promoApi.getCampaignRaw(ctx.adminToken, seeded.id)).status).toBe(404);

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-CAMPAIGN-006] Admin cancels draft edit with zero writes, then updates scheduled campaign and persists', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            ctx = await createCampaignWebContext('c006');
            const window = await findFreeFutureWindow(ctx, 580, 2);
            const seeded = await seedScheduledCampaign(ctx, {
                name: `${ctx.runToken} EditFlow`,
                offsetFrom: window.offsetFrom,
                offsetTo: window.offsetTo,
            });
            const updatedName = `${ctx.runToken} EditedOK`;
            const updatedDesc = `Updated via UI ${ctx.runToken}`;
            const dashboard = new DashboardPage(page, ctx.env.crmWebUrl);
            const promos = new PromoCampaignsPage(page);

            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await dashboard.gotoDashboard();
                await promos.openCampaigns();
                await promos.search(ctx.runToken);

                await promos.cancelScheduledEdit(seeded.name, seeded.id);
                const afterCancel = await ctx.promoApi.getCampaign(ctx.adminToken, seeded.id);
                expect(afterCancel.name).toBe(seeded.name);

                await promos.search(ctx.runToken);
                const patchRes = await promos.editScheduledCampaign(seeded.name, seeded.id, {
                    name: updatedName,
                    description: updatedDesc,
                });
                expect(patchRes.status()).toBe(200);

                const afterSave = await ctx.promoApi.getCampaign(ctx.adminToken, seeded.id);
                expect(afterSave.name).toBe(updatedName);
                expect(afterSave.description).toBe(updatedDesc);

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });
    }
);
