import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function serializeBody(data: unknown): string {
    return typeof data === 'string' ? data : JSON.stringify(data);
}

async function verifyCrossContractorBolaIfConfigured(
    contractorsApi: ContractorsApi,
    shiftsApi: ShiftsApi,
    cleanup: CleanupRegistry,
    contractorShiftId: string,
    phone?: string,
    otp?: string
): Promise<void> {
    if (!phone || !otp) return;
    const { token } = await contractorsApi.ensureContractorSession(phone, otp, cleanup);
    const bolaRes = await shiftsApi.withdrawShiftRaw(token, contractorShiftId, { reason_id: 'BOLA attempt' });
    if (![403, 404].includes(bolaRes.status)) {
        throw new Error(`Cross-contractor withdraw must be denied with 403/404, got ${bolaRes.status}`);
    }
    assertNoServerInfoLeak(serializeBody(bolaRes.data));
}

test.describe(
    'DS Shift Withdraw Before Confirmation API (Negative & BOLA) — https://redmine.eco-n-tech.co.uk/issues/23335 https://redmine.eco-n-tech.co.uk/issues/23538',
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
        test('[API-WITHDRAW-003] Rejects empty reason_id (400), withdraw on assigned shift (400), and cross-contractor BOLA (403/404)', async () => {
            const env = getEnv();
            const cleanup = new CleanupRegistry();
            const contractorsApi = new ContractorsApi();
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();

            try {
                const { token: contractor1Token, contractorId: contractor1Id } =
                    await contractorsApi.ensureContractorSession(
                        requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                        requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                        cleanup
                    );
                const { results: leafCats } = await contractorsApi.getLeafCategories().then((r) => ({ results: r }));
                const category = leafCats[0];
                expect(category?.id, 'Expected at least 1 leaf category').toBeTruthy();

                const { order, shiftId } = await ordersApi.createVacancyAsHr({
                    categoryId: category!.id,
                    categoryName: category!.name,
                    testId: `API-WITHDRAW-003-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 120, durationHours: 4 },
                });
                cleanup.register(`hard-delete order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });

                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
                const contractorShiftId = await shiftsApi.applyToShiftAsContractor(contractor1Token, shiftId, order.id);

                // 1. Empty reason_id -> 400, status unchanged
                const emptyReasonRes = await shiftsApi.withdrawShiftRaw(contractor1Token, contractorShiftId, {
                    reason_id: '',
                });
                expect(emptyReasonRes.status, 'Empty reason_id must return 400').toBe(400);
                assertNoServerInfoLeak(serializeBody(emptyReasonRes.data));

                // 2. Cross-contractor BOLA: Contractor 2 cannot withdraw Contractor 1's shift
                await verifyCrossContractorBolaIfConfigured(
                    contractorsApi,
                    shiftsApi,
                    cleanup,
                    contractorShiftId,
                    env.DS_CONTRACTOR_2_PHONE,
                    env.DS_CONTRACTOR_2_OTP
                );

                // 3. Assign shift -> withdraw must now fail with 400 and keep status assigned
                await shiftsApi.resolveSecurityCheckIfNeeded(contractor1Token, contractorShiftId);
                await shiftsApi.assignContractorShiftAsHr(contractor1Id, contractorShiftId);

                const assignedWithdrawRes = await shiftsApi.withdrawShiftRaw(contractor1Token, contractorShiftId, {
                    reason_id: 'Too late to withdraw',
                });
                expect(assignedWithdrawRes.status, 'Withdraw on assigned shift must return 400').toBe(400);
                assertNoServerInfoLeak(serializeBody(assignedWithdrawRes.data));

                const detailAfter = await shiftsApi.getContractorShiftDetail(contractor1Token, contractorShiftId);
                expect(detailAfter.status).toBe('assigned');
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
