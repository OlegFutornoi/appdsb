import { expect } from '@playwright/test';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { extractCreatedOrderId } from '@shared/helpers/orderLunchCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

export function registerSafetyNetOrderCleanup(
    ordersApi: OrdersApi,
    status: number,
    data: unknown,
    cleanup: CleanupRegistry,
    label: string
): void {
    if (status !== 200 && status !== 201) return;
    const orderId = extractCreatedOrderId(data);
    if (orderId) {
        cleanup.register(`safety-net cleanup ${label} order ${orderId}`, async () => {
            await ordersApi.cleanupOrderAsCrm(orderId);
        });
    }
}

export async function verifyLunchMassAssignmentIgnoredOrRejected(
    ordersApi: OrdersApi,
    resStatus: number,
    resData: unknown,
    cleanup: CleanupRegistry,
    label: string
): Promise<void> {
    registerSafetyNetOrderCleanup(ordersApi, resStatus, resData, cleanup, label);
    assertNoServerInfoLeak(resData);
    expect([200, 201, 400, 422], `Mass assignment "${label}" returned unexpected ${resStatus}`).toContain(resStatus);

    if (resStatus !== 200 && resStatus !== 201) {
        return;
    }
    const createdId = requireDefined(
        extractCreatedOrderId(resData),
        `2xx response for "${label}" must include order id`
    );
    const detail = await ordersApi.getOrderAsHr(createdId);
    expect(detail.status, `Mass assignment "${label}" must NOT bypass moderation`).not.toBe('active');
}

export async function resolveTestCategory(contractorsApi: ContractorsApi): Promise<{ id: string; name: string }> {
    const categories = await contractorsApi.getLeafCategories();
    const first = requireDefined(categories[0], 'Expected at least 1 leaf category for order-lunch negative tests');
    return { id: first.id, name: first.name };
}
