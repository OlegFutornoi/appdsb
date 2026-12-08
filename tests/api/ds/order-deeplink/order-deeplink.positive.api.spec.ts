import { expect, test } from '@playwright/test';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import {
    assertOrderDeeplinkStringOrValidUrl,
    assertValidOrderDeeplinkUrl,
    extractOrderCategoryIds,
    requireDefined,
} from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

test.describe(
    'DS Order Deeplink API (Positive, Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23513',
    {
        tag: [
            '@ds_crm_api', // product
            '@prod', // env
            '@prod_safe', // safety
            '@smoke', // level
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-DEEPLINK-001] GET /v1/orders/order/?status=active returns valid OneLink deeplinks matching order ID and category', async () => {
            const ordersApi = new OrdersApi();
            const activeOrders = await ordersApi.listCrmOrders({ status: 'active', limit: 100 });
            expect(activeOrders.length, 'Expected at least 1 active order on environment').toBeGreaterThan(0);

            const populated = activeOrders.filter((o) => o.deeplink.length > 0);
            expect(
                populated.length,
                'Expected at least 1 exported active order with a non-empty OneLink deeplink'
            ).toBeGreaterThan(0);

            for (const order of populated) {
                const categoryIds = extractOrderCategoryIds(order);
                const parsed = assertValidOrderDeeplinkUrl(order.deeplink, order.id, categoryIds);
                expect(parsed.searchParams.get('deep_link_value')).toBe(order.id);
                expect(parsed.searchParams.get('deep_link_sub1')).toBe('order');
            }
        });

        test('[API-DEEPLINK-002] GET /v1/orders/order/{id}/ matches list deeplink 1:1 for both exported and unexported orders', async () => {
            const ordersApi = new OrdersApi();
            const activeOrders = await ordersApi.listCrmOrders({ status: 'active', limit: 100 });
            const withLink = requireDefined(
                activeOrders.find((o) => o.deeplink.length > 0),
                'Expected at least 1 active order with populated deeplink'
            );

            const detailWith = await ordersApi.getCrmOrderDetail(withLink.id);
            expect(detailWith.deeplink).toBe(withLink.deeplink);
            assertValidOrderDeeplinkUrl(detailWith.deeplink, detailWith.id, extractOrderCategoryIds(detailWith));

            const recentOrders = await ordersApi.listCrmOrders({ limit: 100 });
            const withoutLink = requireDefined(
                [...activeOrders, ...recentOrders].find((o) => o.deeplink === ''),
                'Expected at least 1 unexported order with empty deeplink'
            );

            const detailWithout = await ordersApi.getCrmOrderDetail(withoutLink.id);
            expect(typeof detailWithout.deeplink).toBe('string');
            expect(detailWithout.deeplink).toBe('');
        });

        test('[API-DEEPLINK-004] Non-active orders always return string deeplink (never null or undefined)', async () => {
            const ordersApi = new OrdersApi();
            const allOrders = await ordersApi.listCrmOrders({ limit: 100 });
            const nonActive = allOrders.filter((o) => o.status !== 'active');
            expect(nonActive.length, 'Expected at least 1 non-active order on environment').toBeGreaterThan(0);

            for (const order of nonActive) {
                assertOrderDeeplinkStringOrValidUrl(order);
            }
        });
    }
);

