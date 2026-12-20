import { expect } from '@playwright/test';
import { requireDsbBillingApiEnv } from '@config/env.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { DashboardApi } from '@shared/api/dsb/dashboardApi.js';
import { dashboardPendingPageSchema } from '@shared/api/dsb/schemas/dashboard.schema.js';

export function createDashboardApi(): DashboardApi {
    const env = requireDsbBillingApiEnv();
    return new DashboardApi({
        baseUrl: env.apiUrl,
        adminEmail: env.adminEmail,
        adminPassword: env.adminPassword,
    });
}

export function assertPendingBvaOrFuzz200Body(
    label: string,
    body: Record<string, unknown>,
    status: number,
    data: unknown,
    baselineCount: number
): void {
    if (status !== 200) return;
    const parsed = assertSchema(dashboardPendingPageSchema, data, `POST /pending/ (${label})`);
    if (label.includes('unknown client UUID')) {
        expect(parsed.count).toBe(0);
        expect(parsed.results).toHaveLength(0);
    }
    if (label.includes('oversized limit')) {
        expect(parsed.results.length).toBeLessThanOrEqual(1000);
    }
    if ('search' in body) {
        // BE /pending/ currently ignores `search` (returns tenant-scoped baseline); verify SQLi/XSS never dumps extra rows.
        expect(
            parsed.count,
            `OWASP API8: search fuzz "${label}" must not bypass tenant scope or return more rows than baseline`
        ).toBeLessThanOrEqual(baselineCount);
    }
}
