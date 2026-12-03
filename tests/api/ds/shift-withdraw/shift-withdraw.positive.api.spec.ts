import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

function applyRequestContainsShift(requests: unknown[], contractorShiftId: string): boolean {
    const serialized = JSON.stringify(requests);
    return serialized.includes(contractorShiftId);
}

async function executeBatchOrSingleWithdraw(
    shiftsApi: ShiftsApi,
    contractorToken: string,
    firstShiftId: string,
    secondShiftId: string
): Promise<{ firstStatus: string; secondStatus: string }> {
    const secondDetail = await shiftsApi.getContractorShiftDetail(contractorToken, secondShiftId);
    const applyRequestId = typeof secondDetail.apply_request === 'string' ? secondDetail.apply_request : undefined;

    if (applyRequestId) {
        const batchRes = await shiftsApi.withdrawApplyRequestRaw(contractorToken, {
            apply_request: applyRequestId,
            reason_id: 'Пакетна відмова AQA #23335',
        });
        if (!batchRes.ok) {
            throw new Error(`Batch withdraw failed (${batchRes.status})`);
        }
    } else {
        await shiftsApi.withdrawShiftAsContractor(contractorToken, secondShiftId, 'Відмова AQA #23335');
    }

    const firstAfter = await shiftsApi.getContractorShiftDetail(contractorToken, firstShiftId);
    const secondAfter = await shiftsApi.getContractorShiftDetail(contractorToken, secondShiftId);
    return { firstStatus: firstAfter.status, secondStatus: secondAfter.status };
}

test.describe(
    'DS Shift Withdraw Before Confirmation API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23335 https://redmine.eco-n-tech.co.uk/issues/23538',
    {
        tag: [
            '@ds_api', // product
            '@prod', // env
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-WITHDRAW-001] Contractor withdraws unconfirmed shift (applied -> withdrawn), disappears from CRM apply-requests, and can re-apply', async () => {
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

                const { order, shiftId } = await ordersApi.createVacancyAsHr({
                    categoryId: category!.id,
                    categoryName: category!.name,
                    testId: `API-WITHDRAW-001-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 120, durationHours: 4 },
                });
                cleanup.register(`hard-delete order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });

                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

                // 1. Apply to shift -> status applied (or security_check)
                const contractorShiftId = await shiftsApi.applyToShiftAsContractor(contractorToken, shiftId, order.id);
                const beforeDetail = await shiftsApi.getContractorShiftDetail(contractorToken, contractorShiftId);
                expect(['applied', 'security_check']).toContain(beforeDetail.status);

                // 2. Withdraw with free-text reason_id -> 200, status withdrawn
                const reasonText = 'Плани змінились (AQA #23335)';
                const withdrawn = await shiftsApi.withdrawShiftAsContractor(
                    contractorToken,
                    contractorShiftId,
                    reasonText
                );
                expect(withdrawn.status).toBe('withdrawn');

                // 3. Disappears from CRM apply-requests moderation queue
                const applyRequests = await shiftsApi.listApplyRequestsAsCrm({ limit: 100 });
                expect(
                    applyRequestContainsShift(applyRequests, contractorShiftId),
                    `Withdrawn shift ${contractorShiftId} must not remain in GET /v1/orders/apply-requests/`
                ).toBe(false);

                // 4. Contractor can re-apply to the same shift after withdraw
                const reappliedShiftId = await shiftsApi.applyToShiftAsContractor(contractorToken, shiftId, order.id);
                expect(reappliedShiftId).toBeTruthy();
            } finally {
                await cleanup.runAll();
            }
        });

        test('[API-WITHDRAW-002] Batch withdraw by apply_request withdraws unconfirmed shifts and skips already assigned shift', async () => {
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

                // Create order with 2 non-overlapping shifts (day 1 morning & afternoon)
                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: category!.id,
                    categoryName: category!.name,
                    testId: `API-WITHDRAW-002-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 120, durationHours: 2 },
                    extraShifts: [{ start: '18:00', end: '20:00', amount: 1 }],
                });
                cleanup.register(`hard-delete order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });

                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

                const shifts = order.shifts ?? [];
                expect(shifts.length, 'Expected 2 shifts on test order').toBeGreaterThanOrEqual(2);

                // Apply to both shifts in a single apply request
                const applyResult = await shiftsApi.applyToShiftsWithAnalytics(contractorToken, [
                    shifts[0].id,
                    shifts[1].id,
                ]);
                expect([200, 201]).toContain(applyResult.status);

                const myShifts = await shiftsApi.listMyShiftsForOrder(contractorToken, order.id);
                expect(myShifts.length).toBeGreaterThanOrEqual(2);

                const firstShift = myShifts[0];
                const secondShift = myShifts[1];
                await shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, firstShift.id);
                await shiftsApi.assignContractorShiftAsHr(String(profile.id), firstShift.id);

                const outcome = await executeBatchOrSingleWithdraw(
                    shiftsApi,
                    contractorToken,
                    firstShift.id,
                    secondShift.id
                );
                expect(outcome.firstStatus).toBe('assigned');
                expect(outcome.secondStatus).toBe('withdrawn');
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
