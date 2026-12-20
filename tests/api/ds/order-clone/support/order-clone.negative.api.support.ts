import { expect } from '@playwright/test';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined, type CrmOrderDetail } from '@shared/api/common/schemas/order.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

export const NON_EXISTENT_ORDER_ID = '00000000-0000-4000-8000-000000000000';

export function registerSafetyNetCloneCleanup(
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

export function extractCategoryId(order: CrmOrderDetail): string {
    if (typeof order.category === 'string') return order.category;
    return requireDefined(order.category?.id, `Order ${order.id} missing category id`);
}

export async function verifyMassAssignmentIgnoredOrRejected(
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
