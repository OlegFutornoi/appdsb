import { expect, test } from '@shared/fixtures/apiTest.js';
import {
    formatKyivPromoMonth,
    STORE_PROMO_CAP_ERROR,
    STORE_PROMO_UI_CAP_ERROR_UK,
    STORE_PROMO_UI_NO_SHOP_NUMBER_UK,
} from '@shared/helpers/dsbPromoCases.js';
import {
    createEphemeralPromoLocations,
    initDsbPromoActors,
    snapshotAndRestoreMonthPromotions,
} from '@shared/helpers/dsbPromoSetup.js';
import { LocationsPromoPage } from '@tests/web/dsb/crm/pages/LocationsPromoPage.js';

test.describe('DSB CRM Web Promotions (Negative & Security) — https://redmine.eco-n-tech.co.uk/issues/23523 | https://redmine.eco-n-tech.co.uk/issues/23574 | https://redmine.eco-n-tech.co.uk/issues/23656', () => {
    test.describe.configure({ mode: 'serial' });

    test(
        '[DSBCRM-PROMO-006] Unauthenticated navigation to /locations redirects to /login with zero protected data leak',
        {
            tag: [
                '@dsb_crm', // Product/Layer
                '@prod_safe', // Safety
                '@smoke', // Level
                '@negative', // Type
                '@security', // Type
            ],
        },
        async ({ page }) => {
            const ctx = await initDsbPromoActors();
            const locationsPage = new LocationsPromoPage(page, ctx.env.crmWebUrl);
            await locationsPage.gotoLocationsExpectUnauthenticatedRedirect();
            expect(page.url()).toContain('/login');
        }
    );

    test(
        '[DSBCRM-PROMO-007] Toggling flame on location without shop_number shows Ukrainian error and leaves is_hot: false',
        {
            tag: [
                '@dsb_crm', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
            ],
        },
        async ({ page, cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const [noShopLoc] = await createEphemeralPromoLocations(ctx, cleanup, 1, {
                runTag: `${runTag}NS`,
                withShopNumber: false,
            });

            const locationsPage = new LocationsPromoPage(page, ctx.env.crmWebUrl);
            locationsPage.startRuntimeGuard();
            try {
                await locationsPage.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await locationsPage.gotoLocations();
                await locationsPage.searchTableAndCapture(noShopLoc.name);

                const putRes = await locationsPage.toggleRowFlameAndCapture(noShopLoc.name);
                expect(putRes.status).toBe(400);
                await locationsPage.assertToastVisible(STORE_PROMO_UI_NO_SHOP_NUMBER_UK);
                await locationsPage.assertRowHotBadgeState(noShopLoc.name, false);

                const persisted = await ctx.storePromoApi.getCompany(noShopLoc.id);
                expect(persisted.is_hot).toBe(false);

                locationsPage.assertZeroRuntimeErrors({ allowFailedApiCalls: true });
            } finally {
                locationsPage.stopRuntimeGuard();
            }
        }
    );

    test(
        '[DSBCRM-PROMO-008] #23574 50-shop cap 400 response displays Ukrainian toast and hides raw English backend error',
        {
            tag: [
                '@dsb_crm', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
                '@boundary', // Type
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
                await locationsPage.openPromoModal();

                // Simulate concurrent-tab 51st shop cap rejection from backend to verify Ukrainian UI error mapping
                await page.route('**/v1/orders/store-promotions/', async (route) => {
                    if (route.request().method() === 'PUT') {
                        await route.fulfill({
                            status: 400,
                            contentType: 'application/json',
                            body: JSON.stringify({
                                dry_run: false,
                                applied: false,
                                tenant: ctx.tenantId,
                                promo_month: `${currentMonth}-01`,
                                matched: 1,
                                activated: 0,
                                deactivated: 0,
                                unknown_shop_numbers: [],
                                inactive_shop_numbers: [],
                                duplicate_shop_numbers: [],
                                invalid_rows: [{ row: 0, shop_number: '', error: STORE_PROMO_CAP_ERROR }],
                                future_shifts_to_raise: 0,
                                future_shifts_held: 0,
                                future_shifts_to_reset: 0,
                                unchanged_protected: 0,
                            }),
                        });
                        return;
                    }
                    await route.continue();
                });

                await locationsPage.searchInModal(locA.name);
                await locationsPage.selectModalOptionByText(locA.name);
                const capPut = await locationsPage.submitModalAndCapture();
                expect(capPut.status).toBe(400);

                await locationsPage.assertToastVisible(STORE_PROMO_UI_CAP_ERROR_UK);
                await locationsPage.assertToastDoesNotContain(STORE_PROMO_CAP_ERROR);
                locationsPage.assertZeroRuntimeErrors({ allowFailedApiCalls: true });
            } finally {
                await page.unroute('**/v1/orders/store-promotions/').catch(() => undefined);
                locationsPage.stopRuntimeGuard();
            }
        }
    );

    test(
        '[DSBCRM-PROMO-009] XSS & non-matching search safety in /locations table and Реклама локації modal',
        {
            tag: [
                '@dsb_crm', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
                '@security', // Type
            ],
        },
        async ({ page }) => {
            const ctx = await initDsbPromoActors();
            const locationsPage = new LocationsPromoPage(page, ctx.env.crmWebUrl);
            locationsPage.startRuntimeGuard();
            try {
                await locationsPage.loginAs(ctx.env.adminEmail, ctx.env.adminPassword);
                await locationsPage.gotoLocations();

                const xssPayload = '<img src=x onerror=alert(1)>';
                const tableSearch = await locationsPage.searchTableAndCapture(xssPayload);
                expect(tableSearch.status).toBe(200);
                expect(tableSearch.results).toHaveLength(0);

                await locationsPage.openPromoModal();
                await locationsPage.searchInModal(xssPayload);
                await locationsPage.assertModalEmptySearchState();
                await locationsPage.closePromoModal();

                locationsPage.assertZeroRuntimeErrors();
            } finally {
                locationsPage.stopRuntimeGuard();
            }
        }
    );
});
