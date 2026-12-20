import { expect } from '@playwright/test';
import { requireDsbBillingApiEnv } from '@config/env.js';
import type { ShiftTimingConfig } from '@config/shiftTestConfig.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { DashboardApi } from '@shared/api/dsb/dashboardApi.js';
import type { MatchedStoreCategory } from '@shared/api/dsb/tenantsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { pollUntil } from '@shared/helpers/polling.js';

export interface WorkedSnapshot {
    withWorked: number;
    withRated: number;
    workedNotRated: number;
    agreedAssignments: number;
}

export function createDashboardApi(): DashboardApi {
    const env = requireDsbBillingApiEnv();
    return new DashboardApi({
        baseUrl: env.apiUrl,
        adminEmail: env.adminEmail,
        adminPassword: env.adminPassword,
    });
}

export async function getWorkedSnapshot(
    api: DashboardApi,
    filter: { date_from: string; date_to: string; client: string[] }
): Promise<WorkedSnapshot> {
    const overview = await api.getOverview(filter);
    expect(overview.funnel.leaks, 'Overview funnel.leaks must be present').toBeDefined();
    expect(overview.kpis?.worked, 'Overview kpis.worked must be present').toBeDefined();
    expect(
        overview.funnel.with_worked,
        'Invariant violated: funnel.with_worked must be >= funnel.with_rated'
    ).toBeGreaterThanOrEqual(overview.funnel.with_rated);
    expect(
        overview.funnel.leaks!.worked_not_rated,
        'Invariant violated: leaks.worked_not_rated must equal with_worked - with_rated'
    ).toBe(overview.funnel.with_worked - overview.funnel.with_rated);

    return {
        withWorked: overview.funnel.with_worked,
        withRated: overview.funnel.with_rated,
        workedNotRated: overview.funnel.leaks!.worked_not_rated,
        agreedAssignments: overview.kpis!.worked.agreed_assignments,
    };
}

export async function createTwoContractorAssignedShift(
    ordersApi: OrdersApi,
    sharedCategory: MatchedStoreCategory | undefined,
    shiftCfg: ShiftTimingConfig,
    cleanup: CleanupRegistry,
    shiftsApi: ShiftsApi,
    contractor1Token: string,
    contractor2Token: string,
    contractor1Id: string,
    contractor2Id: string,
    testId: string
): Promise<{ c1CsId: string; c2CsId: string }> {
    const { order, shiftId } = await ordersApi.createVacancyAsHr({
        categoryId: sharedCategory!.id,
        categoryName: sharedCategory!.name,
        testId,
        hourlyRate: sharedCategory!.hourlyRate,
        amount: 2,
        omitAddresses: true,
        timingOverrides: shiftCfg,
        trackOrder: true,
    });
    cleanup.register(`Cleanup DSB Order (${order.id})`, async () => {
        await ordersApi.cleanupOrderAsCrm(order.id);
    });

    const visible = await pollUntil(
        async () => {
            const [v1, v2] = await Promise.all([
                shiftsApi.isOrderVisibleInOpenFeed(contractor1Token, order.id),
                shiftsApi.isOrderVisibleInOpenFeed(contractor2Token, order.id),
            ]);
            return v1 && v2 ? true : null;
        },
        { timeoutMs: 20_000, intervalMs: 1500, description: `Order ${order.id} visible to C1 & C2` }
    );
    expect(visible).toBe(true);

    const [c1CsId, c2CsId] = await Promise.all([
        shiftsApi.applyToShiftAsContractor(contractor1Token, shiftId, order.id),
        shiftsApi.applyToShiftAsContractor(contractor2Token, shiftId, order.id),
    ]);
    await Promise.all([
        shiftsApi.resolveSecurityCheckIfNeeded(contractor1Token, c1CsId),
        shiftsApi.resolveSecurityCheckIfNeeded(contractor2Token, c2CsId),
    ]);
    await Promise.all([
        shiftsApi.assignContractorShiftAsHr(contractor1Id, c1CsId),
        shiftsApi.assignContractorShiftAsHr(contractor2Id, c2CsId),
    ]);
    return { c1CsId, c2CsId };
}
