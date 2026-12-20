import { requireDsbBillingApiEnv } from '@config/env.js';
import { DashboardApi } from '@shared/api/dsb/dashboardApi.js';

export function createDashboardApi(): DashboardApi {
    const env = requireDsbBillingApiEnv();
    return new DashboardApi({
        baseUrl: env.apiUrl,
        adminEmail: env.adminEmail,
        adminPassword: env.adminPassword,
    });
}
