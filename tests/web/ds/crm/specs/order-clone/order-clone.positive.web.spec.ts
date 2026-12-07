import { expect, test } from '@playwright/test';
import { requireDsCrmWebEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined, type CrmOrderDetail } from '@shared/api/common/schemas/order.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { ActiveOrdersPage } from '@tests/web/ds/crm/pages/ActiveOrdersPage.js';

function extractCategoryId(order: CrmOrderDetail): string {
    if (typeof order.category === 'string') return order.category;
    return requireDefined(order.category?.id, `Order ${order.id} missing category id`);
}

test.describe(
    'DS CRM Order Clone Web UI (Positive — #23572) — https://redmine.eco-n-tech.co.uk/issues/23572',
    {
        tag: [
            '@ds_crm', // product
            '@mutating', // safety
            '@smoke', // level
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[CRM-CLONE-001] Clicking Клонувати on an open active order fires POST /clone/ (201), preserves is_open: true and fields, with zero runtime errors', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsCrmWebEnv();
            const ordersApi = new OrdersApi(env.apiUrl);
            const cleanup = new CleanupRegistry();

            const uid = Date.now().toString(36).toUpperCase();
            const orderName = `AqaWebClone${uid}`;

            const baseline = await ordersApi.listCrmOrders({ limit: 20 });
            const catSource = requireDefined(
                baseline.find((o) => typeof o.category === 'string' || Boolean(o.category?.id)),
                'Need at least 1 existing CRM order with a valid category'
            );
            const categoryId = extractCategoryId(catSource);

            const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);
            activeOrdersPage.startRuntimeGuard();
            try {
                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId,
                    categoryName: orderName,
                    testId: `CRM-CLONE-001-${uid}`,
                    extraPayloadFields: { name: orderName, is_open: true },
                });
                cleanup.register(`cleanup original order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

                const originalCrm = await ordersApi.getCrmOrderDetail(order.id);
                expect(originalCrm.is_open).toBe(true);
                expect(originalCrm.hourly_rate, 'Source order must have non-empty hourly_rate').toBeTruthy();

                await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);
                const initialLoad = await activeOrdersPage.gotoActiveOrdersTabAndCapture();
                expect(initialLoad.items.length, 'Expected active orders list to load').toBeGreaterThan(0);
                await activeOrdersPage.selectOrderByName(orderName, originalCrm.form_number, {
                    waitForDetailId: order.id,
                });

                const { status, clonedId: clonedOrderId } = await activeOrdersPage.cloneSelectedOrderAndCapture(
                    order.id
                );
                cleanup.register(`cleanup cloned order ${clonedOrderId}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(clonedOrderId);
                });

                expect(status).toBe(201);
                expect(clonedOrderId).not.toBe(order.id);

                const clonedCrm = await ordersApi.getCrmOrderDetail(clonedOrderId);
                expect(clonedCrm.is_open, 'Web-cloned order must preserve is_open=true (#23572)').toBe(true);
                expect(clonedCrm.name).toBe(originalCrm.name);
                expect(clonedCrm.hourly_rate).toBe(originalCrm.hourly_rate);

                activeOrdersPage.assertZeroRuntimeErrors();
            } finally {
                activeOrdersPage.stopRuntimeGuard();
                await cleanup.runAll();
            }
        });
    }
);
