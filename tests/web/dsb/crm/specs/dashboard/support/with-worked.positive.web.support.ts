import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { dashboardOverviewSchema, type DashboardOverview } from '@shared/api/dsb/schemas/dashboard.schema.js';
import { DashboardPage } from '@tests/web/dsb/crm/pages/DashboardPage.js';

export function waitForDashboardOverviewResponse(page: DashboardPage['page']): Promise<DashboardOverview> {
    return page
        .waitForResponse(
            (res) =>
                res.url().endsWith('/api/v1/tenants/dashboard/') &&
                res.request().method() === 'POST' &&
                res.status() === 200,
            { timeout: 20_000 }
        )
        .then(async (res) =>
            assertSchema(dashboardOverviewSchema, await res.json(), 'POST /api/v1/tenants/dashboard/')
        );
}
