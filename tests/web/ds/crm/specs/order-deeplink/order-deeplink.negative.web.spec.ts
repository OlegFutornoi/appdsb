import { expect, test } from '@playwright/test';
import { requireDsCrmWebEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { DEEPLINK_FE_BOUNDARY_CASES, DEEPLINK_XSS_PAYLOAD } from '@shared/helpers/deeplinkBoundaryCases.js';
import { ActiveOrdersPage } from '@tests/web/ds/crm/pages/ActiveOrdersPage.js';

test.describe(
    'DS CRM Order Deeplink Web UI (Negative, BVA & Security) — https://redmine.eco-n-tech.co.uk/issues/23513',
    {
        tag: [
            '@ds_crm', // product
            '@prod', // env
            '@prod_safe', // safety
            '@regression', // level
            '@negative', // type
            '@boundary', // type
            '@security', // type
            '@auth', // feature
            '@orders', // feature
        ],
    },
    () => {
        test('[CRM-DEEPLINK-006] Boundary deeplink payloads (empty, null, missing, 1-char, 2048-char) render safely without runtime errors or overflow', async ({
            context,
            page,
        }) => {
            test.setTimeout(90_000);
            await context.grantPermissions(['clipboard-read', 'clipboard-write']);
            const env = requireDsCrmWebEnv();
            const ordersApi = new OrdersApi(env.apiUrl);
            const openActive = await ordersApi.listCrmOrders({ is_open: true, status: 'active', limit: 100 });
            const targetOrder = requireDefined(
                openActive.find((o) => o.deeplink.length > 0) ?? openActive[0],
                'Expected at least 1 open active order'
            );
            const pivotOrder = requireDefined(
                openActive.find((o) => o.id !== targetOrder.id && o.name !== targetOrder.name),
                'Expected a second distinct open active order to trigger detail refetch'
            );

            let currentMockDeeplink: unknown = '';
            await page.route(`**/v1/orders/order/${targetOrder.id}/`, async (route) => {
                const response = await route.fetch();
                const json = (await response.json()) as Record<string, unknown>;
                const patched =
                    currentMockDeeplink === undefined
                        ? Object.fromEntries(Object.entries(json).filter(([k]) => k !== 'deeplink'))
                        : { ...json, deeplink: currentMockDeeplink };
                await route.fulfill({ response, json: patched });
            });

            const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);
            activeOrdersPage.startRuntimeGuard();
            try {
                await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);
                await activeOrdersPage.gotoActiveOrdersTab();

                for (const bva of DEEPLINK_FE_BOUNDARY_CASES) {
                    currentMockDeeplink = bva.deeplink;
                    await activeOrdersPage.selectOrderByName(pivotOrder.name, pivotOrder.form_number);
                    await activeOrdersPage.selectOrderByName(targetOrder.name, targetOrder.form_number, {
                        waitForDetailId: targetOrder.id,
                    });
                    await activeOrdersPage.assertDeeplinkBoundaryResult(
                        bva.expectVisible,
                        targetOrder.form_number,
                        bva.expectedClipboardValue
                    );
                }

                activeOrdersPage.assertZeroRuntimeErrors();
                expect(DEEPLINK_FE_BOUNDARY_CASES.length).toBeGreaterThanOrEqual(6);
            } finally {
                activeOrdersPage.stopRuntimeGuard();
            }
        });

        test('[CRM-DEEPLINK-007] XSS deeplink payload never executes script and clipboard write failure causes zero uncaught page errors', async ({
            page,
        }) => {
            const env = requireDsCrmWebEnv();
            const ordersApi = new OrdersApi(env.apiUrl);
            const openActive = await ordersApi.listCrmOrders({ is_open: true, status: 'active', limit: 100 });
            const targetOrder = requireDefined(
                openActive.find((o) => o.deeplink.length > 0) ?? openActive[0],
                'Expected at least 1 open active order'
            );

            await page.route(`**/v1/orders/order/${targetOrder.id}/`, async (route) => {
                const response = await route.fetch();
                const json = (await response.json()) as Record<string, unknown>;
                json.deeplink = DEEPLINK_XSS_PAYLOAD;
                await route.fulfill({ response, json });
            });

            const pageErrors: string[] = [];
            page.on('pageerror', (err) => pageErrors.push(err.message));

            const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);
            await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);
            await activeOrdersPage.gotoActiveOrdersTab();
            await activeOrdersPage.selectOrderByName(targetOrder.name, targetOrder.form_number);
            await activeOrdersPage.assertDeeplinkVisible(DEEPLINK_XSS_PAYLOAD);

            const xssExecuted = await page.evaluate(
                () => (globalThis as unknown as { __deeplinkXssExecuted?: boolean }).__deeplinkXssExecuted === true
            );
            expect(xssExecuted, 'XSS payload inside deeplink must never execute').toBe(false);

            // Force navigator.clipboard.writeText rejection and verify graceful handling (no uncaught exception)
            await page.evaluate(() => {
                const nav = (globalThis as unknown as { navigator: object }).navigator;
                Object.defineProperty(nav, 'clipboard', {
                    configurable: true,
                    value: {
                        writeText: () => Promise.reject(new Error('Permission denied')),
                    },
                });
            });
            await activeOrdersPage.copyButton.click();
            await expect(activeOrdersPage.copiedToast).toBeHidden({ timeout: 2_000 });
            await expect(activeOrdersPage.copyButton).toBeVisible();
            expect(pageErrors, `Uncaught page errors after clipboard rejection: ${pageErrors.join(' | ')}`).toEqual([]);
        });

        test('[CRM-DEEPLINK-008] Unauthenticated visitor on /activeOrders is redirected to /login without exposing order deeplinks', async ({
            page,
        }) => {
            const env = requireDsCrmWebEnv();
            const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);
            await activeOrdersPage.gotoActiveOrdersExpectUnauthenticatedRedirect();
            expect(page.url()).toContain('/login');
        });
    }
);
