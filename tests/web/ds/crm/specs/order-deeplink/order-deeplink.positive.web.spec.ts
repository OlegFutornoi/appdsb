import { expect, test } from '@playwright/test';
import { requireDsCrmWebEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import {
    assertValidOrderDeeplinkUrl,
    extractOrderCategoryIds,
    requireDefined,
} from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { ActiveOrdersPage } from '@tests/web/ds/crm/pages/ActiveOrdersPage.js';

test.describe(
    'DS CRM Order Deeplink Web UI (Positive, Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23513',
    {
        tag: [
            '@ds_crm', // product
            '@prod', // env
            '@prod_safe', // safety
            '@smoke', // level
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[CRM-DEEPLINK-001] Active order with deeplink renders read-only URL block matching live API with zero runtime errors', async ({
            page,
        }) => {
            const env = requireDsCrmWebEnv();
            const ordersApi = new OrdersApi(env.apiUrl);
            const openActive = await ordersApi.listCrmOrders({ is_open: true, status: 'active', limit: 100 });
            const orderWithLink = requireDefined(
                openActive.find((o) => o.deeplink.length > 0),
                'Expected at least 1 open active order with deeplink on dev'
            );

            assertValidOrderDeeplinkUrl(
                orderWithLink.deeplink,
                orderWithLink.id,
                extractOrderCategoryIds(orderWithLink)
            );

            const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);
            activeOrdersPage.startRuntimeGuard();
            try {
                await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);
                await activeOrdersPage.gotoActiveOrdersTab();
                await activeOrdersPage.selectOrderByName(orderWithLink.name, orderWithLink.form_number);
                await activeOrdersPage.assertDeeplinkVisible(orderWithLink.deeplink);
                activeOrdersPage.assertZeroRuntimeErrors();
                expect(page.url()).toContain('/activeOrders');
            } finally {
                activeOrdersPage.stopRuntimeGuard();
            }
        });

        test('[CRM-DEEPLINK-002] Clicking Копіювати copies full untruncated deeplink to clipboard and shows Скопійовано! toast', async ({
            context,
            page,
        }) => {
            await context.grantPermissions(['clipboard-read', 'clipboard-write']);
            const env = requireDsCrmWebEnv();
            const ordersApi = new OrdersApi(env.apiUrl);
            const openActive = await ordersApi.listCrmOrders({ is_open: true, status: 'active', limit: 100 });
            const orderWithLink = requireDefined(
                openActive.find((o) => o.deeplink.length > 0),
                'Expected at least 1 open active order with deeplink'
            );

            const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);
            await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);
            await activeOrdersPage.gotoActiveOrdersTab();
            await activeOrdersPage.selectOrderByName(orderWithLink.name, orderWithLink.form_number);
            await activeOrdersPage.assertDeeplinkVisible(orderWithLink.deeplink);
            await activeOrdersPage.copyDeeplinkAndVerifyClipboard(orderWithLink.deeplink);
            expect(page.url()).toContain('/activeOrders');
        });

        test('[CRM-DEEPLINK-005] Deeplink block stays non-overflowing across 1440px, 1280px, and 1024px viewports and input rejects keyboard edits', async ({
            page,
        }) => {
            const env = requireDsCrmWebEnv();
            const ordersApi = new OrdersApi(env.apiUrl);
            const openActive = await ordersApi.listCrmOrders({ is_open: true, status: 'active', limit: 100 });
            const orderWithLink = requireDefined(
                openActive.find((o) => o.deeplink.length > 0),
                'Expected at least 1 open active order with deeplink'
            );

            const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);
            activeOrdersPage.startRuntimeGuard();
            try {
                await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);
                await activeOrdersPage.gotoActiveOrdersTab();
                await activeOrdersPage.selectOrderByName(orderWithLink.name, orderWithLink.form_number);

                for (const width of [1440, 1280, 1024]) {
                    await page.setViewportSize({ width, height: 900 });
                    await activeOrdersPage.assertDeeplinkVisible(orderWithLink.deeplink);
                    await activeOrdersPage.assertNoHorizontalOverflow();
                }

                await activeOrdersPage.assertReadonlyInputCannotBeEdited(orderWithLink.deeplink);
                activeOrdersPage.assertZeroRuntimeErrors();
                expect(page.url()).toContain('/activeOrders');
            } finally {
                activeOrdersPage.stopRuntimeGuard();
            }
        });
    }
);

