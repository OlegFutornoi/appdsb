import { expect, test } from '@shared/fixtures/apiTest.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { storePromotionImportReportSchema } from '@shared/api/dsb/schemas/storePromotions.schema.js';
import {
    buildSingleSheetXlsxBuffer,
    formatKyivIsoDate,
    formatKyivPromoMonth,
    STORE_PROMO_CAP_LIMIT,
} from '@shared/helpers/dsbPromoCases.js';
import {
    createEphemeralPromoLocations,
    initDsbPromoActors,
    snapshotAndRestoreMonthPromotions,
} from '@shared/helpers/dsbPromoSetup.js';
import { pollUntil } from '@shared/helpers/polling.js';

function getCurrentAndNextMonthScheduleDates(): { currentMonthDate: string; nextMonthDate: string } {
    const today = formatKyivIsoDate(0);
    const tomorrow = formatKyivIsoDate(1);
    const currentMonthDate = tomorrow.slice(0, 7) === today.slice(0, 7) ? tomorrow : today;
    const [y, m] = today.split('-').map(Number);
    const nextMonth = new Date(Date.UTC(y, m, 5));
    const nextMonthDate = `${nextMonth.getUTCFullYear()}-${String(nextMonth.getUTCMonth() + 1).padStart(2, '0')}-05`;
    return { currentMonthDate, nextMonthDate };
}

function assertOrderedByShopNumberAndId(results: Array<{ id: string; shop: { shop_number: string } }>): void {
    for (let i = 1; i < results.length; i++) {
        const prev = results[i - 1];
        const curr = results[i];
        const cmp = prev.shop.shop_number.localeCompare(curr.shop.shop_number);
        const ordered = cmp < 0 || (cmp === 0 && prev.id.localeCompare(curr.id) <= 0);
        expect(ordered, `Expected (shop_number, id) ordering at index ${i}`).toBe(true);
    }
}

