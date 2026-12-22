import { expect, test } from '@shared/fixtures/apiTest.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ShiftQueueApi } from '@shared/api/ds/shiftQueueApi.js';
import {
    ensureDualCrmQueueActors,
    seedCoreCrmShiftQueueDataset,
    seedEmptyOverlapOrderDataset,
    seedPastCrmShiftQueueDataset,
    seedSbCrmShiftQueueDataset,
} from '@shared/helpers/crmShiftQueueSetup.js';
import { getKyivDateOffset } from '@shared/helpers/feedCalendarCases.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';
import { CRM_SHIFT_QUEUE_SB_BYPASS_ERROR_SUBSTRING } from '@tests/api/ds/crm-shift-queue/support/crmShiftQueueCases.js';

test.describe.serial('DS CRM Shift Queue API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23595', () => {
    test.describe(
        'Smoke shift-queue filtering, FIFO detail & actions',
        {
            tag: [
                '@ds_crm_api', // product
                '@mutating', // safety
                '@smoke', // level
                '@positive', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-CRMQUEUE-001] GET /shift-queue/ (agent & own HR) returns strictly assigned+apps > count_employees and v1 /shifts/ preserves accepted_contractor_shifts', async ({
                cleanup,
                leaseSlot,
            }) => {
                test.setTimeout(120_000);
                await leaseSlot('ds-contractor-1');
                await leaseSlot('ds-contractor-2');
                const queueApi = new ShiftQueueApi();

                const d2 = await seedCoreCrmShiftQueueDataset({
                    testId: '001',
                    cleanup,
                    dayOffset: 3,
                });

                const agentQueue = await queueApi.getCrmShiftQueue(d2.orderId, { actor: 'agent' });
                const hrQueue = await queueApi.getCrmShiftQueue(d2.orderId, { actor: 'hr' });

                for (const [label, rows] of [
                    ['agent', agentQueue],
                    ['own HR', hrQueue],
                ] as const) {
                    expect(rows, `${label}: expected strictly 2 qualifying shifts`).toHaveLength(2);
                    const ids = rows.map((r) => r.id);
                    expect(ids, `${label}: must include S_FULL_Q & S_OPEN_Q`).toContain(d2.fullQueueShiftId);
                    expect(ids, `${label}: must include S_OPEN_Q`).toContain(d2.openQueueShiftId);
                    expect(ids, `${label}: must exclude 1+1==2 decoy`).not.toContain(d2.eqDecoyShiftId);
                    expect(ids, `${label}: must exclude 2/5 MR-680 decoy`).not.toContain(d2.mr680DecoyShiftId);

                    const fullRow = requireDefined(
                        rows.find((r) => r.id === d2.fullQueueShiftId),
                        `${label}: S_FULL_Q row missing`
                    );
                    expect(fullRow.count_employees).toBe(1);
                    expect(fullRow.assigned_count).toBe(1);
                    expect(fullRow.applications_count).toBe(1);
                    expect(fullRow.is_full).toBe(true);

                    const openRow = requireDefined(
                        rows.find((r) => r.id === d2.openQueueShiftId),
                        `${label}: S_OPEN_Q row missing`
                    );
                    expect(openRow.count_employees).toBe(1);
                    expect(openRow.assigned_count).toBe(0);
                    expect(openRow.applications_count).toBe(2);
                    expect(openRow.is_full).toBe(false);
                }

                // MR 680 regression guard: accepted_contractor_shifts MUST be present as an array
                const v1Shifts = await queueApi.getCrmV1OrderShiftsWithAccepted(d2.orderId, { actor: 'agent' });
                const v1Full = requireDefined(
                    v1Shifts.find((s) => s.id === d2.fullQueueShiftId),
                    'S_FULL_Q missing from v1 /shifts/'
                );
                expect(v1Full.accepted_contractor_shifts.map((a) => a.contractor)).toEqual([d2.actorA.contractorId]);
                expect(v1Full.count_employees).toBe(1);
                expect(v1Full.assigned_count).toBe(1);
                expect(v1Full.applications_count).toBe(1);
                expect(v1Full.is_full).toBe(true);
            });

            test('[API-CRMQUEUE-003] GET /shift-queue/{shift_id}/ (agent & own HR) returns FIFO order, is_first_job, attendance_percent, and accurate is_overlapped', async ({
                cleanup,
                leaseSlot,
            }) => {
                test.setTimeout(120_000);
                await leaseSlot('ds-contractor-1');
                await leaseSlot('ds-contractor-2');
                const queueApi = new ShiftQueueApi();

                const actors = await ensureDualCrmQueueActors(cleanup);
                const dayOffset = 5;
                const day2Str = getKyivDateOffset(dayOffset + 1);
                // Seed D3 BEFORE D2 so B is already assigned to the overlapping slot when applying to D2.S_OPEN_Q
                // (assigning an overlapping shift later auto-cancels pending applied shifts).
                await seedEmptyOverlapOrderDataset({
                    testId: '003',
                    cleanup,
                    day2Str,
                    actorB: actors.actorB,
                    categoryId: actors.categoryId,
                    categoryName: actors.categoryName,
                });
                const d2 = await seedCoreCrmShiftQueueDataset({
                    testId: '003',
                    cleanup,
                    dayOffset,
                    actors,
                });

                const agentDetail = await queueApi.getCrmShiftQueueDetail(d2.orderId, d2.openQueueShiftId, {
                    actor: 'agent',
                });
                const hrDetail = await queueApi.getCrmShiftQueueDetail(d2.orderId, d2.openQueueShiftId, {
                    actor: 'hr',
                });

                for (const [label, detail] of [
                    ['agent', agentDetail],
                    ['own HR', hrDetail],
                ] as const) {
                    expect(detail.shift.id).toBe(d2.openQueueShiftId);
                    expect(detail.applications, `${label}: expected 2 queued applications`).toHaveLength(2);
                    const [first, second] = detail.applications;

                    expect(first.contractor.id, `${label}: FIFO first must be A`).toBe(d2.actorA.contractorId);
                    expect(second.contractor.id, `${label}: FIFO second must be B`).toBe(d2.actorB.contractorId);
                    expect(
                        new Date(first.contractor_shift.created_at).getTime(),
                        `${label}: FIFO created_at A < B`
                    ).toBeLessThan(new Date(second.contractor_shift.created_at).getTime());

                    expect(first.contractor_shift.is_overlapped, `${label}: A must have no overlap`).toEqual({});
                    expect(
                        Object.keys(second.contractor_shift.is_overlapped).length,
                        `${label}: B must report real overlap from D3`
                    ).toBeGreaterThan(0);
                }

                // Confirmed row appears for view-only on S_FULL_Q
                const fullDetail = await queueApi.getCrmShiftQueueDetail(d2.orderId, d2.fullQueueShiftId, {
                    actor: 'agent',
                });
                expect(fullDetail.applications).toHaveLength(2);
                expect(fullDetail.applications.map((a) => a.contractor_shift.status)).toEqual(['assigned', 'applied']);
            });

            test('[API-CRMQUEUE-004] PATCH /open-shift/ supports reasonless refuse (removes S_FULL_Q from queue) and open assign (keeps S_OPEN_Q as full)', async ({
                cleanup,
                leaseSlot,
            }) => {
                test.setTimeout(120_000);
                await leaseSlot('ds-contractor-1');
                await leaseSlot('ds-contractor-2');
                const queueApi = new ShiftQueueApi();
                const shiftsApi = new ShiftsApi();

                const d2 = await seedCoreCrmShiftQueueDataset({
                    testId: '004',
                    cleanup,
                    dayOffset: 7,
                });

                const refuseRes = await shiftsApi.patchOpenShiftRaw(
                    d2.actorB.contractorId,
                    { refuse: [d2.csBFullId] },
                    { auth: 'agent' }
                );
                expect(refuseRes.status, 'Reasonless refuse from shift queue must return 200').toBe(200);
                const afterRefuse = await shiftsApi.getContractorShiftDetail(d2.actorB.token, d2.csBFullId);
                expect(afterRefuse.status).toBe('refused');

                const assignRes = await shiftsApi.patchOpenShiftRaw(
                    d2.actorA.contractorId,
                    { assign: [d2.csAOpenId] },
                    { auth: 'agent' }
                );
                expect(assignRes.status, 'Assigning free shift from queue must return 200').toBe(200);
                const afterAssign = await shiftsApi.getContractorShiftDetail(d2.actorA.token, d2.csAOpenId);
                expect(afterAssign.status).toBe('assigned');

                const updatedQueue = await pollUntil(
                    async () => {
                        const rows = await queueApi.getCrmShiftQueue(d2.orderId, { actor: 'agent' });
                        return rows.length === 1 && rows[0].id === d2.openQueueShiftId ? rows : null;
                    },
                    {
                        timeoutMs: 15_000,
                        intervalMs: 300,
                        description: 'S_FULL_Q removed and S_OPEN_Q retained after mutations',
                    }
                );
                expect(updatedQueue[0].assigned_count).toBe(1);
                expect(updatedQueue[0].applications_count).toBe(1);
                expect(updatedQueue[0].is_full).toBe(true);
            });
        }
    );

    test.describe(
        'Regression date/include_past filters & 2-step SB',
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
            test('[API-CRMQUEUE-002] date_start/date_end filter shifts strictly by date range and include_past toggles started shifts', async ({
                cleanup,
                leaseSlot,
            }) => {
                test.setTimeout(120_000);
                await leaseSlot('ds-contractor-1');
                await leaseSlot('ds-contractor-2');
                const queueApi = new ShiftQueueApi();
                const actors = await ensureDualCrmQueueActors(cleanup);

                const d2 = await seedCoreCrmShiftQueueDataset({
                    testId: '002',
                    cleanup,
                    dayOffset: 9,
                    actors,
                });
                const d5 = await seedPastCrmShiftQueueDataset({
                    testId: '002',
                    cleanup,
                    dayOffset: 11,
                    actors,
                });

                const day1Only = await queueApi.getCrmShiftQueue(d2.orderId, {
                    actor: 'agent',
                    query: { date_start: d2.day1Str, date_end: d2.day1Str },
                });
                expect(day1Only.map((s) => s.id)).toEqual([d2.fullQueueShiftId]);

                const day2Only = await queueApi.getCrmShiftQueue(d2.orderId, {
                    actor: 'agent',
                    query: { date_start: d2.day2Str },
                });
                expect(day2Only.map((s) => s.id)).toEqual([d2.openQueueShiftId]);

                const farFuture = getKyivDateOffset(45);
                const emptyRange = await queueApi.getCrmShiftQueue(d2.orderId, {
                    actor: 'agent',
                    query: { date_start: farFuture, date_end: farFuture },
                });
                expect(emptyRange).toEqual([]);

                const pastDefault = await queueApi.getCrmShiftQueue(d5.orderId, { actor: 'agent' });
                expect(pastDefault).toEqual([]);

                const pastIncluded = await queueApi.getCrmShiftQueue(d5.orderId, {
                    actor: 'agent',
                    query: { include_past: 'true' },
                });
                expect(pastIncluded.map((s) => s.id)).toEqual([d5.shiftId]);
            });

            test('[API-CRMQUEUE-005] 2-step SB flow in shift queue: security_check counts in applications_count, blocks assign (400), confirm->assign succeeds, reject transitions to refused', async ({
                cleanup,
                leaseSlot,
            }) => {
                test.setTimeout(150_000);
                await leaseSlot('ds-company-security');
                await leaseSlot('ds-contractor-1');
                await leaseSlot('ds-contractor-2');
                const queueApi = new ShiftQueueApi();
                const shiftsApi = new ShiftsApi();

                const d4 = await seedSbCrmShiftQueueDataset({
                    testId: '005',
                    cleanup,
                });

                const queueRows = await queueApi.getCrmShiftQueue(d4.sbOrderId, { actor: 'agent' });
                const confirmShiftRow = requireDefined(
                    queueRows.find((r) => r.id === d4.sbConfirmShiftId),
                    'S_SB_CONFIRM missing from queue'
                );
                expect(confirmShiftRow.applications_count).toBe(2);

                const blockedAssign = await shiftsApi.patchOpenShiftRaw(
                    d4.freshB.contractorId,
                    { assign: [d4.csBConfirmId] },
                    { auth: 'agent' }
                );
                expect(blockedAssign.status).toBe(400);
                expect(JSON.stringify(blockedAssign.data).toLowerCase()).toContain(
                    CRM_SHIFT_QUEUE_SB_BYPASS_ERROR_SUBSTRING
                );
                assertNoServerInfoLeak(blockedAssign.data);

                const confirmSb = await shiftsApi.probeSecurityCheckActionRaw(d4.csBConfirmId, 'confirm', {
                    actor: 'agent',
                });
                expect(confirmSb.status).toBe(200);
                expect((await shiftsApi.getContractorShiftDetail(d4.freshB.token, d4.csBConfirmId)).status).toBe(
                    'applied'
                );

                const assignAfterSb = await shiftsApi.assignContractorShiftRaw(
                    d4.freshB.contractorId,
                    d4.csBConfirmId,
                    { role: 'agent' }
                );
                expect(assignAfterSb.status).toBe(200);
                expect((await shiftsApi.getContractorShiftDetail(d4.freshB.token, d4.csBConfirmId)).status).toBe(
                    'assigned'
                );

                const rejectSb = await shiftsApi.probeSecurityCheckActionRaw(d4.csBRejectId, 'reject', {
                    actor: 'agent',
                });
                expect(rejectSb.status).toBe(200);
                expect((await shiftsApi.getContractorShiftDetail(d4.freshB.token, d4.csBRejectId)).status).toBe(
                    'refused'
                );

                const afterRejectRows = await pollUntil(
                    async () => {
                        const rows = await queueApi.getCrmShiftQueue(d4.sbOrderId, { actor: 'agent' });
                        const rejectedShift = rows.find((r) => r.id === d4.sbRejectShiftId);
                        return !rejectedShift ? rows : null;
                    },
                    {
                        timeoutMs: 15_000,
                        intervalMs: 300,
                        description: 'S_SB_REJECT dropped from queue after reject-security-check',
                    }
                );
                expect(afterRejectRows.map((r) => r.id)).toEqual([d4.sbConfirmShiftId]);
            });
        }
    );
});
