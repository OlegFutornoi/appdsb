import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import {
    crmApplyRequestsListSchema,
    type CrmApplyRequestGroup,
    type CrmApplyRequestShift,
} from '@shared/api/common/schemas/shift.schema.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

function futureDateStr(daysAhead: number): string {
    return new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);
}

function findGroupByOrderId(groups: CrmApplyRequestGroup[], orderId: string): CrmApplyRequestGroup | undefined {
    return groups.find((g) => g.order.id === orderId);
}

function assertWithdrawnAtKeyAbsent(shifts: CrmApplyRequestShift[], context: string): void {
    for (const shift of shifts) {
        expect(
            Object.prototype.hasOwnProperty.call(shift, 'withdrawn_at'),
            `${context}: withdrawn_at must be absent`
        ).toBe(false);
    }
}

test.describe(
    'DS CRM Withdrawn Apply Requests API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23571',
    {
        tag: [
            '@ds_crm_api', // product
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 90_000 });

        test('[API-WITHDRAW-004] include_withdrawn flag matrix (1/true/True vs 0/false/FALSE/yes/empty) and withdrawn_at contract semantics', async () => {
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
                const category = requireDefined(profile.categories?.[0], 'Contractor 1 must have at least 1 category');

                // 1. Seed full-withdraw order (2 shifts in 1 apply_request)
                const { order: fullOrder } = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `API-WITHDRAW-004-FULL-${Date.now()}`,
                    explicitSchedule: { dateStr: futureDateStr(3), startTime: '08:00', endTime: '11:00' },
                    extraShifts: [{ start: '13:00', end: '16:00', amount: 1 }],
                });
                cleanup.register(`cleanup full order ${fullOrder.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(fullOrder.id);
                });
                await ordersApi.changeOrderStatusAsCrm(fullOrder.id, 'active', true);

                const fullShiftIds = (fullOrder.shifts ?? []).map((s) => s.id);
                expect(fullShiftIds.length).toBeGreaterThanOrEqual(2);
                await shiftsApi.applyToShiftsWithAnalytics(contractorToken, fullShiftIds);
                const fullMyShifts = await shiftsApi.listMyShiftsForOrder(contractorToken, fullOrder.id);
                for (const cs of fullMyShifts) {
                    await shiftsApi.withdrawShiftAsContractor(contractorToken, cs.id, 'AQA #23571 full withdraw');
                }

                // 2. Seed partial-withdraw order (3 shifts in 1 apply_request, withdraw 1)
                const { order: partialOrder } = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `API-WITHDRAW-004-PART-${Date.now()}`,
                    explicitSchedule: { dateStr: futureDateStr(4), startTime: '08:00', endTime: '10:00' },
                    extraShifts: [
                        { start: '11:00', end: '13:00', amount: 1 },
                        { start: '14:00', end: '16:00', amount: 1 },
                    ],
                });
                cleanup.register(`cleanup partial order ${partialOrder.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(partialOrder.id);
                });
                await ordersApi.changeOrderStatusAsCrm(partialOrder.id, 'active', true);

                const partialShiftIds = (partialOrder.shifts ?? []).map((s) => s.id);
                expect(partialShiftIds.length).toBeGreaterThanOrEqual(3);
                await shiftsApi.applyToShiftsWithAnalytics(contractorToken, partialShiftIds);
                const partialMyShifts = await shiftsApi.listMyShiftsForOrder(contractorToken, partialOrder.id);
                const withdrawnShiftId = partialMyShifts[0].id;
                await shiftsApi.withdrawShiftAsContractor(contractorToken, withdrawnShiftId, 'AQA #23571 partial');

                // 3. Default request (no flag): no withdrawn shifts and no withdrawn_at key
                const defaultGroups = await shiftsApi.listApplyRequestsTypedAsCrm();
                expect(findGroupByOrderId(defaultGroups, fullOrder.id)).toBeUndefined();
                const partialDefault = requireDefined(
                    findGroupByOrderId(defaultGroups, partialOrder.id),
                    'Partial order must appear in default apply-requests'
                );
                expect(partialDefault.contractor_shifts).toHaveLength(2);
                assertWithdrawnAtKeyAbsent(partialDefault.contractor_shifts, 'default GET apply-requests');

                // 4. Truthy flag values: 1, true, True
                for (const flagVal of ['1', 'true', 'True']) {
                    const groups = await shiftsApi.listApplyRequestsTypedAsCrm({ include_withdrawn: flagVal });
                    const fullGroup = requireDefined(
                        findGroupByOrderId(groups, fullOrder.id),
                        `Full order must appear for include_withdrawn=${flagVal}`
                    );
                    const partialGroup = requireDefined(
                        findGroupByOrderId(groups, partialOrder.id),
                        `Partial order must appear for include_withdrawn=${flagVal}`
                    );
                    expect(fullGroup.contractor_shifts).toHaveLength(2);
                    expect(partialGroup.contractor_shifts).toHaveLength(3);

                    for (const row of fullGroup.contractor_shifts) {
                        expect(row.status).toBe('withdrawn');
                        expect(typeof row.withdrawn_at).toBe('string');
                        expect(row.withdrawn_at!.length).toBeGreaterThan(0);
                    }

                    const withdrawnRow = requireDefined(
                        partialGroup.contractor_shifts.find((s) => s.id === withdrawnShiftId),
                        'Withdrawn shift must be present in partial group'
                    );
                    expect(withdrawnRow.status).toBe('withdrawn');
                    expect(typeof withdrawnRow.withdrawn_at).toBe('string');

                    const appliedRows = partialGroup.contractor_shifts.filter((s) => s.id !== withdrawnShiftId);
                    expect(appliedRows).toHaveLength(2);
                    for (const appliedRow of appliedRows) {
                        expect(Object.prototype.hasOwnProperty.call(appliedRow, 'withdrawn_at')).toBe(true);
                        expect(appliedRow.withdrawn_at).toBeNull();
                    }
                }

                // 5. Falsy / unsupported flag values: 0, false, FALSE, yes, ''
                for (const flagVal of ['0', 'false', 'FALSE', 'yes', '']) {
                    const rawRes = await shiftsApi.listApplyRequestsRaw({
                        auth: 'agent',
                        query: { include_withdrawn: flagVal },
                    });
                    expect(rawRes.status).toBe(200);
                    const groups = assertSchema(
                        crmApplyRequestsListSchema,
                        rawRes.data,
                        `GET apply-requests?include_withdrawn=${flagVal}`
                    );
                    expect(findGroupByOrderId(groups, fullOrder.id)).toBeUndefined();
                    const partialGroup = requireDefined(
                        findGroupByOrderId(groups, partialOrder.id),
                        `Partial order must stay visible for include_withdrawn=${flagVal}`
                    );
                    expect(partialGroup.contractor_shifts).toHaveLength(2);
                    assertWithdrawnAtKeyAbsent(partialGroup.contractor_shifts, `include_withdrawn=${flagVal}`);
                }
            } finally {
                await cleanup.runAll();
            }
        });

        test('[API-WITHDRAW-005] Full-withdraw card dismiss lifecycle: 200 hidden, idempotent repeat, status stays withdrawn, and re-apply creates new group', async () => {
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
                const category = requireDefined(profile.categories?.[0], 'Contractor 1 must have at least 1 category');

                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `API-WITHDRAW-005-${Date.now()}`,
                    explicitSchedule: { dateStr: futureDateStr(5), startTime: '08:00', endTime: '11:00' },
                    extraShifts: [{ start: '13:00', end: '16:00', amount: 1 }],
                });
                cleanup.register(`cleanup order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

                const shiftIds = (order.shifts ?? []).map((s) => s.id);
                await shiftsApi.applyToShiftsWithAnalytics(contractorToken, shiftIds);
                const myShifts = await shiftsApi.listMyShiftsForOrder(contractorToken, order.id);
                for (const cs of myShifts) {
                    await shiftsApi.withdrawShiftAsContractor(contractorToken, cs.id, 'AQA #23571 dismiss lifecycle');
                }

                const beforeGroups = await shiftsApi.listApplyRequestsTypedAsCrm({ include_withdrawn: '1' });
                const withdrawnGroup = requireDefined(
                    findGroupByOrderId(beforeGroups, order.id),
                    'Full-withdrawn order must appear before dismiss'
                );
                const applyRequestId = requireDefined(
                    withdrawnGroup.contractor_shifts[0]?.apply_request ?? undefined,
                    'Withdrawn shift must expose apply_request UUID'
                );

                // 1. Dismiss card -> 200 { apply_request, hidden: true }
                const dismissResult = await shiftsApi.dismissApplyRequestAsCrm(applyRequestId);
                expect(dismissResult.apply_request).toBe(applyRequestId);
                expect(dismissResult.hidden).toBe(true);

                // 2. Disappears from include_withdrawn=1
                const afterGroups = await shiftsApi.listApplyRequestsTypedAsCrm({ include_withdrawn: '1' });
                expect(findGroupByOrderId(afterGroups, order.id)).toBeUndefined();

                // 3. Repeat dismiss is idempotent -> 200
                const repeatResult = await shiftsApi.dismissApplyRequestAsCrm(applyRequestId);
                expect(repeatResult.apply_request).toBe(applyRequestId);
                expect(repeatResult.hidden).toBe(true);

                // 4. Underlying shifts stay in withdrawn status
                for (const cs of myShifts) {
                    const detail = await shiftsApi.getContractorShiftDetail(contractorToken, cs.id);
                    expect(detail.status).toBe('withdrawn');
                }

                // 5. Re-applying to shift creates a new apply_request visible as applied while old withdrawn stays hidden
                const reappliedShiftId = await shiftsApi.applyToShiftAsContractor(
                    contractorToken,
                    shiftIds[0],
                    order.id
                );
                const afterReapplyGroups = await shiftsApi.listApplyRequestsTypedAsCrm({ include_withdrawn: '1' });
                const orderGroups = afterReapplyGroups.filter((g) => g.order.id === order.id);
                expect(orderGroups).toHaveLength(1);
                expect(orderGroups[0].contractor_shifts.some((s) => s.id === reappliedShiftId)).toBe(true);
                expect(orderGroups[0].contractor_shifts.some((s) => s.id === myShifts[0].id)).toBe(false);
            } finally {
                await cleanup.runAll();
            }
        });

        test('[API-WITHDRAW-006] Partial-withdraw group stays intact and confirming remaining shifts leaves withdrawn shift untouched', async () => {
            const env = getEnv();
            const cleanup = new CleanupRegistry();
            const authApi = new ToworkAuthApi();
            const contractorsApi = new ContractorsApi();
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();

            try {
                const { token: contractorToken, contractorId } = await contractorsApi.ensureContractorSession(
                    requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                    requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                    cleanup
                );
                const profile = await authApi.getContractorProfile(contractorToken);
                const category = requireDefined(profile.categories?.[0], 'Contractor 1 must have at least 1 category');

                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `API-WITHDRAW-006-${Date.now()}`,
                    explicitSchedule: { dateStr: futureDateStr(6), startTime: '08:00', endTime: '10:00' },
                    extraShifts: [
                        { start: '11:00', end: '13:00', amount: 1 },
                        { start: '14:00', end: '16:00', amount: 1 },
                    ],
                });
                cleanup.register(`cleanup order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

                const shiftIds = (order.shifts ?? []).map((s) => s.id);
                await shiftsApi.applyToShiftsWithAnalytics(contractorToken, shiftIds);
                const myShifts = await shiftsApi.listMyShiftsForOrder(contractorToken, order.id);
                const withdrawnId = myShifts[0].id;
                const remainingIds = myShifts.slice(1).map((s) => s.id);

                await shiftsApi.withdrawShiftAsContractor(contractorToken, withdrawnId, 'AQA #23571 partial confirm');

                // Confirm remaining applied shifts via CRM open-shift PATCH
                const patchRes = await shiftsApi.patchOpenShiftRaw(contractorId, {
                    assign: remainingIds,
                    refuse: [],
                });
                expect(patchRes.status).toBe(200);

                // Withdrawn shift stayed withdrawn; remaining shifts became assigned
                const withdrawnAfter = await shiftsApi.getContractorShiftDetail(contractorToken, withdrawnId);
                expect(withdrawnAfter.status).toBe('withdrawn');

                for (const remId of remainingIds) {
                    const remAfter = await shiftsApi.getContractorShiftDetail(contractorToken, remId);
                    expect(remAfter.status).toBe('assigned');
                }
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
