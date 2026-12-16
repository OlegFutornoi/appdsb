import { expect, test } from '@shared/fixtures/apiTest.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    storePromotionCompactReportSchema,
    storePromotionImportReportSchema,
} from '@shared/api/dsb/schemas/storePromotions.schema.js';
import {
    buildStorePromoImportNegativeCases,
    formatKyivPromoMonth,
    PROMO_NIL_UUID,
    PROMO_SECURITY_FUZZ_CASES,
    STORE_PROMO_CAP_ERROR,
    STORE_PROMO_CAP_LIMIT,
    STORE_PROMO_INVALID_MONTH_CASES,
} from '@shared/helpers/dsbPromoCases.js';
import {
    createEphemeralPromoLocations,
    initDsbPromoActors,
    resolveForeignClientIdOrFallback,
    snapshotAndRestoreMonthPromotions,
} from '@shared/helpers/dsbPromoSetup.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function assertSearchFuzzResultsSafe(
    results: Array<{ name: string; shop_number?: string | null }>,
    payload: string,
    label: string
): void {
    if (payload === '%' || payload === '_') {
        for (const item of results) {
            const hay = `${item.name} ${item.shop_number ?? ''}`;
            expect(hay).toContain(payload);
        }
        return;
    }
    expect(results, `Expected 0 results for search fuzz ${label}`).toHaveLength(0);
}

