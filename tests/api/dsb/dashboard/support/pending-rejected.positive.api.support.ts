import { expect } from '@playwright/test';
import { requireDsbBillingApiEnv } from '@config/env.js';
import { DashboardApi } from '@shared/api/dsb/dashboardApi.js';
import type { DashboardPendingRejectedBy } from '@shared/api/dsb/schemas/dashboard.schema.js';
import { FORBIDDEN_REJECTED_BY_KEYS } from '@shared/helpers/dashboardPendingCases.js';

export function createDashboardApi(): DashboardApi {
    const env = requireDsbBillingApiEnv();
    return new DashboardApi({
        baseUrl: env.apiUrl,
        adminEmail: env.adminEmail,
        adminPassword: env.adminPassword,
    });
}

export function getWideDashboardPeriod(): { date_from: string; date_to: string } {
    const now = new Date();
    const from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const to = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const fmt = (d: Date): string => d.toISOString().slice(0, 10);
    return { date_from: fmt(from), date_to: fmt(to) };
}

export function assertNoPiiLeakInRejectedBy(rejectedBy: DashboardPendingRejectedBy | null): void {
    if (!rejectedBy) return;
    for (const forbiddenKey of FORBIDDEN_REJECTED_BY_KEYS) {
        expect(
            Object.prototype.hasOwnProperty.call(rejectedBy, forbiddenKey),
            `rejected_by must NOT expose forbidden key "${forbiddenKey}"`
        ).toBe(false);
    }
    expect(Object.keys(rejectedBy).sort()).toEqual(['full_name', 'position', 'reason', 'rejected_at']);
}
