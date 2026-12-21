import { expect, test } from '@playwright/test';
import { requireDsbBillingWebEnv } from '@config/env.js';
import {
    BADGE_BOUNDARY_CASES,
    CAMPAIGN_VIEWPORTS,
    SPECIAL_SEARCH_INPUTS,
    formatKyivDisplayDate,
} from '@shared/helpers/dsbCampaignWebCases.js';
import {
    createCampaignWebContext,
    findActiveCampaign,
    findDisabledStartedCampaign,
    findFinishedCampaign,
    findFreeFutureWindow,
    seedScheduledCampaign,
    type CampaignWebContext,
} from '@shared/helpers/dsbCampaignWebSetup.js';
import { DashboardPage } from '@tests/web/dsb/crm/pages/DashboardPage.js';
import { PromoCampaignsPage } from '@tests/web/dsb/crm/pages/PromoCampaignsPage.js';

test.describe(
    'DSB CRM promo campaigns (Negative & Security) — https://redmine.eco-n-tech.co.uk/issues/23679',
    {
        tag: [
            '@dsb_crm', // product
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@boundary', // type
            '@security', // type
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

        test('[DSBCRM-CAMPAIGN-008] Badge input enforces 1/39/40/41 char limits and zero locations blocks launch', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            ctx = await createCampaignWebContext('c008');
            const window = await findFreeFutureWindow(ctx, 380, 2);
            const dashboard = new DashboardPage(page, ctx.env.crmWebUrl);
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

            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await dashboard.gotoDashboard();
                await promos.openCampaigns();
                await promos.openWizard();
                await promos.fillWizardBasicStep(`${ctx.runToken} Bounds`);
                await promos.clickNextStep();

                for (const boundary of BADGE_BOUNDARY_CASES) {
                    await promos.assertBadgeBoundaryCase(
                        boundary.input,
                        boundary.expectedSaved,
                        boundary.expectedLength
                    );
                }

                await promos.rewardInput.fill('10');
                await promos.clickNextStep();
                await promos.fillWizardPeriodStep([
                    formatKyivDisplayDate(window.offsetFrom),
                    formatKyivDisplayDate(window.offsetTo),
                ]);
                await promos.clickNextStep();

                await promos.assertLocationsCounter('0/100');
                await promos.assertLaunchBlockedWithZeroLocations();
                expect(writes).toEqual([]);
                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-CAMPAIGN-009] Reversed dates and missing required fields block campaign creation without POST', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            ctx = await createCampaignWebContext('c009');
            const window = await findFreeFutureWindow(ctx, 420, 2);
            const dashboard = new DashboardPage(page, ctx.env.crmWebUrl);
            const promos = new PromoCampaignsPage(page);
            const posts: string[] = [];
            page.on('request', (req) => {
                if (req.url().includes('/v1/tenants/promo-campaigns/') && req.method() === 'POST') {
                    posts.push(req.url());
                }
            });

            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await dashboard.gotoDashboard();
                await promos.openCampaigns();
                await promos.openWizard();

                // Empty name blocks advancing past step 1
                await promos.assertEmptyNameBlocksAdvance();

                await promos.fillWizardBasicStep(`${ctx.runToken} Reversed`);
                await promos.clickNextStep();
                await promos.fillWizardBadgeStep('+10% test', '10');
                await promos.clickNextStep();
                await promos.fillWizardPeriodStep([
                    formatKyivDisplayDate(window.offsetTo),
                    formatKyivDisplayDate(window.offsetFrom),
                ]);
                await promos.assertReversedDatesBlocked();

                expect(posts).toEqual([]);
                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-CAMPAIGN-010] Overlapping dates on the same location return 400 conflict with no partial write', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            ctx = await createCampaignWebContext('c010');
            const window = await findFreeFutureWindow(ctx, 460, 2);
            const existing = await seedScheduledCampaign(ctx, {
                name: `${ctx.runToken} Existing`,
                offsetFrom: window.offsetFrom,
                offsetTo: window.offsetTo,
            });
            const dashboard = new DashboardPage(page, ctx.env.crmWebUrl);
            const promos = new PromoCampaignsPage(page);

            await dashboard.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
            await dashboard.gotoDashboard();
            await promos.openCampaigns();

            const conflictRes = await promos.createCampaignViaWizard({
                name: `${ctx.runToken} Conflict`,
                badge: '+10% конфлікт',
                store: ctx.testStore.name,
                period: [formatKyivDisplayDate(window.offsetFrom), formatKyivDisplayDate(window.offsetTo)],
            });
            expect(conflictRes.status()).toBe(400);
            const body = (await conflictRes.json()) as {
                conflicts?: Array<{ client_id: string; campaign_id: string }>;
            };
            expect(body.conflicts).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        client_id: ctx.testStore.id,
                        campaign_id: existing.id,
                    }),
                ])
            );
            await promos.assertConflictErrorVisible();

            const fresh = await ctx.promoApi.getCampaign(ctx.adminToken, existing.id);
            expect(fresh.name).toBe(existing.name);
        });

        test('[DSBCRM-CAMPAIGN-013] Agent is strictly read-only with hidden write actions and zero mutation requests', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            ctx = await createCampaignWebContext('c013');
            const window = await findFreeFutureWindow(ctx, 500, 2);
            const seeded = await seedScheduledCampaign(ctx, {
                name: `${ctx.runToken} AgentRO`,
                offsetFrom: window.offsetFrom,
                offsetTo: window.offsetTo,
            });
            const dashboard = new DashboardPage(page, ctx.env.crmWebUrl);
            const promos = new PromoCampaignsPage(page);
            const mutations: string[] = [];
            page.on('request', (req) => {
                if (
                    req.url().includes('/v1/tenants/promo-campaigns') &&
                    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method())
                ) {
                    mutations.push(`${req.method()} ${req.url()}`);
                }
            });

            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(ctx.env.agentEmail, ctx.env.agentPassword);
                await dashboard.gotoDashboard();
                await promos.openCampaigns();
                await expect(promos.createButton).toBeHidden();

                await promos.search(ctx.runToken);
                await promos.assertRowMatchesApi(seeded);
                const menuItems = await promos.openRowMenu(seeded.name);
                expect(menuItems.some((t) => t.includes('Переглянути'))).toBe(true);
                expect(menuItems.some((t) => /Редагувати|Видалити|Вимкнути|Активувати/i.test(t))).toBe(false);

                await promos.assertAgentDirectDetailReadOnly(ctx.env.crmWebUrl, seeded.id);
                expect(mutations).toEqual([]);

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-CAMPAIGN-014] Guest deep-link to /promo-campaigns redirects to login with zero protected data', async ({
            page,
        }) => {
            test.setTimeout(45_000);
            const env = requireDsbBillingWebEnv();
            const protectedResponses: string[] = [];
            page.on('response', (res) => {
                if (res.url().includes('/v1/tenants/promo-campaigns') && res.status() === 200) {
                    protectedResponses.push(res.url());
                }
            });

            await page.goto(`${env.crmWebUrl}/promo-campaigns`, { waitUntil: 'domcontentloaded' });
            await expect(page).toHaveURL(/\/login/i, { timeout: 15_000 });
            expect(protectedResponses).toEqual([]);
        });

        test('[DSBCRM-CAMPAIGN-015] Literal punctuation and XSS search stay safe with zero overflow at 1280 and 1440px', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            ctx = await createCampaignWebContext('c015');
            const dashboard = new DashboardPage(page, ctx.env.crmWebUrl);
            const promos = new PromoCampaignsPage(page);
            let alertTriggered = false;
            page.on('dialog', async (dialog) => {
                alertTriggered = true;
                await dialog.dismiss();
            });

            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await dashboard.gotoDashboard();
                await promos.openCampaigns();

                for (const input of SPECIAL_SEARCH_INPUTS) {
                    await promos.search(input);
                }
                expect(alertTriggered).toBe(false);

                await promos.search('');
                for (const vp of CAMPAIGN_VIEWPORTS) {
                    await page.setViewportSize(vp);
                    await expect(promos.createButton).toBeVisible();
                    await promos.assertNoHorizontalOverflow();
                }

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });

        test('[DSBCRM-CAMPAIGN-007] Active, disabled-after-start, and finished campaigns enforce distinct UI restrictions', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            ctx = await createCampaignWebContext('c007');
            const [finished, active, disabledStarted] = await Promise.all([
                findFinishedCampaign(ctx),
                findActiveCampaign(ctx),
                findDisabledStartedCampaign(ctx),
            ]);
            const dashboard = new DashboardPage(page, ctx.env.crmWebUrl);
            const promos = new PromoCampaignsPage(page);
            const mutations: string[] = [];
            page.on('request', (req) => {
                if (
                    req.url().includes('/v1/tenants/promo-campaigns') &&
                    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method())
                ) {
                    mutations.push(`${req.method()} ${req.url()}`);
                }
            });

            dashboard.startRuntimeGuard();
            try {
                await dashboard.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await dashboard.gotoDashboard();
                await promos.openCampaigns();

                // 1. Finished: view-only menu
                await promos.search(finished.name);
                const finMenu = await promos.openRowMenu(finished.name);
                expect(finMenu.some((t) => t.includes('Переглянути'))).toBe(true);
                expect(finMenu.some((t) => /Редагувати|Видалити|Вимкнути|Активувати|Увімкнути/i.test(t))).toBe(false);
                await page.keyboard.press('Escape');

                // 2. Disabled-after-start: Edit only (no reactivate, no delete)
                await promos.search(disabledStarted.name);
                const disMenu = await promos.openRowMenu(disabledStarted.name);
                expect(disMenu.some((t) => t.includes('Редагувати'))).toBe(true);
                expect(disMenu.some((t) => /Видалити|Активувати|Увімкнути/i.test(t))).toBe(false);
                await page.keyboard.press('Escape');

                // 3. Active: Edit + Disable (no delete), and edit page locks date_from while date_to/name stay enabled
                await promos.search(active.name);
                const actMenu = await promos.openRowMenu(active.name);
                expect(actMenu.some((t) => t.includes('Редагувати'))).toBe(true);
                expect(actMenu.some((t) => /Вимкнути/i.test(t))).toBe(true);
                expect(actMenu.some((t) => /Видалити/i.test(t))).toBe(false);
                await page.keyboard.press('Escape');

                await promos.assertActiveEditFieldLocks(ctx.env.crmWebUrl, active.id);
                expect(mutations).toEqual([]);

                dashboard.assertZeroRuntimeErrors();
            } finally {
                dashboard.stopRuntimeGuard();
            }
        });
    }
);
