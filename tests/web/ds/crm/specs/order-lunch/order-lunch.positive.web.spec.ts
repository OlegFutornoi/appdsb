import { expect, test } from '@playwright/test';
import { z } from 'zod';
import { requireDsCrmWebEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { ActiveOrdersPage } from '@tests/web/ds/crm/pages/ActiveOrdersPage.js';
import { CrmOrderLunchPage } from '@tests/web/ds/crm/pages/CrmOrderLunchPage.js';
import { CRM_LUNCH_CASES } from '@tests/web/ds/crm/specs/order-lunch/support/orderLunchCases.js';

test.describe(
    'DS CRM order lunch — https://redmine.eco-n-tech.co.uk/issues/23602 https://redmine.eco-n-tech.co.uk/issues/23601',
    { tag: ['@ds_crm', '@mutating', '@regression', '@positive', '@orders'] },
    () => {
        test('[CRM-LUNCH-001] CRM saves the edited lunch duration and payment mode', async ({ page }) => {
            test.setTimeout(90_000);
            const env = requireDsCrmWebEnv();
            const orders = new OrdersApi(env.apiUrl);
            const contractors = new ContractorsApi(env.apiUrl);
            const cleanup = new CleanupRegistry();
            try {
                const category = (await contractors.getLeafCategories())[0];
                expect(category).toBeDefined();
                const name = `AqaLunchEdit${Date.now()}`;
                const { order } = await orders.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: name,
                    testId: name,
                    extraPayloadFields: { name, lunch_duration: 30, is_lunch_paid: true },
                });
                cleanup.register(`cleanup lunch order ${order.id}`, async () => {
                    await orders.cleanupOrderAsCrm(order.id);
                });
                await orders.changeOrderStatusAsCrm(order.id, 'active', true);
                const detail = await orders.getCrmOrderDetail(order.id);
                const crm = new ActiveOrdersPage(page, env.crmWebUrl);
                await crm.loginAs(env.agentEmail, env.agentPassword);
                await crm.gotoActiveOrdersTabAndCapture();
                await crm.selectOrderByName(name, detail.form_number, { waitForDetailId: order.id });
                const response = await new CrmOrderLunchPage(page).changeLunch(order.id);
                expect(response.status()).toBe(200);
                const payload = z
                    .looseObject({
                        lunch_duration: z.number().nullable(),
                        is_lunch_paid: z.boolean(),
                    })
                    .parse(response.request().postDataJSON());
                expect(payload.lunch_duration).toBe(35);
                expect(payload.is_lunch_paid).toBe(false);
                expect(payload).not.toHaveProperty('lunch_rate');
                const updated = await orders.getCrmOrderDetail(order.id);
                expect(updated.lunch_duration).toBe(35);
                expect(updated.is_lunch_paid).toBe(false);
            } finally {
                await cleanup.runAll();
            }
        });

        test('[CRM-LUNCH-003] Order details show paid, unpaid, and absent lunch on desktop and mobile', async ({
            page,
        }) => {
            test.setTimeout(120_000);
            const env = requireDsCrmWebEnv();
            const orders = new OrdersApi(env.apiUrl);
            const contractors = new ContractorsApi(env.apiUrl);
            const cleanup = new CleanupRegistry();
            const crm = new ActiveOrdersPage(page, env.crmWebUrl);
            const lunch = new CrmOrderLunchPage(page);
            try {
                const category = (await contractors.getLeafCategories())[0];
                expect(category).toBeDefined();
                const runId = Date.now().toString(36);
                await crm.loginAs(env.agentEmail, env.agentPassword);
                await crm.gotoActiveOrdersTabAndCapture();

                for (const lunchCase of CRM_LUNCH_CASES) {
                    const name = `AqaLunch${runId}${lunchCase.suffix}`;
                    const { order } = await orders.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: name,
                        testId: name,
                        extraPayloadFields: {
                            name,
                            lunch_duration: lunchCase.duration,
                            is_lunch_paid: lunchCase.paid,
                        },
                    });
                    cleanup.register(`cleanup lunch order ${order.id}`, async () => {
                        await orders.cleanupOrderAsCrm(order.id);
                    });
                    await orders.changeOrderStatusAsCrm(order.id, 'active', true);
                    const detail = await orders.getCrmOrderDetail(order.id);
                    expect(detail.lunch_duration).toBe(lunchCase.duration);
                    expect(detail.is_lunch_paid).toBe(lunchCase.paid);
                    await page.setViewportSize({ width: 1440, height: 900 });
                    await crm.selectOrderByName(name, detail.form_number, { waitForDetailId: order.id });
                    expect(await lunch.readLunch(lunchCase.expected)).toBe(lunchCase.expected);
                    await page.setViewportSize({ width: 390, height: 844 });
                    expect(await lunch.readMobileLunch(lunchCase.expected)).toBe(lunchCase.expected);
                }
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
