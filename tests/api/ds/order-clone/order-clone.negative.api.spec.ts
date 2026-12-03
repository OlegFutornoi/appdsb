import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

const NON_EXISTENT_ORDER_ID = '00000000-0000-4000-8000-000000000000';

test.describe(
    'DS Order Clone API (Negative & Security)',
    {
        tag: [
            '@ds_api', // product
            '@prod', // env
            '@prod_safe', // safety
            '@regression', // level
            '@negative', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-CLONE-003] Unauthenticated POST /v1/orders/order/{id}/clone/ returns 401 without server info leak', async () => {
            const ordersApi = new OrdersApi();
            const res = await ordersApi.cloneOrderRaw(NON_EXISTENT_ORDER_ID, 'none');

            expect(res.status).toBe(401);
            assertNoServerInfoLeak(res.data);
        });

        test('[API-CLONE-004] BFLA: Contractor and HR tokens are forbidden (403) from cloning orders via CRM endpoint', async () => {
            const env = getEnv();
            const cleanup = new CleanupRegistry();
            const ordersApi = new OrdersApi();
            const contractorsApi = new ContractorsApi();

            try {
                const { token: contractorToken } = await contractorsApi.ensureContractorSession(
                    requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                    requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                    cleanup
                );

                const existingOrders = await ordersApi.listCrmOrders({ limit: 1 });
                const targetOrderId = existingOrders[0]?.id ?? NON_EXISTENT_ORDER_ID;

                const contractorRes = await ordersApi.cloneOrderRaw(targetOrderId, { token: contractorToken });
                expect([401, 403]).toContain(contractorRes.status);
                assertNoServerInfoLeak(contractorRes.data);

                const hrRes = await ordersApi.cloneOrderRaw(targetOrderId, 'hr');
                expect(hrRes.status).toBe(403);
                assertNoServerInfoLeak(hrRes.data);
            } finally {
                await cleanup.runAll();
            }
        });

        test('[API-CLONE-005] Boundary: non-existent and malformed order UUIDs on clone return 400/404 without 500', async () => {
            const ordersApi = new OrdersApi();

            const missingRes = await ordersApi.cloneOrderRaw(NON_EXISTENT_ORDER_ID, 'crm');
            expect(missingRes.status).toBe(404);
            assertNoServerInfoLeak(missingRes.data);

            const malformedRes = await ordersApi.cloneOrderRaw('not-a-uuid', 'crm');
            expect([400, 404]).toContain(malformedRes.status);
            assertNoServerInfoLeak(malformedRes.data);
        });
    }
);