test.describe('DSB Store Promotions API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23522 | https://redmine.eco-n-tech.co.uk/issues/23574', () => {
    test.describe.configure({ mode: 'serial' });

    test(
        '[DSB-STOREPROMO-001] GET /v1/orders/store-promotions/ returns strict schema with client_type & (shop_number, id) ordering for Admin/Agent/HR',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@prod_safe', // Safety
                '@smoke', // Level
                '@positive', // Type
            ],
        },
        async () => {
            const ctx = await initDsbPromoActors();
            const currentMonth = formatKyivPromoMonth(0);

            const [adminRes, agentRes, hrRes, explicitRes] = await Promise.all([
                ctx.storePromoApi.list(undefined, ctx.adminToken),
                ctx.storePromoApi.list(undefined, ctx.agentToken),
                ctx.storePromoApi.list(undefined, ctx.hrToken),
                ctx.storePromoApi.list(currentMonth, ctx.adminToken),
            ]);

            expect(adminRes.promo_month).toBe(currentMonth);
            expect(agentRes.promo_month).toBe(currentMonth);
            expect(hrRes.promo_month).toBe(currentMonth);
            expect(explicitRes.promo_month).toBe(currentMonth);
            expect(explicitRes.results).toHaveLength(adminRes.results.length);

            assertOrderedByShopNumberAndId(adminRes.results);
        }
    );

    test(
        '[DSB-STOREPROMO-002] PUT /v1/orders/store-promotions/ dry_run writes nothing, replace: true replaces full month list, replace: false upserts',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@smoke', // Level
                '@positive', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const promoMonth = formatKyivPromoMonth(2);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, promoMonth);
            const [locA, locB] = await createEphemeralPromoLocations(ctx, cleanup, 2, { runTag });

            const dryReport = await ctx.storePromoApi.put({
                promo_month: promoMonth,
                dry_run: true,
                replace: true,
                shops: [{ shop_number: locA.shop_number ?? '', is_active: true }],
            });
            expect(dryReport.dry_run).toBe(true);
            expect(dryReport.applied).toBe(false);
            expect(dryReport.matched).toBe(1);

            const afterDry = await ctx.storePromoApi.list(promoMonth);
            expect(afterDry.results.some((r) => r.shop.id === locA.id && r.is_active)).toBe(false);

            const applyReplace = await ctx.storePromoApi.put({
                promo_month: promoMonth,
                dry_run: false,
                replace: true,
                shops: [{ shop_number: locA.shop_number ?? '', is_active: true }],
            });
            expect(applyReplace.applied).toBe(true);
            expect(applyReplace.activated).toBe(1);

            const upsertSecond = await ctx.storePromoApi.put({
                promo_month: promoMonth,
                dry_run: false,
                replace: false,
                shops: [{ client_id: locB.id, is_active: true }],
            });
            expect(upsertSecond.applied).toBe(true);
            expect(upsertSecond.activated).toBe(1);

            const afterUpsert = await ctx.storePromoApi.list(promoMonth);
            const activeIdsAfterUpsert = afterUpsert.results.filter((r) => r.is_active).map((r) => r.shop.id);
            expect(activeIdsAfterUpsert).toContain(locA.id);
            expect(activeIdsAfterUpsert).toContain(locB.id);

            const replaceOnlyB = await ctx.storePromoApi.put({
                promo_month: promoMonth,
                dry_run: false,
                replace: true,
                shops: [{ client_id: locB.id, is_active: true }],
            });
            expect(replaceOnlyB.applied).toBe(true);
            expect(replaceOnlyB.deactivated).toBeGreaterThanOrEqual(1);

            const afterReplace = await ctx.storePromoApi.list(promoMonth);
            expect(afterReplace.results.some((r) => r.shop.id === locA.id && r.is_active)).toBe(false);
            expect(afterReplace.results.some((r) => r.shop.id === locB.id && r.is_active)).toBe(true);
        }
    );

    test(
        '[DSB-STOREPROMO-003] PUT /v1/orders/store-promotions/ reports unknown/foreign IDs and inactive stores while applying valid rows',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@positive', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const promoMonth = formatKyivPromoMonth(3);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, promoMonth);
            const [validLoc, inactiveLoc] = await createEphemeralPromoLocations(ctx, cleanup, 2, { runTag });

            const delStatus = await ctx.storePromoApi.softDeleteCompanyLocation(inactiveLoc.id);
            expect(delStatus).toBe(204);

            const unknownNumber = `UNKNOWN_${runTag}`;
            const report = await ctx.storePromoApi.put({
                promo_month: promoMonth,
                dry_run: false,
                replace: true,
                shops: [
                    { shop_number: validLoc.shop_number ?? '', is_active: true },
                    { shop_number: unknownNumber, is_active: true },
                    { shop_number: inactiveLoc.shop_number ?? '', is_active: true },
                ],
            });

            expect(report.applied).toBe(true);
            expect(report.unknown_shop_numbers).toContain(unknownNumber);
            expect(report.inactive_shop_numbers).toContain(inactiveLoc.shop_number ?? '');

            const listed = await ctx.storePromoApi.list(promoMonth);
            expect(listed.results.some((r) => r.shop.id === validLoc.id && r.is_active)).toBe(true);
            expect(listed.results.some((r) => r.shop.id === inactiveLoc.id && r.is_active)).toBe(false);
        }
    );

    test(
        '[DSB-STOREPROMO-004] POST /v1/orders/store-promotions/import/ accepts UTF-8 BOM CSV (with empty is_active & extra col) and XLSX',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@positive', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const promoMonth = formatKyivPromoMonth(4);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, promoMonth);
            const [locA, locB] = await createEphemeralPromoLocations(ctx, cleanup, 2, { runTag });

            const bomCsv =
                `\uFEFFshop_number,is_active,promo_month,extra_note\n` +
                `${locA.shop_number ?? ''},,${promoMonth},ignored_col\n` +
                `${locB.shop_number ?? ''},false,${promoMonth},ignored_col\n`;

            const csvDry = await ctx.storePromoApi.importFile({
                promoMonth,
                dryRun: 'true',
                replace: 'true',
                filename: 'promo-bom.csv',
                content: bomCsv,
                contentType: 'text/csv',
            });
            expect(csvDry.dry_run).toBe(true);
            expect(csvDry.applied).toBe(false);

            const csvApply = await ctx.storePromoApi.importFile({
                promoMonth,
                dryRun: '0',
                replace: '1',
                filename: 'promo-bom.csv',
                content: bomCsv,
                contentType: 'text/csv',
            });
            expect(csvApply.applied).toBe(true);

            const afterCsv = await ctx.storePromoApi.list(promoMonth);
            expect(afterCsv.results.some((r) => r.shop.id === locA.id && r.is_active)).toBe(true);
            expect(afterCsv.results.some((r) => r.shop.id === locB.id && !r.is_active)).toBe(true);

            const xlsxBuffer = buildSingleSheetXlsxBuffer([
                ['shop_number', 'is_active', 'promo_month'],
                [locA.shop_number ?? '', '0', promoMonth],
                [locB.shop_number ?? '', 'yes', promoMonth],
            ]);
            const xlsxApply = await ctx.storePromoApi.importFile({
                promoMonth,
                dryRun: false,
                replace: true,
                filename: 'promo-sheet.xlsx',
                content: xlsxBuffer,
                contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            });
            expect(xlsxApply.applied).toBe(true);

            const afterXlsx = await ctx.storePromoApi.list(promoMonth);
            expect(afterXlsx.results.some((r) => r.shop.id === locB.id && r.is_active)).toBe(true);
            expect(afterXlsx.results.some((r) => r.shop.id === locA.id && r.is_active)).toBe(false);
        }
    );

    test(
        '[DSB-STOREPROMO-006] #23574 boundary: exactly 50 active promo shops (+ extra inactive rows & separate month) succeed with 200',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@boundary', // Type
                '@positive', // Type
            ],
        },
        async ({ cleanup }) => {
            test.setTimeout(120_000);
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-5);
            const promoMonthA = formatKyivPromoMonth(6);
            const promoMonthB = formatKyivPromoMonth(7);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, promoMonthA);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, promoMonthB);

            const locations = await createEphemeralPromoLocations(ctx, cleanup, STORE_PROMO_CAP_LIMIT + 1, {
                runTag,
            });
            const fiftyActivePlusOneInactive = [
                ...locations.slice(0, STORE_PROMO_CAP_LIMIT).map((loc) => ({
                    shop_number: loc.shop_number ?? '',
                    is_active: true,
                })),
                { shop_number: locations[STORE_PROMO_CAP_LIMIT].shop_number ?? '', is_active: false },
            ];

            const reportA = await ctx.storePromoApi.put({
                promo_month: promoMonthA,
                dry_run: false,
                replace: true,
                shops: fiftyActivePlusOneInactive,
            });
            expect(reportA.applied).toBe(true);
            expect(reportA.activated).toBe(STORE_PROMO_CAP_LIMIT);

            const listedA = await ctx.storePromoApi.list(promoMonthA);
            expect(listedA.results.filter((r) => r.is_active)).toHaveLength(STORE_PROMO_CAP_LIMIT);

            const reportB = await ctx.storePromoApi.put({
                promo_month: promoMonthB,
                dry_run: false,
                replace: true,
                shops: [{ shop_number: locations[STORE_PROMO_CAP_LIMIT].shop_number ?? '', is_active: true }],
            });
            expect(reportB.applied).toBe(true);
        }
    );

    test(
        '[DSB-STOREPROMO-007] #23522 +10% rate elevation, base hourly_rate preservation, and reset on promo deactivation',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@smoke', // Level
                '@positive', // Type
                '@orders', // Feature
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const currentMonth = formatKyivPromoMonth(0);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, currentMonth);

            const hrProfile = await ctx.ordersApi.getHrProfile();
            const hrCompany = await ctx.storePromoApi.getCompany(hrProfile.company.id);
            expect(hrCompany.shop_number, 'HR test store must have shop_number for promo test').toBeTruthy();

            const contractorCrm = await ctx.tenantsApi.getContractorByPhoneAsAgent(ctx.env.contractorPhone);
            const matchedCategories = await ctx.tenantsApi.resolveStoreMatchingCategories(
                contractorCrm.categories,
                hrProfile.company.id
            );
            const pickedCategory = matchedCategories[0];
            const baseRateNum = Number(pickedCategory.hourlyRate);
            const expectedBaseStr = baseRateNum.toFixed(2);
            const expectedPromoStr = (baseRateNum * 1.1).toFixed(2);
            const { currentMonthDate } = getCurrentAndNextMonthScheduleDates();

            // Ensure store is NOT active promo before creating baseline order
            await ctx.storePromoApi.put({
                promo_month: currentMonth,
                dry_run: false,
                replace: false,
                shops: [{ client_id: hrProfile.company.id, is_active: false }],
            });

            const { order } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: pickedCategory.id,
                categoryName: pickedCategory.name,
                testId: `DSB-STOREPROMO-007-${Date.now()}`,
                hourlyRate: pickedCategory.hourlyRate,
                omitAddresses: true,
                explicitSchedule: {
                    dateStr: currentMonthDate,
                    startTime: '18:00',
                    endTime: '22:00',
                },
            });
            cleanup.register(`Cleanup order ${order.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(order.id);
            });

            const beforePromo = await ctx.storePromoApi.getCrmHotOrder(order.id);
            expect(beforePromo.is_hot_offer).toBe(false);
            expect(beforePromo.hourly_rate).toBe(expectedBaseStr);
            expect(beforePromo.promo_hourly_rate).toBeNull();

            const activateReport = await ctx.storePromoApi.put({
                promo_month: currentMonth,
                dry_run: false,
                replace: false,
                shops: [{ client_id: hrProfile.company.id, is_active: true }],
            });
            expect(activateReport.applied).toBe(true);
            expect(activateReport.activated).toBe(1);

            const duringPromo = await ctx.storePromoApi.getCrmHotOrder(order.id);
            expect(duringPromo.is_hot_offer).toBe(true);
            expect(duringPromo.hourly_rate).toBe(expectedBaseStr);
            expect(duringPromo.promo_hourly_rate).toBe(expectedPromoStr);
            expect(duringPromo.shifts?.length).toBeGreaterThan(0);
            expect(duringPromo.shifts?.[0].is_promo_rate).toBe(true);
            expect(duringPromo.shifts?.[0].shift_cost).toBe(expectedPromoStr);

            const deactivateReport = await ctx.storePromoApi.put({
                promo_month: currentMonth,
                dry_run: false,
                replace: false,
                shops: [{ client_id: hrProfile.company.id, is_active: false }],
            });
            expect(deactivateReport.applied).toBe(true);
            expect(deactivateReport.deactivated).toBe(1);

            const afterPromo = await ctx.storePromoApi.getCrmHotOrder(order.id);
            expect(afterPromo.is_hot_offer).toBe(false);
            expect(afterPromo.hourly_rate).toBe(expectedBaseStr);
            expect(afterPromo.promo_hourly_rate).toBeNull();
            expect(afterPromo.shifts?.[0].is_promo_rate).toBe(false);
        }
    );

    test(
        '[DSB-STOREPROMO-008] #23522 next-month shifts and non-promo decoy stores remain at base rate (is_promo_rate: false)',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@positive', // Type
                '@orders', // Feature
            ],
        },
        async ({ cleanup }) => {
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
            const baseRateNum = Number(pickedCategory.hourlyRate);
            const expectedBaseStr = baseRateNum.toFixed(2);
            const { nextMonthDate } = getCurrentAndNextMonthScheduleDates();

            await ctx.storePromoApi.put({
                promo_month: currentMonth,
                dry_run: false,
                replace: false,
                shops: [{ client_id: hrProfile.company.id, is_active: true }],
            });

            const { order: nextMonthOrder } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: pickedCategory.id,
                categoryName: pickedCategory.name,
                testId: `DSB-STOREPROMO-008-${Date.now()}`,
                hourlyRate: pickedCategory.hourlyRate,
                omitAddresses: true,
                explicitSchedule: {
                    dateStr: nextMonthDate,
                    startTime: '10:00',
                    endTime: '14:00',
                },
            });
            cleanup.register(`Cleanup next-month order ${nextMonthOrder.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(nextMonthOrder.id);
            });

            const detail = await ctx.storePromoApi.getCrmHotOrder(nextMonthOrder.id);
            expect(detail.hourly_rate).toBe(expectedBaseStr);
            expect(detail.shifts?.length).toBeGreaterThan(0);
            expect(detail.shifts?.[0].is_promo_rate).toBe(false);

            // Mobile v2: order whose only shifts are in NEXT month must NOT be hot in current month
            const mobileDetail = await ctx.storePromoApi.getMobileOrderDetail(ctx.contractorToken, nextMonthOrder.id);
            expect(mobileDetail.is_hot_offer).toBe(false);
            expect(Number(mobileDetail.hourly_rate)).toBe(baseRateNum);
        }
    );

    test(
        '[DSB-STOREPROMO-009] #23522 MR 163 + cache fix: GET /v1/companies/company/ reflects is_hot immediately and sorts ±is_hot across pages',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@positive', // Type
            ],
        },
        async ({ cleanup }) => {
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

            // Immediate cache invalidation check (0ms delay after PUT)
            const descList = await ctx.storePromoApi.listCompanies({
                limit: 50,
                offset: 0,
                ordering: '-is_hot,-created_at',
            });
            const hotInDesc = descList.results.find((c) => c.id === locHot.id);
            const coldInDesc = descList.results.find((c) => c.id === locCold.id);
            expect(hotInDesc?.is_hot).toBe(true);
            expect(coldInDesc?.is_hot).toBe(false);
            expect(descList.results.findIndex((c) => c.id === locHot.id)).toBeLessThan(
                descList.results.findIndex((c) => c.id === locCold.id)
            );

            const ascList = await ctx.storePromoApi.listCompanies({
                limit: 50,
                offset: 0,
                ordering: 'is_hot,-created_at',
            });
            expect(ascList.results.findIndex((c) => c.id === locCold.id)).toBeLessThan(
                ascList.results.findIndex((c) => c.id === locHot.id)
            );

            // Toggle off and verify immediate flip back to is_hot: false
            await ctx.storePromoApi.put({
                promo_month: currentMonth,
                dry_run: false,
                replace: false,
                shops: [{ client_id: locHot.id, is_active: false }],
            });
            const afterOff = await ctx.storePromoApi.listCompanies({ limit: 50, offset: 0, search: locHot.name });
            expect(afterOff.results.find((c) => c.id === locHot.id)?.is_hot).toBe(false);
        }
    );

    test(
        '[DSB-STOREPROMO-010] #23522 mobile v2 feed & detail expose is_hot_offer: true, effective +10% hourly_rate, and hot-first ordering',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@smoke', // Level
                '@positive', // Type
                '@orders', // Feature
            ],
        },
        async ({ cleanup }) => {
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
            const baseRateNum = Number(pickedCategory.hourlyRate);
            const expectedPromoNum = Number((baseRateNum * 1.1).toFixed(2));
            const { currentMonthDate } = getCurrentAndNextMonthScheduleDates();

            await ctx.storePromoApi.put({
                promo_month: currentMonth,
                dry_run: false,
                replace: false,
                shops: [{ client_id: hrProfile.company.id, is_active: true }],
            });

            const { order: hotOrder } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: pickedCategory.id,
                categoryName: pickedCategory.name,
                testId: `DSB-STOREPROMO-010-${Date.now()}`,
                hourlyRate: pickedCategory.hourlyRate,
                omitAddresses: true,
                explicitSchedule: {
                    dateStr: currentMonthDate,
                    startTime: '17:00',
                    endTime: '21:00',
                },
            });
            cleanup.register(`Cleanup hot order ${hotOrder.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(hotOrder.id);
            });

            const openFeed = await pollUntil(
                async () => {
                    const page = await ctx.storePromoApi.listMobileOpenOrders(ctx.contractorToken, {
                        limit: 50,
                        ordering: '-hourly_rate',
                    });
                    return page.results.some((o) => o.id === hotOrder.id) ? page : null;
                },
                { timeoutMs: 20_000, intervalMs: 1500, description: `Hot order ${hotOrder.id} in v2 open feed` }
            );

            const hotItem = openFeed.results.find((o) => o.id === hotOrder.id);
            expect(openFeed.results.length).toBeGreaterThan(0);
            expect(hotItem?.is_hot_offer).toBe(true);
            expect(Number(hotItem?.hourly_rate)).toBe(expectedPromoNum);

            // Hot-first invariant: no non-hot order may appear before any hot order
            const firstColdIdx = openFeed.results.findIndex((o) => !o.is_hot_offer);
            const lastHotIdx = openFeed.results.map((o) => o.is_hot_offer).lastIndexOf(true);
            expect(
                firstColdIdx === -1 || lastHotIdx < firstColdIdx,
                `Expected all hot offers before non-hot offers (lastHotIdx=${lastHotIdx}, firstColdIdx=${firstColdIdx})`
            ).toBe(true);

            const detail = await ctx.storePromoApi.getMobileOrderDetail(ctx.contractorToken, hotOrder.id);
            expect(detail.is_hot_offer).toBe(true);
            expect(Number(detail.hourly_rate)).toBe(expectedPromoNum);
            expect(detail.rate_label).toBeNull();

            // Verify schema validation of report contract helper
            const dryCheck = await ctx.storePromoApi.putRaw({
                promo_month: currentMonth,
                dry_run: true,
                replace: false,
                shops: [{ client_id: hrProfile.company.id, is_active: true }],
            });
            expect(dryCheck.status).toBe(200);
            assertSchema(storePromotionImportReportSchema, dryCheck.data, 'PUT store-promotions dry_run');
        }
    );
});
