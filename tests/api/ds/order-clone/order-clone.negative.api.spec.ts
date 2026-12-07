import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined, type CrmOrderDetail } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

const NON_EXISTENT_ORDER_ID = '00000000-0000-4000-8000-000000000000';

function registerSafetyNetCloneCleanup(
    ordersApi: OrdersApi,
    resStatus: number,
    resData: unknown,
    cleanup: CleanupRegistry,
    label: string
): void {
    if (resStatus !== 200 && resStatus !== 201) return;
    const clonedId =
        resData &&
        typeof resData === 'object' &&
        'id' in resData &&
        typeof (resData as { id?: unknown }).id === 'string'
            ? (resData as { id: string }).id
            : undefined;
    if (clonedId) {
        cleanup.register(`safety-net cleanup ${label} clone ${clonedId}`, async () => {
            await ordersApi.cleanupOrderAsCrm(clonedId);
        });
    }
}

function extractCategoryId(order: CrmOrderDetail): string {
    if (typeof order.category === 'string') return order.category;
    return requireDefined(order.category?.id, `Order ${order.id} missing category id`);
}

async function verifyMassAssignmentIgnoredOrRejected(
    ordersApi: OrdersApi,
    original: CrmOrderDetail,
    resStatus: number,
    resData: unknown,
    cleanup: CleanupRegistry
): Promise<void> {
    assertNoServerInfoLeak(resData);
    expect([200, 201, 400, 422], `Unexpected status ${resStatus} on mass-assignment clone probe`).toContain(resStatus);
    if (resStatus !== 200 && resStatus !== 201) {
        return;
    }
    const clonedId =
        resData &&
        typeof resData === 'object' &&
        'id' in resData &&
        typeof (resData as { id?: unknown }).id === 'string'
            ? (resData as { id: string }).id
            : undefined;
    const validClonedId = requireDefined(clonedId, 'Clone 2xx response must include cloned order id');
    cleanup.register(`cleanup mass-assignment clone ${validClonedId}`, async () => {
        await ordersApi.cleanupOrderAsCrm(validClonedId);
    });

    const clonedDetail = await ordersApi.getCrmOrderDetail(validClonedId);
    expect(original.hourly_rate, 'Source order must have non-empty hourly_rate before comparison').toBeTruthy();
    expect(clonedDetail.is_open, 'Injected is_open=false must NOT override cloned order is_open=true').toBe(true);
    expect(clonedDetail.name, 'Injected name must NOT override cloned order name').toBe(original.name);
    expect(clonedDetail.hourly_rate, 'Injected hourly_rate must NOT override cloned order hourly_rate').toBe(
        original.hourly_rate
    );
    expect(clonedDetail.status, 'Injected status=active must NOT bypass initial clone status').not.toBe('active');
}

test.describe(
    'DS Order Clone API (Negative & Security) — https://redmine.eco-n-tech.co.uk/issues/23572',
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
        test('[API-CLONE-003] Unauthenticated and malformed JWT POST /v1/orders/order/{id}/clone/ return 401 without server info leak', async () => {
            const ordersApi = new OrdersApi();
            const [noAuthRes, malformedJwtRes] = await Promise.all([
                ordersApi.cloneOrderRaw(NON_EXISTENT_ORDER_ID, 'none'),
                ordersApi.cloneOrderRaw(NON_EXISTENT_ORDER_ID, { token: 'invalid.jwt.token' }),
            ]);

            expect(noAuthRes.status).toBe(401);
            assertNoServerInfoLeak(noAuthRes.data);

            expect(malformedJwtRes.status).toBe(401);
            assertNoServerInfoLeak(malformedJwtRes.data);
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
                registerSafetyNetCloneCleanup(
                    ordersApi,
                    contractorRes.status,
                    contractorRes.data,
                    cleanup,
                    'contractor'
                );
                expect([401, 403]).toContain(contractorRes.status);
                assertNoServerInfoLeak(contractorRes.data);

                const hrRes = await ordersApi.cloneOrderRaw(targetOrderId, 'hr');
                registerSafetyNetCloneCleanup(ordersApi, hrRes.status, hrRes.data, cleanup, 'hr');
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

test.describe(
    'DS Order Clone API (Security — Mass Assignment, Non-Prod) — https://redmine.eco-n-tech.co.uk/issues/23572',
    {
        tag: [
            '@ds_api', // product
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-CLONE-007] OWASP API3: Mass Assignment body overrides (is_open, status, hourly_rate, name) are ignored or rejected on clone', async () => {
            test.setTimeout(60_000);
            const cleanup = new CleanupRegistry();
            const ordersApi = new OrdersApi();

            try {
                const baseline = await ordersApi.listCrmOrders({ limit: 20 });
                const catSource = requireDefined(
                    baseline.find((o) => typeof o.category === 'string' || Boolean(o.category?.id)),
                    'Need at least 1 existing CRM order with a valid category'
                );
                const categoryId = extractCategoryId(catSource);

                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId,
                    categoryName: `AqaMassAssign-${Date.now()}`,
                    testId: `API-CLONE-007-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 120, durationHours: 4 },
                    extraPayloadFields: { is_open: true },
                });
                cleanup.register(`cleanup source order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });

                const originalCrm = await ordersApi.getCrmOrderDetail(order.id);
                expect(originalCrm.is_open).toBe(true);

                const res = await ordersApi.cloneOrderRaw(order.id, 'crm', {
                    is_open: false,
                    status: 'active',
                    hourly_rate: 1,
                    name: 'AQA_MASS_ASSIGNMENT_OVERRIDE',
                });
                expect([200, 201, 400, 422]).toContain(res.status);
                await verifyMassAssignmentIgnoredOrRejected(ordersApi, originalCrm, res.status, res.data, cleanup);
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
