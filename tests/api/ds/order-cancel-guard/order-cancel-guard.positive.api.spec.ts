import { expect, test } from '@shared/fixtures/apiTest.js';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import {
    ALREADY_CANCELLED_SHIFT_STATUSES,
    CANCELLED_ON_ORDER_CANCEL_STATUSES,
    ORDER_CANCEL_PINNED_HTTP_CODES,
    PROTECTED_SHIFT_STATUSES,
    type ContractorShiftStatus,
} from '@shared/helpers/orderCancelGuardCases.js';
import {
    assertConsistentStartCancelRace,
    buildNearNowOrderSchedule,
    createActiveOrderWithCleanup,
    disableSecurityCheckTemporarily,
    ensureDualContractorSessions,
    ensureSingleContractorSession,
    filterStatusesForEnv,
    getExpectedStatusAfterCancel,
    getOptionalDjangoAdmin,
    pickContractorForIndex,
    seedContractorShiftStatus,
    verifyTransitionAuditIfAdmin,
} from '@shared/helpers/orderCancelGuardSetup.js';

const ISSUE_URL = 'https://redmine.eco-n-tech.co.uk/issues/23615';

test.describe(
    `Order Cancel & Shift Guard (Positive) — ${ISSUE_URL}`,
    {
        tag: [
            '@ds_api', // product
            '@mutating', // safety
            '@smoke', // level
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 120_000 });

        test('[API-ORDERCANCEL-001] CRM cancel (cancelled) transitions only unstarted shifts to refused_auto and preserves worked/started/miss_work shifts with audit integrity', async ({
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

            const allStatuses = filterStatusesForEnv(
                [...CANCELLED_ON_ORDER_CANCEL_STATUSES, ...PROTECTED_SHIFT_STATUSES],
                djangoAdmin
            );
            const { explicitSchedule, extraShifts } = buildNearNowOrderSchedule(allStatuses.length);

            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-001-${Date.now()}`,
                amount: 2,
                explicitSchedule,
                extraShifts,
            });

            const seeded: Array<{ status: ContractorShiftStatus; csId: string; isProtected: boolean }> = [];
            for (let i = 0; i < allStatuses.length; i++) {
                const status = allStatuses[i];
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
                seeded.push({
                    status,
                    csId,
                    isProtected: PROTECTED_SHIFT_STATUSES.includes(status),
                });
            }

            const cancelled = await ordersApi.changeOrderStatusAsCrm(orderId, 'cancelled', true);
            expect(cancelled.status).toBe('cancelled');

            for (const entry of seeded) {
                const detail = await shiftsApi.getHrShiftDetail(entry.csId);
                expect(detail.status, `Shift status for ${entry.status} after cancel`).toBe(
                    getExpectedStatusAfterCancel(entry.status)
                );
                await verifyTransitionAuditIfAdmin(djangoAdmin, entry.csId, entry.status, entry.isProtected);
            }
        });

        test('[API-ORDERCANCEL-002] CRM deactivate (deactivated) parity with cancelled + past-start assigned shift still becomes refused_auto', async ({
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

            const { explicitSchedule, extraShifts } = buildNearNowOrderSchedule(2);
            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-002-${Date.now()}`,
                amount: 2,
                explicitSchedule,
                extraShifts,
            });

            // Shift 0: agreed (protected); Shift 1: assigned with past planned start
            const csAgreed = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'agreed',
            });
            const csPastAssigned = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokB,
                contractorId: ctx.idB,
                orderId,
                shiftId: shiftIds[1],
                targetStatus: 'assigned',
            });
            const nowMs = Date.now();
            await ordersApi.updateShiftTimesAsCrm(
                orderId,
                shiftIds[1],
                new Date(nowMs - 2 * 3600_000).toISOString(),
                new Date(nowMs + 2 * 3600_000).toISOString()
            );

            const deactivated = await ordersApi.changeOrderStatusAsCrm(orderId, 'deactivated', true);
            expect(deactivated.status).toBe('cancelled');

            expect((await shiftsApi.getHrShiftDetail(csAgreed)).status).toBe('agreed');
            expect((await shiftsApi.getHrShiftDetail(csPastAssigned)).status).toBe('refused_auto');
        });

        test('[API-ORDERCANCEL-003] Edge order compositions: empty order, worked-only, applied-only, already-cancelled shifts, and paused order', async ({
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

            // 1. Empty order cancels cleanly
            const { orderId: emptyId } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-003-EMPTY-${Date.now()}`,
                timingOverrides: { startOffsetMinutes: 30, durationHours: 2 },
            });
            expect((await ordersApi.changeOrderStatusAsCrm(emptyId, 'cancelled')).status).toBe('cancelled');

            // 2. Worked-only order (A3): cancelling preserves worked shift without status change
            const { explicitSchedule: workedSched } = buildNearNowOrderSchedule(1);
            const { orderId: workedOnlyId, shiftIds: workedOnlyShifts } = await createActiveOrderWithCleanup(
                ordersApi,
                cleanup,
                {
                    categoryId: ctx.categoryId,
                    categoryName: ctx.categoryName,
                    testId: `API-ORDERCANCEL-003-WORKED-${Date.now()}`,
                    explicitSchedule: workedSched,
                }
            );
            const csWorkedOnly = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId: workedOnlyId,
                shiftId: workedOnlyShifts[0],
                targetStatus: 'agreed',
            });
            expect((await ordersApi.changeOrderStatusAsCrm(workedOnlyId, 'cancelled', true)).status).toBe('cancelled');
            expect((await shiftsApi.getHrShiftDetail(csWorkedOnly)).status).toBe('agreed');

            // 3. Applied-only order (A4): cancelling transitions all applied shifts to refused_auto
            const { explicitSchedule: appSched, extraShifts: appExtra } = buildNearNowOrderSchedule(2);
            const { orderId: appliedOnlyId, shiftIds: appliedOnlyShifts } = await createActiveOrderWithCleanup(
                ordersApi,
                cleanup,
                {
                    categoryId: ctx.categoryId,
                    categoryName: ctx.categoryName,
                    testId: `API-ORDERCANCEL-003-APPLIED-${Date.now()}`,
                    amount: 2,
                    explicitSchedule: appSched,
                    extraShifts: appExtra,
                }
            );
            const csApp1 = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId: appliedOnlyId,
                shiftId: appliedOnlyShifts[0],
                targetStatus: 'applied',
            });
            const csApp2 = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokB,
                contractorId: ctx.idB,
                orderId: appliedOnlyId,
                shiftId: appliedOnlyShifts[1],
                targetStatus: 'applied',
            });
            expect((await ordersApi.changeOrderStatusAsCrm(appliedOnlyId, 'cancelled', true)).status).toBe('cancelled');
            expect((await shiftsApi.getHrShiftDetail(csApp1)).status).toBe('refused_auto');
            expect((await shiftsApi.getHrShiftDetail(csApp2)).status).toBe('refused_auto');

            // 4. Paused order preserves all shifts
            const { orderId: pausedId, shiftIds: pausedShifts } = await createActiveOrderWithCleanup(
                ordersApi,
                cleanup,
                {
                    categoryId: ctx.categoryId,
                    categoryName: ctx.categoryName,
                    testId: `API-ORDERCANCEL-003-PAUSE-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 30, durationHours: 2 },
                }
            );
            const csAssigned = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId: pausedId,
                shiftId: pausedShifts[0],
                targetStatus: 'assigned',
            });
            expect((await ordersApi.changeOrderStatusAsCrm(pausedId, 'paused')).status).toBe('paused');
            expect((await shiftsApi.getHrShiftDetail(csAssigned)).status).toBe('assigned');

            // 5. Already-cancelled shifts remain untouched when order is cancelled
            const { explicitSchedule: termSched, extraShifts: termExtra } = buildNearNowOrderSchedule(3);
            const { orderId: termId, shiftIds: termShifts } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-003-TERM-${Date.now()}`,
                amount: 3,
                explicitSchedule: termSched,
                extraShifts: termExtra,
            });
            const djangoAdmin = getOptionalDjangoAdmin();
            const termTargets = ALREADY_CANCELLED_SHIFT_STATUSES.filter((s) => s !== 'refused_auto');
            const termSeeded: Array<{ status: ContractorShiftStatus; csId: string }> = [];
            for (let i = 0; i < termTargets.length; i++) {
                const st = termTargets[i];
                const actor = pickContractorForIndex(ctx, i);
                const csId = await seedContractorShiftStatus({
                    ordersApi,
                    shiftsApi,
                    djangoAdmin,
                    contractorToken: actor.token,
                    contractorId: actor.id,
                    orderId: termId,
                    shiftId: termShifts[i],
                    targetStatus: st,
                });
                termSeeded.push({ status: st, csId });
            }
            await ordersApi.changeOrderStatusAsCrm(termId, 'cancelled', true);
            for (const item of termSeeded) {
                expect((await shiftsApi.getHrShiftDetail(item.csId)).status).toBe(item.status);
            }
        });

        test('[API-ORDERCANCEL-004] Pushless contractor with assigned shift cancels cleanly without error and zero WS leak on preserved shifts', async ({
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('ds-contractor-1');
            await leaseSlot('ds-contractor-2');
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();
            const notificationsApi = new NotificationsApi();
            const securityApi = new CompanySecurityApi();

            const ctx = await ensureDualContractorSessions(cleanup);
            await disableSecurityCheckTemporarily(ordersApi, securityApi, cleanup);

            // Confirm Contractor A (API-only slot 1) has 0 registered push devices (pushless resilience)
            const devicesPushless = await notificationsApi.listDeviceUids(ctx.tokA);
            expect(devicesPushless.status).toBe(200);
            expect(devicesPushless.devices).toHaveLength(0);

            const { explicitSchedule, extraShifts } = buildNearNowOrderSchedule(2);
            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-004-${Date.now()}`,
                amount: 2,
                explicitSchedule,
                extraShifts,
            });

            const csAgreed = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokB,
                contractorId: ctx.idB,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'agreed',
            });
            const csAssignedPushless = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[1],
                targetStatus: 'assigned',
            });

            const seenB = new Set(
                (await notificationsApi.listRecent('contractor', { contractorToken: ctx.tokB })).items.map((n) => n.id)
            );
            const cancelled = await ordersApi.changeOrderStatusAsCrm(orderId, 'cancelled', true);
            expect(cancelled.status).toBe('cancelled');
            expect((await shiftsApi.getHrShiftDetail(csAgreed)).status).toBe('agreed');
            expect((await shiftsApi.getHrShiftDetail(csAssignedPushless)).status).toBe('refused_auto');

            const newForB = (
                await notificationsApi.listRecent('contractor', { contractorToken: ctx.tokB })
            ).items.filter((n) => !seenB.has(n.id) && JSON.stringify(n.data ?? {}).includes(orderId));
            expect(newForB).toHaveLength(0);
        });

        test('[API-ORDERCANCEL-005] Same contractor with agreed + assigned shifts and 2 assigned shifts on same order updates selectively', async ({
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
            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-005-${Date.now()}`,
                amount: 2,
                explicitSchedule,
                extraShifts,
            });

            const csAgreed = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'agreed',
            });
            const csAssigned1 = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[1],
                targetStatus: 'assigned',
            });
            const csAssigned2 = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[2],
                targetStatus: 'assigned',
            });

            await ordersApi.changeOrderStatusAsCrm(orderId, 'cancelled', true);
            expect((await shiftsApi.getHrShiftDetail(csAgreed)).status).toBe('agreed');
            expect((await shiftsApi.getHrShiftDetail(csAssigned1)).status).toBe('refused_auto');
            expect((await shiftsApi.getHrShiftDetail(csAssigned2)).status).toBe('refused_auto');
        });

        test('[API-ORDERCANCEL-006] Live working shift on cancelled order completes pause -> resume -> stop -> report -> agreed with parity against active control shift', async ({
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

            // Control active order shift (Contractor B)
            const { orderId: ctrlOrderId, shiftIds: ctrlShifts } = await createActiveOrderWithCleanup(
                ordersApi,
                cleanup,
                {
                    categoryId: ctx.categoryId,
                    categoryName: ctx.categoryName,
                    testId: `API-ORDERCANCEL-006-CTRL-${Date.now()}`,
                    timingOverrides: { startOffsetMinutes: 10, durationHours: 4 },
                }
            );
            const csCtrl = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokB,
                contractorId: ctx.idB,
                orderId: ctrlOrderId,
                shiftId: ctrlShifts[0],
                targetStatus: 'working',
            });

            // Cancelled order with live working shift (Contractor A)
            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-006-LIVE-${Date.now()}`,
                timingOverrides: { startOffsetMinutes: 10, durationHours: 4 },
            });
            const csLive = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'working',
            });

            await ordersApi.changeOrderStatusAsCrm(orderId, 'cancelled', true);
            expect((await shiftsApi.getContractorShiftDetail(ctx.tokA, csLive)).status).toBe('working');

            await shiftsApi.transitShiftAsContractor(ctx.tokA, csLive, 'pause');
            await shiftsApi.transitShiftAsContractor(ctx.tokA, csLive, 'resume');
            await shiftsApi.transitShiftAsContractor(ctx.tokA, csLive, 'stop');
            await shiftsApi.transitShiftAsContractor(ctx.tokA, csLive, 'report');
            const agreedLive = await shiftsApi.confirmShiftAsHr(csLive, 'agreed');

            await shiftsApi.transitShiftAsContractor(ctx.tokB, csCtrl, 'stop');
            await shiftsApi.transitShiftAsContractor(ctx.tokB, csCtrl, 'report');
            const agreedCtrl = await shiftsApi.confirmShiftAsHr(csCtrl, 'agreed');

            expect(agreedLive.status).toBe('agreed');
            expect(agreedCtrl.status).toBe('agreed');
            expect(agreedLive.work_time).toBeDefined();
            expect(agreedLive.work_time).not.toBeNull();
            expect(agreedLive.paid_time).toBeDefined();
            expect(agreedLive.paid_time).not.toBeNull();
            expect(agreedLive.to_pay).toBeDefined();
            expect(agreedLive.to_pay).not.toBeNull();
            expect(agreedLive.work_time).toBe(agreedCtrl.work_time);
            expect(agreedLive.paid_time).toBe(agreedCtrl.paid_time);
            expect(agreedLive.to_pay).toBe(agreedCtrl.to_pay);
        });

        test('[API-ORDERCANCEL-007] Live paused shift on cancelled order resumes -> stops -> reports -> compliance cleanly', async ({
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
                testId: `API-ORDERCANCEL-007-${Date.now()}`,
                explicitSchedule,
            });
            const csPaused = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'paused',
            });

            await ordersApi.changeOrderStatusAsCrm(orderId, 'cancelled', true);
            expect((await shiftsApi.getContractorShiftDetail(ctx.tokA, csPaused)).status).toBe('paused');

            await shiftsApi.transitShiftAsContractor(ctx.tokA, csPaused, 'resume');
            await shiftsApi.transitShiftAsContractor(ctx.tokA, csPaused, 'stop');
            await shiftsApi.transitShiftAsContractor(ctx.tokA, csPaused, 'report');
            const compliance = await shiftsApi.confirmShiftAsHr(csPaused, 'compliance');
            expect(compliance.status).toBe('compliance');
        });

        test('[API-ORDERCANCEL-008] Unprotected shift deletion succeeds (empty, applied, assigned, refused) and PUT time update on worked shift succeeds', async ({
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

            const { explicitSchedule, extraShifts } = buildNearNowOrderSchedule(5);
            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                testId: `API-ORDERCANCEL-008-${Date.now()}`,
                amount: 2,
                explicitSchedule,
                extraShifts,
            });

            // Shift 0: agreed (keep and test PUT)
            const csAgreed = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'agreed',
            });
            // Shift 1: empty (0 contractors) -> delete succeeds
            // Shift 2: applied -> delete succeeds
            await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokB,
                contractorId: ctx.idB,
                orderId,
                shiftId: shiftIds[2],
                targetStatus: 'applied',
            });
            // Shift 3: assigned -> delete succeeds
            await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokB,
                contractorId: ctx.idB,
                orderId,
                shiftId: shiftIds[3],
                targetStatus: 'assigned',
            });
            const djangoAdmin = getOptionalDjangoAdmin();
            // Shift 4: refused -> delete succeeds
            await seedContractorShiftStatus({
                ordersApi,
                shiftsApi,
                djangoAdmin,
                contractorToken: ctx.tokB,
                contractorId: ctx.idB,
                orderId,
                shiftId: shiftIds[4],
                targetStatus: 'refused',
            });

            for (const freeShiftId of [shiftIds[1], shiftIds[2], shiftIds[3], shiftIds[4]]) {
                const delRes = await ordersApi.deleteShiftAsCrm(orderId, freeShiftId);
                expect(delRes.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.deleteFreeShift);
            }

            // PUT update on shift 0 (with agreed contractor) succeeds without error
            const nowMs = Date.now();
            await ordersApi.updateShiftTimesAsCrm(
                orderId,
                shiftIds[0],
                new Date(nowMs - 5 * 60_000).toISOString(),
                new Date(nowMs + 3 * 3600_000).toISOString()
            );
            expect((await shiftsApi.getHrShiftDetail(csAgreed)).status).toBe('agreed');
        });

        test('[API-ORDERCANCEL-018] Concurrent start vs order cancel produces consistent state without 5xx (working preserved or refused_auto rejects start)', async ({
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('ds-contractor-1');
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();
            const securityApi = new CompanySecurityApi();

            const ctx = await ensureSingleContractorSession(cleanup);
            await disableSecurityCheckTemporarily(ordersApi, securityApi, cleanup);

            for (let attempt = 0; attempt < 3; attempt++) {
                const { explicitSchedule } = buildNearNowOrderSchedule(1);
                const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                    categoryId: ctx.categoryId,
                    categoryName: ctx.categoryName,
                    testId: `API-ORDERCANCEL-018-${attempt}-${Date.now()}`,
                    explicitSchedule,
                });
                const csId = await seedContractorShiftStatus({
                    shiftsApi,
                    contractorToken: ctx.tokA,
                    contractorId: ctx.idA,
                    orderId,
                    shiftId: shiftIds[0],
                    targetStatus: 'assigned',
                });

                const [startRes, cancelRes] = await Promise.all([
                    shiftsApi.transitShiftAsContractorRaw(ctx.tokA, csId, 'start'),
                    ordersApi.changeOrderStatusRaw(orderId, { status: 'cancelled', confirm: true }, 'crm'),
                ]);

                expect(cancelRes.status).toBe(200);
                const finalDetail = await shiftsApi.getHrShiftDetail(csId);
                assertConsistentStartCancelRace(startRes.status, finalDetail.status);
            }
        });
    }
);