test.describe(
    'DS CRM Order Deeplink Web UI (Positive, Fresh Active Order Lifecycle) — https://redmine.eco-n-tech.co.uk/issues/23513',
    {
        tag: [
            '@ds_crm', // product
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[CRM-DEEPLINK-003] Freshly activated order without Netpeak export hides deeplink block and shows only order number', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            const env = requireDsCrmWebEnv();
            const cleanup = new CleanupRegistry();
            const ordersApi = new OrdersApi(env.apiUrl);
            const contractorsApi = new ContractorsApi(env.apiUrl);

            const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);
            activeOrdersPage.startRuntimeGuard();
            try {
                const existingNames = new Set(
                    (await ordersApi.listCrmOrders({ is_open: true, status: 'active', limit: 100 })).map((o) => o.name)
                );
                const categories = await contractorsApi.getLeafCategories();
                const category = requireDefined(
                    categories.find((c) => !existingNames.has(c.name)) ?? categories[0],
                    'Expected at least 1 leaf category'
                );
                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `CRM-DEEPLINK-003-${Date.now()}`,
                    trackOrder: true,
                });
                cleanup.register(`cleanup order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
                const freshDetail = await ordersApi.getCrmOrderDetail(order.id);
                expect(freshDetail.deeplink).toBe('');

                await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);
                await activeOrdersPage.gotoActiveOrdersTab();
                await activeOrdersPage.selectOrderByName(freshDetail.name, freshDetail.form_number);
                await activeOrdersPage.assertDeeplinkHidden(freshDetail.form_number);
                activeOrdersPage.assertZeroRuntimeErrors();
            } finally {
                activeOrdersPage.stopRuntimeGuard();
                await cleanup.runAll();
            }
        });

        test('[CRM-DEEPLINK-004] Switching between orders with and without deeplink updates header cleanly with zero stale URL carry-over', async ({
            page,
        }) => {
            test.setTimeout(60_000);
            const env = requireDsCrmWebEnv();
            const cleanup = new CleanupRegistry();
            const ordersApi = new OrdersApi(env.apiUrl);
            const contractorsApi = new ContractorsApi(env.apiUrl);

            try {
                const openActive = await ordersApi.listCrmOrders({ is_open: true, status: 'active', limit: 100 });
                const withLinks = openActive.filter((o) => o.deeplink.length > 0);
                expect(
                    withLinks.length,
                    'Expected at least 2 open active orders with distinct deeplinks'
                ).toBeGreaterThanOrEqual(2);

                const firstWith = withLinks[0];
                const secondWith =
                    withLinks.find((o) => o.id !== firstWith.id && o.name !== firstWith.name) ?? withLinks[1];

                // Seed a guaranteed unexported active order (deeplink === "") with a unique name in the active list
                const existingNames = new Set(openActive.map((o) => o.name));
                const categories = await contractorsApi.getLeafCategories();
                const unusedCat = categories.find((c) => !existingNames.has(c.name)) ?? categories[0];
                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: unusedCat.id,
                    categoryName: unusedCat.name,
                    testId: `CRM-DEEPLINK-004-${Date.now()}`,
                    trackOrder: true,
                });
                cleanup.register(`cleanup order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
                const freshWithoutLink = await ordersApi.getCrmOrderDetail(order.id);
                expect(freshWithoutLink.deeplink).toBe('');

                const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);
                await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);
                await activeOrdersPage.gotoActiveOrdersTab();

                await activeOrdersPage.selectOrderByName(firstWith.name, firstWith.form_number);
                await activeOrdersPage.assertDeeplinkVisible(firstWith.deeplink);

                await activeOrdersPage.selectOrderByName(freshWithoutLink.name, freshWithoutLink.form_number);
                await activeOrdersPage.assertDeeplinkHidden(freshWithoutLink.form_number);

                await activeOrdersPage.selectOrderByName(secondWith.name, secondWith.form_number);
                await activeOrdersPage.assertDeeplinkVisible(secondWith.deeplink);
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
