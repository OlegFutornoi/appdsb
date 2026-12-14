import { expect, test } from '@shared/fixtures/apiTest.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import {
    CANCEL_GUARD_NIL_UUID,
    ORDER_CANCEL_FUZZ_STRINGS,
    ORDER_CANCEL_PINNED_HTTP_CODES,
    ORDER_CANCEL_STATUS_BVA_CASES,
    ORDER_CANCEL_UUID_BVA_CASES,
    PROTECTED_SHIFT_DELETE_ERROR,
    PROTECTED_SHIFT_STATUSES,
} from '@shared/helpers/orderCancelGuardCases.js';
import {
    buildNearNowOrderSchedule,
    createActiveOrderWithCleanup,
    disableSecurityCheckTemporarily,
    ensureDualContractorSessions,
    ensureSingleContractorSession,
    filterStatusesForEnv,
    getOptionalDjangoAdmin,
    pickContractorForIndex,
    seedContractorShiftStatus,
} from '@shared/helpers/orderCancelGuardSetup.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

const ISSUE_URL = 'https://redmine.eco-n-tech.co.uk/issues/23615';

test.describe(
    `Order Cancel & Shift Guard (Negative & Atomicity) — ${ISSUE_URL}`,
    {
        tag: [
            '@ds_api', // product
            '@mutating', // safety
            '@smoke', // level
            '@regression', // level
            '@negative', // type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 120_000 });

        test('[API-ORDERCANCEL-009] Cancel confirm contract (missing or string "true" -> 400) and double-cancel idempotency', async ({
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('ds-contractor-1');
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();
            const securityApi = new CompanySecurityApi();

            const ctx = await ensureSingleContractorSession(cleanup);
            await disableSecurityCheckTemporarily(ordersApi, securityApi, cleanup);

            const { explicitSchedule } = buildNearNowOrderSchedule(1);
            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-009-${Date.now()}`,
                explicitSchedule,
            });
            const csAgreed = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'agreed',
            });

            // Missing confirm on occupied order (or string "true") -> 400 when active shifts exist
            const { orderId: occId, shiftIds: occShifts } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-009-OCC-${Date.now()}`,
                timingOverrides: { startOffsetMinutes: 30, durationHours: 2 },
            });
            await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId: occId,
                shiftId: occShifts[0],
                targetStatus: 'assigned',
            });

            const missingConfirmRes = await ordersApi.changeOrderStatusRaw(occId, { status: 'cancelled' }, 'crm');
            expect(missingConfirmRes.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.crmMissingOrStringConfirm);

            const stringConfirmRes = await ordersApi.changeOrderStatusRaw(
                occId,
                { status: 'cancelled', confirm: 'true' },
                'crm'
            );
            expect(stringConfirmRes.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.crmMissingOrStringConfirm);

            // Cancel order with agreed shift -> double-cancel returns pinned 200 and preserves agreed shift
            await ordersApi.changeOrderStatusAsCrm(orderId, 'cancelled', true);
            const secondCancel = await ordersApi.changeOrderStatusAsCrmRaw(orderId, 'cancelled', true);
            expect(secondCancel.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.doubleCancel);
            expect((await shiftsApi.getHrShiftDetail(csAgreed)).status).toBe('agreed');
        });

        test('[API-ORDERCANCEL-010] HR cannot cancel or deactivate an order with unfinished shifts (403)', async ({
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('ds-contractor-1');
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();
            const securityApi = new CompanySecurityApi();

            const ctx = await ensureSingleContractorSession(cleanup);
            await disableSecurityCheckTemporarily(ordersApi, securityApi, cleanup);

            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-010-${Date.now()}`,
                timingOverrides: { startOffsetMinutes: 30, durationHours: 2 },
            });
            const csAssigned = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'assigned',
            });

            for (const targetStatus of ['cancelled', 'deactivated'] as const) {
                const res = await ordersApi.changeOrderStatusRaw(
                    orderId,
                    { status: targetStatus, confirm: true },
                    'hr'
                );
                expect(res.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.hrCancelOccupiedOrder);
            }

            expect((await ordersApi.getOrderAsHr(orderId)).status).toBe('active');
            expect((await shiftsApi.getHrShiftDetail(csAssigned)).status).toBe('assigned');
        });

        test('[API-ORDERCANCEL-011] Direct DELETE shift is blocked (409) for all 7 protected statuses and on cancelled orders', async ({
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('ds-contractor-1');
            await leaseSlot('ds-contractor-2');
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();
            const securityApi = new CompanySecurityApi();
            const djangoAdmin = getOptionalDjangoAdmin();

            const ctx = await ensureDualContractorSessions(cleanup);
            await disableSecurityCheckTemporarily(ordersApi, securityApi, cleanup);

            const targetStatuses = filterStatusesForEnv(PROTECTED_SHIFT_STATUSES, djangoAdmin);
            const { explicitSchedule, extraShifts } = buildNearNowOrderSchedule(targetStatuses.length);

            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-011-${Date.now()}`,
                amount: 2,
                explicitSchedule,
                extraShifts,
            });

            const seeded: Array<{ status: string; shiftId: string; csId: string }> = [];
            for (let i = 0; i < targetStatuses.length; i++) {
                const status = targetStatuses[i];
                const actor = pickContractorForIndex(ctx, i);
                const csId = await seedContractorShiftStatus({
                    ordersApi,
                    shiftsApi,
                    djangoAdmin,
                    contractorToken: actor.token,
                    contractorId: actor.id,
                    orderId,
                    shiftId: shiftIds[i],
                    targetStatus: status,
                });
                seeded.push({ status, shiftId: shiftIds[i], csId });
            }

            // All protected shifts blocked on active order
            for (const item of seeded) {
                const delRes = await ordersApi.deleteShiftAsCrm(orderId, item.shiftId);
                expect(delRes.status, `DELETE for ${item.status} must return 409`).toBe(
                    ORDER_CANCEL_PINNED_HTTP_CODES.deleteProtectedShift
                );
                expect(JSON.stringify(delRes.data)).toContain(PROTECTED_SHIFT_DELETE_ERROR);
                expect((await shiftsApi.getHrShiftDetail(item.csId)).status).toBe(item.status);
            }

            // Also blocked on cancelled order (V9)
            await ordersApi.changeOrderStatusAsCrm(orderId, 'cancelled', true);
            const delAfterCancel = await ordersApi.deleteShiftAsCrm(orderId, seeded[0].shiftId);
            expect(delAfterCancel.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.deleteProtectedShift);
            expect(JSON.stringify(delAfterCancel.data)).toContain(PROTECTED_SHIFT_DELETE_ERROR);
        });

        test('[API-ORDERCANCEL-012] Mixed shift (agreed + assigned) blocks DELETE (409) and leaves assigned contractor untouched', async ({
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('ds-contractor-1');
            await leaseSlot('ds-contractor-2');
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();
            const securityApi = new CompanySecurityApi();

            const ctx = await ensureDualContractorSessions(cleanup);
            await disableSecurityCheckTemporarily(ordersApi, securityApi, cleanup);

            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-012-${Date.now()}`,
                amount: 2,
                timingOverrides: { startOffsetMinutes: 10, durationHours: 2 },
            });

            const csAgreed = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'agreed',
            });
            const csAssigned = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokB,
                contractorId: ctx.idB,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'assigned',
            });

            const delRes = await ordersApi.deleteShiftAsCrm(orderId, shiftIds[0]);
            expect(delRes.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.deleteProtectedShift);
            expect(JSON.stringify(delRes.data)).toContain(PROTECTED_SHIFT_DELETE_ERROR);

            expect((await shiftsApi.getHrShiftDetail(csAgreed)).status).toBe('agreed');
            expect((await shiftsApi.getHrShiftDetail(csAssigned)).status).toBe('assigned');
        });

        test('[API-ORDERCANCEL-013] Atomic PATCH rollback: omitting protected shift rejects 400 and preserves short_description and co-removed free shift', async ({
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('ds-contractor-1');
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();
            const securityApi = new CompanySecurityApi();

            const ctx = await ensureSingleContractorSession(cleanup);
            await disableSecurityCheckTemporarily(ordersApi, securityApi, cleanup);

            const { explicitSchedule, extraShifts } = buildNearNowOrderSchedule(3);
            const { orderId, shiftIds, shortDescription } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-013-${Date.now()}`,
                amount: 2,
                explicitSchedule,
                extraShifts,
            });

            await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'agreed',
            });

            const beforeDetail = await ordersApi.getOrderAsHr(orderId);
            const keptShift = requireDefined(
                beforeDetail.shifts?.find((s) => s.id === shiftIds[1]),
                `Expected shift ${shiftIds[1]} in order ${orderId}`
            );

            // Omit both protected shift[0] AND free shift[2], while modifying short_description
            const patchRes = await ordersApi.patchExternalOrderRaw(
                orderId,
                {
                    category: ctx.categoryId,
                    short_description: `ROLLBACK-SHOULD-NOT-COMMIT-${Date.now()}`,
                    addresses: [{ city: 'Київ', street: 'Хрещатик', house_number: '1' }],
                    shifts: [
                        {
                            id: keptShift.id,
                            date_start: keptShift.date_start,
                            date_end: keptShift.date_end,
                            count_employees: 2,
                        },
                    ],
                },
                'agent'
            );

            expect(patchRes.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.patchProtectedShift);
            expect(JSON.stringify(patchRes.data)).toContain(PROTECTED_SHIFT_DELETE_ERROR);

            const afterDetail = await ordersApi.getOrderAsHr(orderId);
            expect(afterDetail.short_description).toBe(shortDescription);
            expect(afterDetail.shifts).toHaveLength(3);
        });

        test('[API-ORDERCANCEL-016] OWASP API8 injection & fuzzing on change-status and PATCH rollback returns clean 400 without 5xx', async ({
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('ds-contractor-1');
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();
            const securityApi = new CompanySecurityApi();

            const ctx = await ensureSingleContractorSession(cleanup);
            await disableSecurityCheckTemporarily(ordersApi, securityApi, cleanup);

            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-016-${Date.now()}`,
                timingOverrides: { startOffsetMinutes: 30, durationHours: 2 },
            });
            await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'assigned',
            });

            for (const row of ORDER_CANCEL_STATUS_BVA_CASES) {
                const res = await ordersApi.changeOrderStatusRaw(orderId, { status: row.statusValue }, 'crm');
                expect(res.status, `status enum ${row.label}`).toBe(row.expectedStatus);
                assertNoServerInfoLeak(JSON.stringify(res.data));
            }

            for (const fuzz of ORDER_CANCEL_FUZZ_STRINGS) {
                const res = await ordersApi.changeOrderStatusRaw(orderId, { status: fuzz, confirm: true }, 'crm');
                expect(res.status).toBe(400);
                assertNoServerInfoLeak(JSON.stringify(res.data));

                const patchFuzzRes = await ordersApi.patchExternalOrderRaw(
                    orderId,
                    { shifts: [{ id: fuzz, date_start: fuzz, date_end: fuzz, count_employees: -1 }] },
                    'agent'
                );
                expect(patchFuzzRes.status).toBe(400);
                assertNoServerInfoLeak(JSON.stringify(patchFuzzRes.data));
            }
            expect((await ordersApi.getOrderAsHr(orderId)).shifts).toHaveLength(1);
        });

        test('[API-ORDERCANCEL-017] OWASP API5 BFLA: Contractor JWT on real order change-status and DELETE shift returns 403 and leaves order unchanged', async ({
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('ds-contractor-1');
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();
            const securityApi = new CompanySecurityApi();

            const ctx = await ensureSingleContractorSession(cleanup);
            await disableSecurityCheckTemporarily(ordersApi, securityApi, cleanup);

            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-017-${Date.now()}`,
                timingOverrides: { startOffsetMinutes: 30, durationHours: 2 },
            });
            const csAssigned = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'assigned',
            });

            const cancelRes = await ordersApi.changeOrderStatusRaw(
                orderId,
                { status: 'cancelled', confirm: true },
                { token: ctx.tokA }
            );
            expect(cancelRes.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.contractorBfla);
            assertNoServerInfoLeak(JSON.stringify(cancelRes.data));

            const delRes = await ordersApi.deleteShiftRaw(orderId, shiftIds[0], { token: ctx.tokA });
            expect(delRes.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.contractorBfla);
            assertNoServerInfoLeak(JSON.stringify(delRes.data));

            const patchRes = await ordersApi.patchExternalOrderRaw(
                orderId,
                { short_description: 'BFLA-MUTATION-SHOULD-BE-BLOCKED' },
                { token: ctx.tokA }
            );
            expect(patchRes.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.contractorBfla);
            assertNoServerInfoLeak(JSON.stringify(patchRes.data));

            expect((await ordersApi.getOrderAsHr(orderId)).status).toBe('active');
            expect((await shiftsApi.getHrShiftDetail(csAssigned)).status).toBe('assigned');
        });
    }
);

