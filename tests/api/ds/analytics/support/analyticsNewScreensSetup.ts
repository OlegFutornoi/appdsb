import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { buildKyivShiftOrderTime } from '@shared/helpers/securityCheckCases.js';

export interface JdpSecurityContext {
    readonly companyId: string;
    readonly categoryId: string;
    readonly categoryName: string;
    readonly ordersApi: OrdersApi;
    readonly securityApi: CompanySecurityApi;
    readonly runTag: string;
}

export function requireAnalyticsNewScreensApiUrl(): string {
    const env = getEnv();
    if (!env.ADMIN_API_URL) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return env.ADMIN_API_URL;
}

/**
 * Snapshots company security settings (restored via `cleanup`) and resolves a leaf category
 * so `session_jdp` bit-32 tests can toggle company security state cleanly per phase.
 */
export async function prepareJdpSecurityContext(cleanup: CleanupRegistry): Promise<JdpSecurityContext> {
    const apiUrl = requireAnalyticsNewScreensApiUrl();
    const ordersApi = new OrdersApi(apiUrl);
    const securityApi = new CompanySecurityApi(apiUrl);
    const contractorsApi = new ContractorsApi(apiUrl);

    const hrProfile = await ordersApi.getHrProfile();
    const companyId = hrProfile.company.id;
    const snapshot = await securityApi.snapshotCompanySecurity(companyId);

    cleanup.register(`restore company security settings (${companyId})`, async () => {
        await securityApi.restoreCompanySecurity(companyId, snapshot);
    });

    const categories = await contractorsApi.getRandomLeafCategories(1);
    const category = requireDefined(categories[0], 'Expected at least 1 leaf category for #23713 setup');

    return {
        companyId,
        categoryId: category.id,
        categoryName: category.name,
        ordersApi,
        securityApi,
        runTag: `${Date.now()}`,
    };
}

/**
 * Creates and activates a single-shift order at `offsetHours` from now (Kyiv time),
 * registering CRM cleanup in `cleanup`.
 */
export async function createActiveOrderAtOffset(
    ctx: JdpSecurityContext,
    cleanup: CleanupRegistry,
    label: string,
    offsetHours: number
): Promise<string> {
    const window = buildKyivShiftOrderTime(offsetHours);
    const { order } = await ctx.ordersApi.createVacancyAsHr({
        categoryId: ctx.categoryId,
        categoryName: ctx.categoryName,
        testId: `API-ANALYTICS-021-${label}-${ctx.runTag}`,
        explicitSchedule: {
            dateStr: window.dateStr,
            startTime: window.startTime,
            endTime: window.endTime,
        },
    });
    cleanup.register(`cleanup ${label} order (${order.id})`, async () => {
        await ctx.ordersApi.cleanupOrderAsCrm(order.id);
    });
    await ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
    return order.id;
}
