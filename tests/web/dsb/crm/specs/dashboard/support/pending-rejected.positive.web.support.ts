import { expect } from '@playwright/test';
import { type PendingUiVariantCase } from '@shared/helpers/dashboardPendingCases.js';
import { type PendingTableRow } from '@tests/web/dsb/crm/pages/DashboardPage.js';

export function assertPendingRowMatchesVariant(row: PendingTableRow, variant: PendingUiVariantCase): void {
    for (const fragment of variant.expectedStatusFragments) {
        expect(
            row.status,
            `Expected "${fragment}" in «Статус» cell for ${variant.label} (got "${row.status}")`
        ).toContain(fragment);
    }
    expect(row.user, `Unexpected «Користувач» cell for ${variant.label}`).toBe(variant.expectedUserText);
    expect(row.reason, `Unexpected «Причина відміни» cell for ${variant.label}`).toBe(variant.expectedReasonText);
}
