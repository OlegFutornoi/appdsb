import { expect, test } from '@shared/fixtures/apiTest.js';
import { formatKyivPromoMonth, getCurrentMonthShiftDate } from '@shared/helpers/dsbPromoCases.js';
import {
    createEphemeralPromoLocations,
    initDsbPromoActors,
    snapshotAndRestoreMonthPromotions,
} from '@shared/helpers/dsbPromoSetup.js';
import { LocationsPromoPage } from '@tests/web/dsb/crm/pages/LocationsPromoPage.js';

test.describe('DSB CRM Web Promotions (Positive) — https://redmine.eco-n-tech.co.uk/issues/23523 | https://redmine.eco-n-tech.co.uk/issues/23574 | https://redmine.eco-n-tech.co.uk/issues/23656', () => {
    test.describe.configure({ mode: 'serial' });

    test(
        '[DSBCRM-PROMO-001] /locations Гарячі column: immediate per-row flame toggle updates badge & persisted is_hot with zero cache lag',
        {
            tag: [
                '@dsb_crm', // Product/Layer
                '@mutating', // Safety
                '@smoke', // Level
                '@positive', // Type
            ],
        },
        async ({ page, cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const currentMonth = formatKyivPromoMonth(0);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, currentMonth);
            const [locA] = await createEphemeralPromoLocations(ctx, cleanup, 1, { runTag });

            const locationsPage = new LocationsPromoPage(page, ctx.env.crmWebUrl);
            locationsPage.startRuntimeGuard();
            try {
                await locationsPage.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await locationsPage.gotoLocations();
                await locationsPage.searchTableAndCapture(locA.name);
                await locationsPage.assertRowHotBadgeState(locA.name, false);

                // Toggle ON
                const putOn = await locationsPage.toggleRowFlameAndCapture(locA.name);
                expect(putOn.status).toBe(200);
                expect(putOn.requestBody.dry_run).toBe(false);
                expect(putOn.requestBody.replace).toBe(false);
                await locationsPage.assertToastVisible('Локацію додано до реклами');
                await locationsPage.assertRowHotBadgeState(locA.name, true);

                const persistedOn = await ctx.storePromoApi.getCompany(locA.id);
                expect(persistedOn.is_hot).toBe(true);

                // Toggle OFF
                const putOff = await locationsPage.toggleRowFlameAndCapture(locA.name);
                expect(putOff.status).toBe(200);
                await locationsPage.assertToastVisible('Локацію знято з реклами');
                await locationsPage.assertRowHotBadgeState(locA.name, false);

                const persistedOff = await ctx.storePromoApi.getCompany(locA.id);
                expect(persistedOff.is_hot).toBe(false);

                locationsPage.assertZeroRuntimeErrors();
            } finally {
                locationsPage.stopRuntimeGuard();
            }
        }
    );

    test(
        '[DSBCRM-PROMO-002] /locations Гарячі 3-state server sorting sends ordering=±is_hot,-created_at with exact DOM-to-API row parity',
        {
            tag: [
                '@dsb_crm', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@positive', // Type
            ],
        },
        async ({ page, cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const currentMonth = formatKyivPromoMonth(0);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, currentMonth);
            const [locHot, locCold] = await createEphemeralPromoLocations(ctx, cleanup, 2, { runTag });

            await ctx.storePromoApi.put({
                promo_month: currentMonth,
                dry_run: false,
                replace: false,
                shops: [
                    { client_id: locHot.id, is_active: true },
                    { client_id: locCold.id, is_active: false },
                ],
            });

            const locationsPage = new LocationsPromoPage(page, ctx.env.crmWebUrl);
            locationsPage.startRuntimeGuard();
            try {
                await locationsPage.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await locationsPage.gotoLocations();

                const descReq = await locationsPage.clickHotSortAndCapture('-is_hot,-created_at');
                expect(descReq.status).toBe(200);
                expect(descReq.results.length).toBeGreaterThan(0);
                expect(descReq.results[0].is_hot).toBe(true);
                await expect
                    .poll(async () => (await locationsPage.getRenderedLocationNames())[0] ?? '')
                    .toContain(descReq.results[0].name);

                const ascReq = await locationsPage.clickHotSortAndCapture('is_hot,-created_at');
                expect(ascReq.status).toBe(200);
                expect(ascReq.results.length).toBeGreaterThan(0);
                expect(ascReq.results[0].is_hot).toBe(false);
                await expect
                    .poll(async () => (await locationsPage.getRenderedLocationNames())[0] ?? '')
                    .toContain(ascReq.results[0].name);

                const defaultReq = await locationsPage.clickHotSortAndCapture('-created_at');
                expect(defaultReq.status).toBe(200);

                locationsPage.assertZeroRuntimeErrors();
            } finally {
                locationsPage.stopRuntimeGuard();
            }
        }
    );

    test(
        '[DSBCRM-PROMO-003] Реклама локації modal: N/50 counter, search, client_type chips, chip removal, and replace:true save persistence',
        {
            tag: [
                '@dsb_crm', // Product/Layer
                '@mutating', // Safety
                '@smoke', // Level
                '@positive', // Type
            ],
        },
        async ({ page, cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const currentMonth = formatKyivPromoMonth(0);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, currentMonth);
            const [locA, locB] = await createEphemeralPromoLocations(ctx, cleanup, 2, { runTag });

            await ctx.storePromoApi.put({
                promo_month: currentMonth,
                dry_run: false,
                replace: false,
                shops: [{ client_id: locA.id, is_active: true }],
            });

            const locationsPage = new LocationsPromoPage(page, ctx.env.crmWebUrl);
            locationsPage.startRuntimeGuard();
            try {
                await locationsPage.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await locationsPage.gotoLocations();
                await locationsPage.openPromoModal();

                await expect(locationsPage.modalCounter).toContainText('/50');
                await expect
                    .poll(() => locationsPage.getModalChipLabels())
                    .toEqual(expect.arrayContaining([expect.stringMatching(new RegExp(`·.*${locA.name}`))]));

                // Add locB via modal search and remove locA chip
                await locationsPage.searchInModal(locB.name);
                await locationsPage.selectModalOptionByText(locB.name);
                await locationsPage.removeModalChipByText(locA.name);

                const putSave = await locationsPage.submitModalAndCapture();
                expect(putSave.status).toBe(200);
                expect(putSave.requestBody.replace).toBe(true);
                expect(putSave.requestBody.dry_run).toBe(false);
                await locationsPage.assertToastVisible('Список рекламованих локацій збережено');

                const [afterA, afterB] = await Promise.all([
                    ctx.storePromoApi.getCompany(locA.id),
                    ctx.storePromoApi.getCompany(locB.id),
                ]);
                expect(afterA.is_hot).toBe(false);
                expect(afterB.is_hot).toBe(true);

                locationsPage.assertZeroRuntimeErrors();
            } finally {
                locationsPage.stopRuntimeGuard();
            }
        }
    );

    test(
        '[DSBCRM-PROMO-004] Spec-truth #23523 items #2-#3: CRM Order view renders Гаряча пропозиція badge and +10% promo_hourly_rate',
        {
            tag: [
                '@dsb_crm', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@positive', // Type
                '@orders', // Feature
            ],
        },
        async ({ page, cleanup }) => {
            test.fail(
                true,
                'FE gap on dev (#23523 items #2-#3): CRM order views do not render is_hot_offer badge or promo_hourly_rate yet.'
            );
            const ctx = await initDsbPromoActors();
            const currentMonth = formatKyivPromoMonth(0);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, currentMonth);

            const hrProfile = await ctx.ordersApi.getHrProfile();
            const contractorCrm = await ctx.tenantsApi.getContractorByPhoneAsAgent(ctx.env.contractorPhone);
            const matchedCategories = await ctx.tenantsApi.resolveStoreMatchingCategories(
                contractorCrm.categories,
                hrProfile.company.id
            );
            const pickedCategory = matchedCategories[0];
            const shiftDate = getCurrentMonthShiftDate();

            await ctx.storePromoApi.put({
                promo_month: currentMonth,
                dry_run: false,
                replace: false,
                shops: [{ client_id: hrProfile.company.id, is_active: true }],
            });

            const { order } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: pickedCategory.id,
                categoryName: pickedCategory.name,
                testId: `DSBCRM-PROMO-004-${Date.now()}`,
                hourlyRate: '250.00',
                omitAddresses: true,
                explicitSchedule: { dateStr: shiftDate, startTime: '18:00', endTime: '22:00' },
            });
            cleanup.register(`Cleanup hot order ${order.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(order.id);
            });

            expect(order.id).toBeTruthy();
            const locationsPage = new LocationsPromoPage(page, ctx.env.crmWebUrl);
            await locationsPage.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
            await locationsPage.openOrderSummaryAndAssertHotOffer(order.id, '275');
        }
    );

    test(
        '[DSBCRM-PROMO-005] Spec-truth #23656 / #23679: Admin sidebar exposes Реклама / Просування section for Promo Campaigns',
        {
            tag: [
                '@dsb_crm', // Product/Layer
                '@prod_safe', // Safety
                '@regression', // Level
                '@positive', // Type
            ],
        },
        async ({ page }) => {
            test.fail(
                true,
                'FE not yet implemented on dev (#23679 Open): Admin sidebar has no Реклама / Просування menu item yet.'
            );
            const ctx = await initDsbPromoActors();
            const locationsPage = new LocationsPromoPage(page, ctx.env.crmWebUrl);
            await locationsPage.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
            await locationsPage.gotoLocations();
            expect(page.url()).toContain('/locations');
            await locationsPage.assertAdminPromoCampaignsMenuVisible();
        }
    );
});