test.describe('DSB Store Promotions API (Negative, BVA & Security) — https://redmine.eco-n-tech.co.uk/issues/23522 | https://redmine.eco-n-tech.co.uk/issues/23574', () => {
    test.describe.configure({ mode: 'serial' });

    test(
        '[DSB-STOREPROMO-011] GET /v1/orders/store-promotions/ rejects invalid promo_month formats with 400 and zero leaks',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@prod_safe', // Safety
                '@regression', // Level
                '@negative', // Type
                '@boundary', // Type
            ],
        },
        async () => {
            const ctx = await initDsbPromoActors();

            for (const bvaCase of STORE_PROMO_INVALID_MONTH_CASES) {
                const res = await ctx.storePromoApi.listRaw(
                    { promo_month: bvaCase.promoMonth },
                    { tokenOverride: ctx.adminToken }
                );
                expect(res.status, `Expected 400 for ${bvaCase.label}`).toBe(400);
                expect(res.data).toHaveProperty('promo_month');
                assertNoServerInfoLeak(res.data);
            }
        }
    );

    test(
        '[DSB-STOREPROMO-012] PUT /v1/orders/store-promotions/ rejects invalid payloads (one fault per case) with 400 and zero writes',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
                '@boundary', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const promoMonth = formatKyivPromoMonth(8);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, promoMonth);
            const [locA, locB] = await createEphemeralPromoLocations(ctx, cleanup, 2, { runTag });
            const [noNumberLoc] = await createEphemeralPromoLocations(ctx, cleanup, 1, {
                runTag: `${runTag}N`,
                withShopNumber: false,
            });

            const invalidPayloads: Array<{ label: string; body: unknown }> = [
                {
                    label: 'empty shops array',
                    body: { promo_month: promoMonth, dry_run: false, replace: true, shops: [] },
                },
                {
                    label: 'string dry_run instead of boolean',
                    body: {
                        promo_month: promoMonth,
                        dry_run: 'true',
                        replace: true,
                        shops: [{ shop_number: locA.shop_number, is_active: true }],
                    },
                },
                {
                    label: 'non-boolean is_active',
                    body: {
                        promo_month: promoMonth,
                        dry_run: false,
                        replace: true,
                        shops: [{ shop_number: locA.shop_number, is_active: 'yes' }],
                    },
                },
                {
                    label: 'malformed client_id UUID',
                    body: {
                        promo_month: promoMonth,
                        dry_run: false,
                        replace: true,
                        shops: [{ client_id: 'not-a-uuid', is_active: true }],
                    },
                },
                {
                    label: 'duplicate shop_number in same request',
                    body: {
                        promo_month: promoMonth,
                        dry_run: false,
                        replace: true,
                        shops: [
                            { shop_number: locA.shop_number, is_active: true },
                            { shop_number: locA.shop_number, is_active: false },
                        ],
                    },
                },
                {
                    label: 'mismatched client_id and shop_number',
                    body: {
                        promo_month: promoMonth,
                        dry_run: false,
                        replace: true,
                        shops: [{ client_id: locA.id, shop_number: locB.shop_number, is_active: true }],
                    },
                },
                {
                    label: 'location without shop_number',
                    body: {
                        promo_month: promoMonth,
                        dry_run: false,
                        replace: true,
                        shops: [{ client_id: noNumberLoc.id, is_active: true }],
                    },
                },
            ];

            for (const item of invalidPayloads) {
                const res = await ctx.storePromoApi.putRaw(item.body);
                expect(res.status, `Expected 400 for ${item.label}`).toBe(400);
                assertNoServerInfoLeak(res.data);
            }

            const listed = await ctx.storePromoApi.list(promoMonth);
            expect(listed.results.some((r) => r.shop.id === locA.id && r.is_active)).toBe(false);
        }
    );

    test(
        '[DSB-STOREPROMO-013] OWASP API3 BOPLA: read-only promo fields injected on order creation are ignored on non-promo store',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
                '@security', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const currentMonth = formatKyivPromoMonth(0);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, currentMonth);

            const hrProfile = await ctx.ordersApi.getHrProfile();
            await ctx.storePromoApi.put({
                promo_month: currentMonth,
                dry_run: false,
                replace: false,
                shops: [{ client_id: hrProfile.company.id, is_active: false }],
            });

            const contractorCrm = await ctx.tenantsApi.getContractorByPhoneAsAgent(ctx.env.contractorPhone);
            const matchedCategories = await ctx.tenantsApi.resolveStoreMatchingCategories(
                contractorCrm.categories,
                hrProfile.company.id
            );
            const pickedCategory = matchedCategories[0];
            const expectedBaseStr = Number(pickedCategory.hourlyRate).toFixed(2);

            const { order } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: pickedCategory.id,
                categoryName: pickedCategory.name,
                testId: `DSB-STOREPROMO-013-${Date.now()}`,
                hourlyRate: pickedCategory.hourlyRate,
                omitAddresses: true,
                extraPayloadFields: {
                    is_hot_offer: true,
                    promo_hourly_rate: '999.00',
                },
            });
            cleanup.register(`Cleanup order ${order.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(order.id);
            });

            const detail = await ctx.storePromoApi.getCrmHotOrder(order.id);
            expect(detail.is_hot_offer).toBe(false);
            expect(detail.promo_hourly_rate).toBeNull();
            expect(detail.hourly_rate).toBe(expectedBaseStr);
        }
    );

    test(
        '[DSB-STOREPROMO-014] POST /v1/orders/store-promotions/import/ rejects malformed/unknown/duplicate CSV files with 400 and zero writes',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
                '@boundary', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const promoMonth = formatKyivPromoMonth(9);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, promoMonth);
            const [locA] = await createEphemeralPromoLocations(ctx, cleanup, 1, { runTag });

            const cases = buildStorePromoImportNegativeCases(locA.shop_number ?? '');
            for (const fileCase of cases) {
                const res = await ctx.storePromoApi.importFileRaw({
                    promoMonth,
                    dryRun: false,
                    replace: true,
                    filename: fileCase.filename,
                    content: fileCase.content,
                    contentType: 'text/csv',
                });
                expect(res.status, `Expected 400 for import case "${fileCase.label}"`).toBe(400);
                expect(JSON.stringify(res.data)).toMatch(fileCase.expectedErrorPattern);
                assertNoServerInfoLeak(res.data);
            }

            const listed = await ctx.storePromoApi.list(promoMonth);
            expect(listed.results.some((r) => r.shop.id === locA.id && r.is_active)).toBe(false);
        }
    );

    test(
        '[DSB-STOREPROMO-015] #23574 51-shop cap rejects JSON replace:true, replace:false (50+1), and dry_run:true with exact invalid_rows[0] & zero rollback loss',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@smoke', // Level
                '@negative', // Type
                '@boundary', // Type
            ],
        },
        async ({ cleanup }) => {
            test.setTimeout(120_000);
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-5);
            const promoMonth = formatKyivPromoMonth(10);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, promoMonth);

            const locations = await createEphemeralPromoLocations(ctx, cleanup, STORE_PROMO_CAP_LIMIT + 1, {
                runTag,
            });
            const first50 = locations.slice(0, STORE_PROMO_CAP_LIMIT);
            const shop51 = locations[STORE_PROMO_CAP_LIMIT];

            // Seed 50 active shops first
            const seed50 = await ctx.storePromoApi.put({
                promo_month: promoMonth,
                dry_run: false,
                replace: true,
                shops: first50.map((l) => ({ shop_number: l.shop_number ?? '', is_active: true })),
            });
            expect(seed50.applied).toBe(true);

            // 1) replace: true with 51 active
            const resReplaceTrue = await ctx.storePromoApi.putRaw({
                promo_month: promoMonth,
                dry_run: false,
                replace: true,
                shops: locations.map((l) => ({ shop_number: l.shop_number ?? '', is_active: true })),
            });
            expect(resReplaceTrue.status).toBe(400);
            const rep1 = assertSchema(storePromotionImportReportSchema, resReplaceTrue.data, '51-cap replace:true');
            expect(rep1.applied).toBe(false);
            expect(rep1.invalid_rows).toEqual([{ row: 0, shop_number: '', error: STORE_PROMO_CAP_ERROR }]);

            // 2) replace: false adding 51st on top of 50
            const resReplaceFalse = await ctx.storePromoApi.putRaw({
                promo_month: promoMonth,
                dry_run: false,
                replace: false,
                shops: [{ shop_number: shop51.shop_number ?? '', is_active: true }],
            });
            expect(resReplaceFalse.status).toBe(400);
            const rep2 = assertSchema(storePromotionImportReportSchema, resReplaceFalse.data, '51-cap replace:false');
            expect(rep2.applied).toBe(false);
            expect(rep2.invalid_rows).toEqual([{ row: 0, shop_number: '', error: STORE_PROMO_CAP_ERROR }]);

            // 3) dry_run: true with 51 active also returns 400
            const resDryRun = await ctx.storePromoApi.putRaw({
                promo_month: promoMonth,
                dry_run: true,
                replace: true,
                shops: locations.map((l) => ({ shop_number: l.shop_number ?? '', is_active: true })),
            });
            expect(resDryRun.status).toBe(400);
            const rep3 = assertSchema(storePromotionImportReportSchema, resDryRun.data, '51-cap dry_run:true');
            expect(rep3.invalid_rows).toEqual([{ row: 0, shop_number: '', error: STORE_PROMO_CAP_ERROR }]);

            // Prior 50 shops remained completely untouched
            const afterReject = await ctx.storePromoApi.list(promoMonth);
            expect(afterReject.results.filter((r) => r.is_active)).toHaveLength(STORE_PROMO_CAP_LIMIT);
            expect(afterReject.results.some((r) => r.shop.id === shop51.id && r.is_active)).toBe(false);
        }
    );

    test(
        '[DSB-STOREPROMO-016] #23574 51-shop cap rejects cabinet CSV import with exact cap error & zero writes',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
                '@boundary', // Type
            ],
        },
        async ({ cleanup }) => {
            test.setTimeout(120_000);
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-5);
            const promoMonth = formatKyivPromoMonth(11);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, promoMonth);

            const locations = await createEphemeralPromoLocations(ctx, cleanup, STORE_PROMO_CAP_LIMIT + 1, {
                runTag,
            });
            const csv51 = ['shop_number,is_active', ...locations.map((l) => `${l.shop_number ?? ''},true`)].join('\n');

            const csvRes = await ctx.storePromoApi.importFileRaw({
                promoMonth,
                dryRun: false,
                replace: true,
                filename: '51-shops.csv',
                content: csv51,
                contentType: 'text/csv',
            });
            expect(csvRes.status).toBe(400);
            const csvReport = assertSchema(storePromotionImportReportSchema, csvRes.data, '51-cap CSV import');
            expect(csvReport.applied).toBe(false);
            expect(csvReport.invalid_rows).toEqual([{ row: 0, shop_number: '', error: STORE_PROMO_CAP_ERROR }]);

            const afterReject = await ctx.storePromoApi.list(promoMonth);
            expect(afterReject.results.filter((r) => r.is_active)).toHaveLength(0);
        }
    );

    test(
        '[DSB-STOREPROMO-017] OWASP API2/API5 Auth & BFLA (@prod_safe): missing/invalid JWT -> 401, Contractor -> 403, cross-scheme ApiKey/JWT -> 401',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@prod_safe', // Safety
                '@smoke', // Level
                '@negative', // Type
                '@security', // Type
            ],
        },
        async () => {
            const ctx = await initDsbPromoActors();

            const noAuth = await ctx.storePromoApi.listRaw(undefined, { headers: {} });
            expect(noAuth.status).toBe(401);
            assertNoServerInfoLeak(noAuth.data);

            const badJwt = await ctx.storePromoApi.listRaw(undefined, {
                headers: { Authorization: 'Bearer invalid.jwt.token' },
            });
            expect(badJwt.status).toBe(401);
            assertNoServerInfoLeak(badJwt.data);

            const contractorGet = await ctx.storePromoApi.listRaw(undefined, {
                tokenOverride: ctx.contractorToken,
            });
            expect(contractorGet.status).toBe(403);
            assertNoServerInfoLeak(contractorGet.data);

            const apiKeyOnCabinet = await ctx.storePromoApi.listRaw(undefined, {
                headers: { Authorization: `ApiKey ${ctx.partnerApiKey ?? 'invalid'}` },
            });
            expect(apiKeyOnCabinet.status).toBe(401);
            assertNoServerInfoLeak(apiKeyOnCabinet.data);

            const jwtOnExternal = await ctx.storePromoApi.putExternalRaw(
                {
                    tenant: PROMO_NIL_UUID,
                    promo_month: '2099-12',
                    dry_run: true,
                    shops: [{ shop_number: 'FAKE', is_active: true }],
                },
                { headers: { Authorization: `Bearer ${ctx.adminToken}` } }
            );
            expect(jwtOnExternal.status).toBe(401);
            assertNoServerInfoLeak(jwtOnExternal.data);
        }
    );

    test(
        '[DSB-STOREPROMO-018] OWASP API1/API5 mutations: Contractor PUT/import -> 403, Partner mismatched tenant -> 403, foreign client_id isolated',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
                '@security', // Type
            ],
        },
        async () => {
            const ctx = await initDsbPromoActors();

            const contractorPut = await ctx.storePromoApi.putRaw(
                {
                    promo_month: '2099-12',
                    dry_run: true,
                    shops: [{ shop_number: '9001', is_active: true }],
                },
                { tokenOverride: ctx.contractorToken }
            );
            expect(contractorPut.status).toBe(403);
            assertNoServerInfoLeak(contractorPut.data);

            const contractorImport = await ctx.storePromoApi.importFileRaw({
                promoMonth: '2099-12',
                dryRun: true,
                filename: 'test.csv',
                content: 'shop_number,is_active\n9001,true\n',
                tokenOverride: ctx.contractorToken,
            });
            expect(contractorImport.status).toBe(403);
            assertNoServerInfoLeak(contractorImport.data);

            const wrongTenantPartner = await ctx.storePromoApi.putExternalRaw({
                tenant: PROMO_NIL_UUID,
                promo_month: '2099-12',
                dry_run: true,
                shops: [{ shop_number: '9001', is_active: true }],
            });
            expect(wrongTenantPartner.status).toBe(403);
            assertNoServerInfoLeak(wrongTenantPartner.data);

            // Foreign tenant client_id cannot resolve in Tenant A
            const probeForeignId = await resolveForeignClientIdOrFallback(ctx, PROMO_NIL_UUID);

            const foreignDryRes = await ctx.storePromoApi.putRaw({
                promo_month: '2099-12',
                dry_run: true,
                replace: false,
                shops: [{ client_id: probeForeignId, is_active: true }],
            });
            expect(foreignDryRes.status).toBe(200);
            const foreignData = assertSchema(
                storePromotionCompactReportSchema,
                foreignDryRes.data,
                'PUT store-promotions foreign client_id dry_run'
            );
            expect(foreignData.applied).toBe(false);
            expect(foreignData.matched).toBe(0);
            expect(foreignData.unknown_shop_numbers).toContain(probeForeignId);
        }
    );

    test(
        '[DSB-STOREPROMO-005] PUT /v1/orders/external/store-promotions/ enforces Partner ApiKey store_promotions:write scope (403 on barcode-only key)',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@prod_safe', // Safety
                '@regression', // Level
                '@negative', // Type
                '@security', // Type
            ],
        },
        async () => {
            const ctx = await initDsbPromoActors();
            expect(ctx.partnerApiKey, 'DSB_PARTNER_API_KEY must be configured').toBeTruthy();

            const promoMonth = formatKyivPromoMonth(5);
            const scopeRes = await ctx.storePromoApi.putExternalRaw({
                tenant: ctx.tenantId,
                promo_month: promoMonth,
                dry_run: true,
                replace: true,
                shops: [{ shop_number: '9001', is_active: true }],
            });
            expect(scopeRes.status).toBe(403);
            assertNoServerInfoLeak(scopeRes.data);
        }
    );

    test(
        '[DSB-STOREPROMO-019] OWASP API8 SQLi/XSS/LIKE-wildcard fuzzing on store-promotions & companies search returns clean 400 or 0-result 200',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
                '@security', // Type
            ],
        },
        async () => {
            const ctx = await initDsbPromoActors();

            for (const fuzz of PROMO_SECURITY_FUZZ_CASES) {
                const monthRes = await ctx.storePromoApi.listRaw(
                    { promo_month: fuzz.payload },
                    { tokenOverride: ctx.adminToken }
                );
                expect(monthRes.status, `Expected 400 on promo_month fuzz ${fuzz.label}`).toBe(400);
                assertNoServerInfoLeak(monthRes.data);

                const searchRes = await ctx.storePromoApi.listCompanies({ limit: 20, search: fuzz.payload });
                assertSearchFuzzResultsSafe(searchRes.results, fuzz.payload, fuzz.label);
            }
        }
    );
});