test.describe(
    `Order Cancel & Shift Guard (Read-Only Auth & Identifier BVA) — ${ISSUE_URL}`,
    {
        tag: [
            '@ds_crm_api', // product
            '@prod', // env
            '@prod_safe', // safety
            '@regression', // level
            '@security', // type
            '@boundary', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-ORDERCANCEL-014] OWASP API2 Auth: unauthenticated and invalid JWT on nil UUID return 401', async () => {
            const ordersApi = new OrdersApi();

            for (const actor of ['none', { token: 'invalid.jwt.token' }] as const) {
                const cancelRes = await ordersApi.changeOrderStatusRaw(
                    CANCEL_GUARD_NIL_UUID,
                    { status: 'cancelled' },
                    actor
                );
                expect(cancelRes.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.unauthenticated);
                assertNoServerInfoLeak(JSON.stringify(cancelRes.data));

                const delRes = await ordersApi.deleteShiftRaw(CANCEL_GUARD_NIL_UUID, CANCEL_GUARD_NIL_UUID, actor);
                expect(delRes.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.unauthenticated);
                assertNoServerInfoLeak(JSON.stringify(delRes.data));

                const patchRes = await ordersApi.patchExternalOrderRaw(
                    CANCEL_GUARD_NIL_UUID,
                    { short_description: 'UNAUTH-PROBE' },
                    actor
                );
                expect(patchRes.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.unauthenticated);
                assertNoServerInfoLeak(JSON.stringify(patchRes.data));
            }
        });

        test('[API-ORDERCANCEL-015] Identifier BVA on nil/malformed UUID returns exact pinned 404 without 5xx', async () => {
            const ordersApi = new OrdersApi();

            for (const row of ORDER_CANCEL_UUID_BVA_CASES) {
                const cancelRes = await ordersApi.changeOrderStatusRaw(
                    row.id,
                    { status: 'cancelled', confirm: true },
                    'crm'
                );
                expect(cancelRes.status, `change-status ${row.label}`).toBe(row.expectedStatus);
                assertNoServerInfoLeak(JSON.stringify(cancelRes.data));

                const delRes = await ordersApi.deleteShiftRaw(CANCEL_GUARD_NIL_UUID, row.id, 'crm');
                expect(delRes.status, `delete-shift ${row.label}`).toBe(row.expectedStatus);
                assertNoServerInfoLeak(JSON.stringify(delRes.data));
            }
        });
    }
);
