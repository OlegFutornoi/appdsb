import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { assertRawOrderListDeeplinksAreStrings, requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    DEEPLINK_MASS_ASSIGNMENT_PAYLOADS,
    DEEPLINK_PATH_BVA_CASES,
    DEEPLINK_QUERY_BVA_CASES,
} from '@shared/helpers/deeplinkBoundaryCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

test.describe(
    'DS Order Deeplink API (Negative, Read-Only Query BVA) — https://redmine.eco-n-tech.co.uk/issues/23513',
    {
        tag: [
            '@ds_crm_api', // product
            '@prod', // env
            '@prod_safe', // safety
            '@regression', // level
            '@negative', // type
            '@boundary', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-DEEPLINK-008] Query parameter BVA on GET /v1/orders/order/ returns clean 200/400 without 500 and preserves deeplink type', async () => {
            test.setTimeout(60_000);
            const ordersApi = new OrdersApi();

            for (const bva of DEEPLINK_QUERY_BVA_CASES) {
                const res = await ordersApi.probeCrmOrderRaw('/v1/orders/order/', { query: bva.query });
                expect(
                    bva.allowedStatuses,
                    `Query BVA "${bva.label}" returned unexpected HTTP ${res.status}`
                ).toContain(res.status);
                expect(res.status).toBeLessThan(500);
                assertNoServerInfoLeak(res.data);
                assertRawOrderListDeeplinksAreStrings(res.status, res.data);
            }
        });
    }
);

test.describe(
    'DS Order Deeplink API (Negative, Mutating Security, Fuzz & RBAC) — https://redmine.eco-n-tech.co.uk/issues/23513',
    {
        tag: [
            '@ds_crm_api', // product
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-DEEPLINK-005] Client-injected deeplink via POST/PATCH /v1/orders/external/ (HR & Agent) is ignored or rejected and never persisted', async () => {
            const cleanup = new CleanupRegistry();
            const ordersApi = new OrdersApi();
            const contractorsApi = new ContractorsApi();

            try {
                const categories = await contractorsApi.getLeafCategories();
                expect(categories.length, 'Expected at least 1 leaf category').toBeGreaterThan(0);
                const category = categories[0];

                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `API-DEEPLINK-005-${Date.now()}`,
                    trackOrder: true,
                    extraPayloadFields: { deeplink: DEEPLINK_MASS_ASSIGNMENT_PAYLOADS[0].value },
                });
                cleanup.register(`cleanup order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });

                const afterCreate = await ordersApi.getCrmOrderDetail(order.id);
                expect(
                    afterCreate.deeplink,
                    'POST /v1/orders/external/ must not persist client-injected deeplink'
                ).toBe('');

                for (const actor of ['hr', 'agent'] as const) {
                    for (const payload of DEEPLINK_MASS_ASSIGNMENT_PAYLOADS) {
                        const patchRes = await ordersApi.patchExternalOrderRaw(
                            order.id,
                            { deeplink: payload.value },
                            actor
                        );
                        expect(
                            [200, 400, 403, 422],
                            `PATCH (${actor}) "${payload.label}" returned unexpected HTTP ${patchRes.status}`
                        ).toContain(patchRes.status);
                        assertNoServerInfoLeak(patchRes.data);

                        const afterPatch = await ordersApi.getCrmOrderDetail(order.id);
                        expect(
                            afterPatch.deeplink,
                            `PATCH (${actor}) "${payload.label}" must not overwrite readOnly deeplink`
                        ).toBe('');
                    }
                }
            } finally {
                await cleanup.runAll();
            }
        });

        test('[API-DEEPLINK-006] Unauthenticated list, invalid Bearer token, and Contractor JWT enforce auth & RBAC boundaries', async () => {
            const env = getEnv();
            const ordersApi = new OrdersApi();
            const allOrders = await ordersApi.listCrmOrders({ limit: 50 });
            const nonActiveOrder = requireDefined(
                allOrders.find((o) => o.status !== 'active'),
                'Expected at least 1 non-active order for auth boundary probe'
            );

            // 1. Unauthenticated list -> 401
            const unauthList = await ordersApi.probeCrmOrderRaw('/v1/orders/order/', {
                query: { limit: 5 },
                tokenOverride: null,
            });
            expect(unauthList.status).toBe(401);
            assertNoServerInfoLeak(unauthList.data);

            // 2. Unauthenticated detail of non-active order -> 401 or 404 (never 200)
            const unauthNonActive = await ordersApi.probeCrmOrderRaw(`/v1/orders/order/${nonActiveOrder.id}/`, {
                tokenOverride: null,
            });
            expect([401, 404]).toContain(unauthNonActive.status);
            assertNoServerInfoLeak(unauthNonActive.data);

            // 3. Invalid Bearer token -> strictly 401
            const invalidTokenRes = await ordersApi.probeCrmOrderRaw(`/v1/orders/order/${nonActiveOrder.id}/`, {
                tokenOverride: 'invalid.jwt.token.payload',
            });
            expect(invalidTokenRes.status).toBe(401);
            assertNoServerInfoLeak(invalidTokenRes.data);

            // 4. Contractor JWT (live OTP login -> @mutating) -> cannot access non-active CRM order or CRM agent-only detail
            const apiUrl = requireDefined(env.ADMIN_API_URL, 'Missing ADMIN_API_URL');
            const phone = requireDefined(env.DS_CONTRACTOR_PHONE, 'Missing DS_CONTRACTOR_PHONE');
            const otp = requireDefined(env.DS_CONTRACTOR_OTP, 'Missing DS_CONTRACTOR_OTP');
            const authApi = new ToworkAuthApi(apiUrl);
            const contractorLogin = await authApi.loginContractorWithOtp(phone, otp);

            const contractorNonActive = await ordersApi.probeCrmOrderRaw(`/v1/orders/order/${nonActiveOrder.id}/`, {
                tokenOverride: contractorLogin.token,
            });
            expect([403, 404]).toContain(contractorNonActive.status);
            assertNoServerInfoLeak(contractorNonActive.data);

            const contractorAgentOrder = await ordersApi.probeCrmOrderRaw(
                `/v1/orders/crm/agent/order/${nonActiveOrder.id}/`,
                { tokenOverride: contractorLogin.token }
            );
            expect(contractorAgentOrder.status).toBe(403);
            assertNoServerInfoLeak(contractorAgentOrder.data);
        });

        test('[API-DEEPLINK-007] Path {id} BVA & SQLi/path-traversal payloads return clean 400/404 without 500 or stack trace leaks', async () => {
            const ordersApi = new OrdersApi();

            for (const bva of DEEPLINK_PATH_BVA_CASES) {
                const res = await ordersApi.probeCrmOrderRaw(`/v1/orders/order/${encodeURIComponent(bva.orderId)}/`);
                expect(
                    bva.expectedStatuses,
                    `Path BVA "${bva.label}" returned unexpected HTTP ${res.status}`
                ).toContain(res.status);
                assertNoServerInfoLeak(res.data);
            }
        });
    }
);