test.describe(
    'DS Order Deeplink API (Positive, Mutating Lifecycle) — https://redmine.eco-n-tech.co.uk/issues/23513, https://redmine.eco-n-tech.co.uk/issues/23584',
    {
        tag: [
            '@ds_crm_api', // product
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-DEEPLINK-003] Full E2E lifecycle: non-active order skipped by Netpeak, active order generates immutable OneLink preserved after archiving', async () => {
            test.setTimeout(90_000);
            const cleanup = new CleanupRegistry();
            const ordersApi = new OrdersApi();
            const contractorsApi = new ContractorsApi();

            try {
                const categories = await contractorsApi.getLeafCategories();
                expect(categories.length, 'Expected at least 1 leaf category').toBeGreaterThan(0);
                const category = categories[0];

                // 1. Create fresh order -> moderation -> deeplink is empty string
                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `API-DEEPLINK-003-${Date.now()}`,
                    trackOrder: true,
                });
                cleanup.register(`cleanup order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });

                const createdDetail = await ordersApi.getCrmOrderDetail(order.id);
                expect(createdDetail.status).not.toBe('active');
                expect(typeof createdDetail.deeplink).toBe('string');
                expect(createdDetail.deeplink).toBe('');

                // 2. Trigger Netpeak export while order is NOT active -> excluded from CSV & deeplink stays empty (#23584)
                const nonActiveExport = await ordersApi.triggerNetpeakExportAndFindOrder(order.id);
                expect(
                    nonActiveExport.csvRowFound,
                    `Non-active order ${order.id} must NOT appear in Netpeak orders.csv`
                ).toBe(false);
                expect(nonActiveExport.csvDeeplink).toBe('');
                const afterNonActiveExport = await ordersApi.getCrmOrderDetail(order.id);
                expect(afterNonActiveExport.deeplink).toBe('');

                // 3. Activate order -> BEFORE Netpeak export, deeplink is still empty string
                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
                const beforeExportDetail = await ordersApi.getCrmOrderDetail(order.id);
                expect(beforeExportDetail.status).toBe('active');
                expect(typeof beforeExportDetail.deeplink).toBe('string');
                expect(beforeExportDetail.deeplink).toBe('');

                // 4. Trigger Netpeak CSV export (1st time as active) -> order appears in CSV with OneLink deeplink
                const firstExport = await ordersApi.triggerNetpeakExportAndFindOrder(order.id);
                expect(firstExport.csvRowFound, `Active order ${order.id} must appear in Netpeak orders.csv`).toBe(
                    true
                );
                expect(firstExport.csvDeeplink.length, 'Netpeak CSV deeplink column must be non-empty').toBeGreaterThan(
                    0
                );

                // 5. Re-read GET /v1/orders/order/{id}/ -> deeplink is populated & matches CSV 1:1
                const afterFirstExport = await ordersApi.getCrmOrderDetail(order.id);
                expect(afterFirstExport.deeplink).toBe(firstExport.csvDeeplink);
                assertValidOrderDeeplinkUrl(
                    afterFirstExport.deeplink,
                    afterFirstExport.id,
                    extractOrderCategoryIds(afterFirstExport)
                );

                // 6. Trigger Netpeak CSV export (2nd time) -> deeplink is immutable & never regenerated (#23584)
                const secondExport = await ordersApi.triggerNetpeakExportAndFindOrder(order.id);
                expect(secondExport.csvRowFound, `Active order ${order.id} must remain in Netpeak orders.csv`).toBe(
                    true
                );
                expect(
                    secondExport.csvDeeplink,
                    'Repeated Netpeak export must return the exact same immutable deeplink'
                ).toBe(firstExport.csvDeeplink);
                const afterSecondExport = await ordersApi.getCrmOrderDetail(order.id);
                expect(afterSecondExport.deeplink).toBe(firstExport.csvDeeplink);

                // 7. Archive order -> excluded from subsequent Netpeak exports, but persisted deeplink is preserved forever (#23584)
                await ordersApi.changeOrderStatusAsCrm(order.id, 'archived', true);
                const afterArchiveDetail = await ordersApi.getCrmOrderDetail(order.id);
                expect(afterArchiveDetail.status).toBe('archived');
                expect(
                    afterArchiveDetail.deeplink,
                    'Archiving an exported order must preserve its persisted deeplink'
                ).toBe(firstExport.csvDeeplink);

                const postArchiveExport = await ordersApi.triggerNetpeakExportAndFindOrder(order.id);
                expect(
                    postArchiveExport.csvRowFound,
                    `Archived order ${order.id} must NOT appear in Netpeak orders.csv`
                ).toBe(false);
                const finalDetail = await ordersApi.getCrmOrderDetail(order.id);
                expect(finalDetail.deeplink).toBe(firstExport.csvDeeplink);
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
