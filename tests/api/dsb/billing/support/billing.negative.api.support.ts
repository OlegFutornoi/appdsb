import { expect } from '@playwright/test';
import { billingSnapshotListResponseSchema } from '@shared/api/dsb/schemas/billing.schema.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

export const NON_EXISTENT_UUID = '00000000-0000-4000-8000-000000000000';

export function assertSafeNegativePaginationResponse(status: number, data: unknown): void {
    expect([200, 400, 422], `Unexpected status ${status} on negative pagination`).toContain(status);
    if (status === 200) {
        assertSchema(
            billingSnapshotListResponseSchema,
            data,
            'GET /v1/tenants/billing/snapshots/ (negative pagination)'
        );
    }
    assertNoServerInfoLeak(data);
}
