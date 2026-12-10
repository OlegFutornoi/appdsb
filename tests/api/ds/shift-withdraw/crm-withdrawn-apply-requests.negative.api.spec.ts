import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { crmApplyRequestsListSchema } from '@shared/api/common/schemas/shift.schema.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function futureDateStr(daysAhead: number): string {
    return new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);
}

function serializeBody(data: unknown): string {
    return typeof data === 'string' ? data : JSON.stringify(data);
}

test.describe(
    'DS CRM Withdrawn Apply Requests API (Negative, Security & BVA) — https://redmine.eco-n-tech.co.uk/issues/23571',
    {
        tag: [
            '@ds_crm_api', // product
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@boundary', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 90_000 });

        test('[API-WITHDRAW-007] Enforces RBAC and endpoint boundaries: HR ignores include_withdrawn and gets 403 on dismiss, unauth gets 401, open-shift ignores flag', async () => {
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
                    testId: `API-WITHDRAW-007-${Date.now()}`,
                    explicitSchedule: { dateStr: futureDateStr(4), startTime: '08:00', endTime: '10:00' },
                    extraShifts: [{ start: '12:00', end: '14:00', amount: 1 }],
                });
                cleanup.register(`cleanup order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

                const shiftIds = (order.shifts ?? []).map((s) => s.id);
                await shiftsApi.applyToShiftsWithAnalytics(contractorToken, shiftIds);
                const myShifts = await shiftsApi.listMyShiftsForOrder(contractorToken, order.id);
                for (const cs of myShifts) {
                    await shiftsApi.withdrawShiftAsContractor(contractorToken, cs.id, 'AQA #23571 RBAC check');
                }

                const agentGroups = await shiftsApi.listApplyRequestsTypedAsCrm({ include_withdrawn: '1' });
                const group = requireDefined(
                    agentGroups.find((g) => g.order.id === order.id),
                    'Seeded withdrawn order must be visible to CRM agent'
                );
                const applyRequestId = requireDefined(
                    group.contractor_shifts[0]?.apply_request ?? undefined,
                    'Missing apply_request UUID'
                );

                // 1. HR GET apply-requests?include_withdrawn=1 ignores flag (no withdrawn row, no withdrawn_at key)
                const hrListRes = await shiftsApi.listApplyRequestsRaw({
                    auth: 'hr',
                    query: { include_withdrawn: '1' },
                });
                expect(hrListRes.status).toBe(200);
                const hrGroups = assertSchema(crmApplyRequestsListSchema, hrListRes.data, 'HR GET apply-requests');
                expect(hrGroups.some((g) => g.order.id === order.id)).toBe(false);
                for (const hrGroup of hrGroups) {
                    for (const row of hrGroup.contractor_shifts) {
                        expect(Object.prototype.hasOwnProperty.call(row, 'withdrawn_at')).toBe(false);
                    }
                }

                // 2. HR POST dismiss -> 403
                const hrDismissRes = await shiftsApi.dismissApplyRequestRaw(applyRequestId, { auth: 'hr' });
                expect(hrDismissRes.status).toBe(403);
                assertNoServerInfoLeak(serializeBody(hrDismissRes.data));

                // 3. Unauthenticated GET apply-requests & POST dismiss -> 401
                const unauthListRes = await shiftsApi.listApplyRequestsRaw({
                    auth: 'none',
                    query: { include_withdrawn: '1' },
                });
                expect(unauthListRes.status).toBe(401);
                assertNoServerInfoLeak(serializeBody(unauthListRes.data));

                const unauthDismissRes = await shiftsApi.dismissApplyRequestRaw(applyRequestId, { auth: 'none' });
                expect(unauthDismissRes.status).toBe(401);
                assertNoServerInfoLeak(serializeBody(unauthDismissRes.data));

                // 4. GET /v1/orders/open-shift/{contractor_id}/open/?include_withdrawn=1 ignores parameter
                const openShiftRes = await shiftsApi.getOpenShiftRaw(contractorId, {
                    auth: 'agent',
                    query: { include_withdrawn: '1' },
                });
                expect(openShiftRes.status).toBe(200);
                const openShiftSerialized = serializeBody(openShiftRes.data);
                for (const cs of myShifts) {
                    expect(openShiftSerialized.includes(cs.id)).toBe(false);
                }
            } finally {
                await cleanup.runAll();
            }
        });

        test('[API-WITHDRAW-008] Rejects dismiss on partial card (400), archived order (404), invalid/unknown UUID (400/404), and refuse on withdrawn shift (400)', async () => {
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

                // 1. Partial withdraw order (2 shifts in 1 apply_request, withdraw 1)
                const { order: partialOrder } = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `API-WITHDRAW-008-PART-${Date.now()}`,
                    explicitSchedule: { dateStr: futureDateStr(5), startTime: '08:00', endTime: '10:00' },
                    extraShifts: [{ start: '12:00', end: '14:00', amount: 1 }],
                });
                cleanup.register(`cleanup partial order ${partialOrder.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(partialOrder.id);
                });
                await ordersApi.changeOrderStatusAsCrm(partialOrder.id, 'active', true);

                await shiftsApi.applyToShiftsWithAnalytics(
                    contractorToken,
                    (partialOrder.shifts ?? []).map((s) => s.id)
                );
                const partialMyShifts = await shiftsApi.listMyShiftsForOrder(contractorToken, partialOrder.id);
                const withdrawnShiftId = partialMyShifts[0].id;
                await shiftsApi.withdrawShiftAsContractor(contractorToken, withdrawnShiftId, 'AQA #23571 partial neg');

                const partialGroups = await shiftsApi.listApplyRequestsTypedAsCrm({ include_withdrawn: '1' });
                const partialGroup = requireDefined(
                    partialGroups.find((g) => g.order.id === partialOrder.id),
                    'Partial group must be present'
                );
                const partialApplyReqId = requireDefined(
                    partialGroup.contractor_shifts[0]?.apply_request ?? undefined,
                    'Missing partial apply_request UUID'
                );

                // Dismiss on partially withdrawn card -> 400 Card is not fully withdrawn.
                const dismissPartialRes = await shiftsApi.dismissApplyRequestRaw(partialApplyReqId, { auth: 'agent' });
                expect(dismissPartialRes.status).toBe(400);
                expect(serializeBody(dismissPartialRes.data)).toContain('Card is not fully withdrawn.');
                assertNoServerInfoLeak(serializeBody(dismissPartialRes.data));

                // Refuse on already withdrawn shift -> 400 Can't trigger refuse from state withdrawn!
                const refuseWithdrawnRes = await shiftsApi.patchOpenShiftRaw(contractorId, {
                    refuse: [withdrawnShiftId],
                });
                expect(refuseWithdrawnRes.status).toBe(400);
                expect(serializeBody(refuseWithdrawnRes.data)).toContain("Can't trigger refuse from state withdrawn!");
                assertNoServerInfoLeak(serializeBody(refuseWithdrawnRes.data));

                // 2. Malformed UUID -> 400; non-existent UUID -> 404
                const badUuidRes = await shiftsApi.dismissApplyRequestRaw('not-a-valid-uuid', { auth: 'agent' });
                expect(badUuidRes.status).toBe(400);
                expect(serializeBody(badUuidRes.data)).toContain('Enter a valid UUID.');
                assertNoServerInfoLeak(serializeBody(badUuidRes.data));

                const unknownUuidRes = await shiftsApi.dismissApplyRequestRaw('00000000-0000-4000-8000-000000000000', {
                    auth: 'agent',
                });
                expect(unknownUuidRes.status).toBe(404);
                assertNoServerInfoLeak(serializeBody(unknownUuidRes.data));

                // 3. Non-active (archived) order: hidden from list and dismiss returns 404
                const { order: archivedOrder } = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `API-WITHDRAW-008-ARCH-${Date.now()}`,
                    explicitSchedule: { dateStr: futureDateStr(6), startTime: '08:00', endTime: '10:00' },
                });
                cleanup.register(`cleanup archived order ${archivedOrder.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(archivedOrder.id);
                });
                await ordersApi.changeOrderStatusAsCrm(archivedOrder.id, 'active', true);

                const archivedShiftId = await shiftsApi.applyToShiftAsContractor(
                    contractorToken,
                    archivedOrder.shifts![0].id,
                    archivedOrder.id
                );
                await shiftsApi.withdrawShiftAsContractor(contractorToken, archivedShiftId, 'AQA #23571 archived');

                const beforeArchiveGroups = await shiftsApi.listApplyRequestsTypedAsCrm({ include_withdrawn: '1' });
                const archivedGroup = requireDefined(
                    beforeArchiveGroups.find((g) => g.order.id === archivedOrder.id),
                    'Order must appear before archiving'
                );
                const archivedApplyReqId = requireDefined(
                    archivedGroup.contractor_shifts[0]?.apply_request ?? undefined,
                    'Missing archived apply_request UUID'
                );

                await ordersApi.changeOrderStatusAsCrm(archivedOrder.id, 'archived', true);

                const afterArchiveGroups = await shiftsApi.listApplyRequestsTypedAsCrm({ include_withdrawn: '1' });
                expect(afterArchiveGroups.some((g) => g.order.id === archivedOrder.id)).toBe(false);

                const dismissArchivedRes = await shiftsApi.dismissApplyRequestRaw(archivedApplyReqId, {
                    auth: 'agent',
                });
                expect(dismissArchivedRes.status).toBe(404);
                assertNoServerInfoLeak(serializeBody(dismissArchivedRes.data));
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
