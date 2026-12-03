import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function serializeBody(data: unknown): string {
    return typeof data === 'string' ? data : JSON.stringify(data);
}

test.describe(
    'DS CRM Logic V22 — 50% Tolerance Violation & Occupied Shift Removal (Negative & Boundary) — https://redmine.eco-n-tech.co.uk/issues/23352 https://redmine.eco-n-tech.co.uk/issues/23538',
    {
        tag: [
            '@ds_api', // product
            '@prod', // env
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@boundary', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-CRMLOGIC-005] Rejects >50% time adjustment (07:00:00 on 4h shift) with 400 citing 50% (not 20%) and allows removing an occupied shift', async () => {
            const env = getEnv();
            const cleanup = new CleanupRegistry();
            const authApi = new ToworkAuthApi();
            const contractorsApi = new ContractorsApi();
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();

            try {
                const { token: contractorToken } = await contractorsApi.ensureContractorSession(
                    requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                    requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                    cleanup
                );
                const profile = await authApi.getContractorProfile(contractorToken);
                const category = profile.categories?.[0];
                expect(category?.id, 'Contractor 1 must have at least 1 category').toBeTruthy();

                // 1. 4h shift approved with 07:00:00 (+75% > 50%) -> 400 mentioning 50%, never legacy 20%
                const { order: tolOrder, shiftId: tolShiftId } = await ordersApi.createVacancyAsHr({
                    categoryId: category!.id,
                    categoryName: category!.name,
                    testId: `API-CRMLOGIC-005A-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 1, durationHours: 4 },
                });
                cleanup.register(`hard-delete tolerance order ${tolOrder.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(tolOrder.id);
                });

                await ordersApi.changeOrderStatusAsCrm(tolOrder.id, 'active', true);
                const csId = await shiftsApi.applyToShiftAsContractor(contractorToken, tolShiftId, tolOrder.id);
                await shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, csId);
                await shiftsApi.assignContractorShiftAsHr(String(profile.id), csId);

                const nowMs = Date.now();
                await ordersApi.updateShiftTimesAsCrm(
                    tolOrder.id,
                    tolShiftId,
                    new Date(nowMs - 5 * 60_000).toISOString(),
                    new Date(nowMs + 235 * 60_000).toISOString()
                );

                await shiftsApi.transitShiftAsContractor(contractorToken, csId, 'start');
                await shiftsApi.transitShiftAsContractor(contractorToken, csId, 'stop');
                await shiftsApi.transitShiftAsContractor(contractorToken, csId, 'report');

                const overLimitRes = await shiftsApi.confirmShiftAsHrRaw(csId, 'agreed', '07:00:00');
                const overLimitText = serializeBody(overLimitRes.data);
                expect(overLimitRes.status, 'Approving 07:00:00 on a 4h shift (+75%) must return 400').toBe(400);
                expect(overLimitText, 'Error message must reference 50% limit').toContain('50%');
                expect(overLimitText, 'Error message must NOT reference legacy 20% limit').not.toContain('20%');
                assertNoServerInfoLeak(overLimitText);

                // 2. Removing an occupied shift via CRM DELETE succeeds (V22 lifts legacy blocker)
                const { order: delOrder } = await ordersApi.createVacancyAsHr({
                    categoryId: category!.id,
                    categoryName: category!.name,
                    testId: `API-CRMLOGIC-005B-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 120, durationHours: 2 },
                    extraShifts: [{ start: '18:00', end: '20:00', amount: 1 }],
                });
                cleanup.register(`hard-delete shift-removal order ${delOrder.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(delOrder.id);
                });

                await ordersApi.changeOrderStatusAsCrm(delOrder.id, 'active', true);
                const occupiedShiftId = delOrder.shifts?.[0]?.id;
                expect(occupiedShiftId).toBeTruthy();

                const occCsId = await shiftsApi.applyToShiftAsContractor(
                    contractorToken,
                    occupiedShiftId!,
                    delOrder.id
                );
                await shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, occCsId);
                await shiftsApi.assignContractorShiftAsHr(String(profile.id), occCsId);

                const deleteRes = await ordersApi.deleteShiftAsCrm(delOrder.id, occupiedShiftId!);
                const deleteText = serializeBody(deleteRes.data);
                expect(
                    [200, 204],
                    `Deleting an occupied shift via CRM must succeed (200/204), got HTTP ${deleteRes.status}: ${deleteText.slice(0, 300)}`
                ).toContain(deleteRes.status);
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
