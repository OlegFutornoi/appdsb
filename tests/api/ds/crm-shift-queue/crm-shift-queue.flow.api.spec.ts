import { expect, test } from '@shared/fixtures/apiTest.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ShiftQueueApi } from '@shared/api/ds/shiftQueueApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    ensureDualCrmQueueActors,
    seedCoreCrmShiftQueueDataset,
    seedEmptyOverlapOrderDataset,
    seedSbCrmShiftQueueDataset,
} from '@shared/helpers/crmShiftQueueSetup.js';
import { getKyivDateOffset } from '@shared/helpers/feedCalendarCases.js';
import { pollUntil } from '@shared/helpers/polling.js';
import {
    CRM_SHIFT_QUEUE_FULL_ERROR_SUBSTRING,
    CRM_SHIFT_QUEUE_SB_BYPASS_ERROR_SUBSTRING,
} from '@tests/api/ds/crm-shift-queue/support/crmShiftQueueCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

test.describe(
    'DS CRM Shift Queue Full API Flow (No UI) — https://redmine.eco-n-tech.co.uk/issues/23595',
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
        test('[API-CRMQUEUE-010] End-to-end API flow in 2 isolated phases: Phase A (D2+D3 FIFO/overlap/full-guard/refuse/assign -> cleanup), Phase B (D4 SB confirm+assign & reject -> cleanup)', async ({
            leaseSlot,
        }) => {
            test.setTimeout(240_000);
            await leaseSlot('ds-company-security');
            await leaseSlot('ds-contractor-1');
            await leaseSlot('ds-contractor-2');

            const queueApi = new ShiftQueueApi();
            const shiftsApi = new ShiftsApi();

            // ── Phase A: D2 + D3 (SB off) -> FIFO, overlap, accepted_contractor_shifts, full guard, refuse, assign ──
            const phaseACleanup = new CleanupRegistry();
            try {
                await test.step('Phase A: seed D2 + D3 and verify queue list, FIFO detail, overlap & accepted_contractor_shifts', async () => {
                    const actors = await ensureDualCrmQueueActors(phaseACleanup);
                    const dayOffset = 19;
                    const day2Str = getKyivDateOffset(dayOffset + 1);
                    // Seed D3 BEFORE D2 so B keeps its applied row on D2.S_OPEN_Q with real is_overlapped.
                    const d3 = await seedEmptyOverlapOrderDataset({
                        testId: '010A',
                        cleanup: phaseACleanup,
                        day2Str,
                        actorB: actors.actorB,
                        categoryId: actors.categoryId,
                        categoryName: actors.categoryName,
                    });
                    const d2 = await seedCoreCrmShiftQueueDataset({
                        testId: '010A',
                        cleanup: phaseACleanup,
                        dayOffset,
                        actors,
                    });

                    // D3 has no queue
                    expect(await queueApi.getCrmShiftQueue(d3.orderId, { actor: 'agent' })).toEqual([]);

                    // D2 includes only S_FULL_Q and S_OPEN_Q
                    const queueList = await queueApi.getCrmShiftQueue(d2.orderId, { actor: 'agent' });
                    expect(queueList.map((s) => s.id).sort()).toEqual(
                        [d2.fullQueueShiftId, d2.openQueueShiftId].sort()
                    );

                    // MR 680: v1 /shifts/ preserves accepted_contractor_shifts
                    const v1Shifts = await queueApi.getCrmV1OrderShiftsWithAccepted(d2.orderId, { actor: 'agent' });
                    const v1Full = requireDefined(
                        v1Shifts.find((s) => s.id === d2.fullQueueShiftId),
                        'S_FULL_Q missing from v1 /shifts/'
                    );
                    expect(v1Full.accepted_contractor_shifts.map((x) => x.contractor)).toEqual([
                        d2.actorA.contractorId,
                    ]);

                    // FIFO + real overlap on S_OPEN_Q
                    const openDetail = await queueApi.getCrmShiftQueueDetail(d2.orderId, d2.openQueueShiftId, {
                        actor: 'agent',
                    });
                    expect(openDetail.applications.map((a) => a.contractor.id)).toEqual([
                        d2.actorA.contractorId,
                        d2.actorB.contractorId,
                    ]);
                    expect(openDetail.applications[0].contractor_shift.is_overlapped).toEqual({});
                    expect(
                        Object.keys(openDetail.applications[1].contractor_shift.is_overlapped).length
                    ).toBeGreaterThan(0);

                    // Full shift assign MUST fail with 400
                    const fullAssignRes = await shiftsApi.patchOpenShiftRaw(
                        d2.actorB.contractorId,
                        { assign: [d2.csBFullId] },
                        { auth: 'agent' }
                    );
                    expect(fullAssignRes.status).toBe(400);
                    expect(JSON.stringify(fullAssignRes.data)).toContain(CRM_SHIFT_QUEUE_FULL_ERROR_SUBSTRING);

                    // Reasonless refuse on S_FULL_Q -> refused & disappears from queue
                    const refuseRes = await shiftsApi.patchOpenShiftRaw(
                        d2.actorB.contractorId,
                        { refuse: [d2.csBFullId] },
                        { auth: 'agent' }
                    );
                    expect(refuseRes.status).toBe(200);
                    expect((await shiftsApi.getContractorShiftDetail(d2.actorB.token, d2.csBFullId)).status).toBe(
                        'refused'
                    );

                    // Assign first queued candidate (A) on S_OPEN_Q -> assigned & stays in queue as full
                    const assignOpenRes = await shiftsApi.patchOpenShiftRaw(
                        d2.actorA.contractorId,
                        { assign: [d2.csAOpenId] },
                        { auth: 'agent' }
                    );
                    expect(assignOpenRes.status).toBe(200);
                    expect((await shiftsApi.getContractorShiftDetail(d2.actorA.token, d2.csAOpenId)).status).toBe(
                        'assigned'
                    );

                    const remaining = await pollUntil(
                        async () => {
                            const rows = await queueApi.getCrmShiftQueue(d2.orderId, { actor: 'agent' });
                            return rows.length === 1 && rows[0].id === d2.openQueueShiftId ? rows : null;
                        },
                        { timeoutMs: 15_000, intervalMs: 300, description: 'Phase A queue reflects refuse + assign' }
                    );
                    expect(remaining[0].is_full).toBe(true);
                    expect(remaining[0].assigned_count).toBe(1);
                    expect(remaining[0].applications_count).toBe(1);
                });
            } finally {
                await phaseACleanup.runAll();
            }

            // ── Phase B: D4 (SB on + fresh Contractor B) -> blocked assign, confirm->assign, reject ──
            const phaseBCleanup = new CleanupRegistry();
            try {
                await test.step('Phase B: seed D4 with fresh B and verify 2-step SB confirm/assign and reject', async () => {
                    const d4 = await seedSbCrmShiftQueueDataset({
                        testId: '010B',
                        cleanup: phaseBCleanup,
                    });

                    // Direct assign blocked while in security_check
                    const blocked = await shiftsApi.assignContractorShiftRaw(d4.freshB.contractorId, d4.csBConfirmId, {
                        role: 'agent',
                    });
                    expect(blocked.status).toBe(400);
                    expect(JSON.stringify(blocked.data).toLowerCase()).toContain(
                        CRM_SHIFT_QUEUE_SB_BYPASS_ERROR_SUBSTRING
                    );
                    assertNoServerInfoLeak(blocked.data);

                    // Confirm SB -> applied -> assign -> assigned
                    expect(
                        (await shiftsApi.probeSecurityCheckActionRaw(d4.csBConfirmId, 'confirm', { actor: 'agent' }))
                            .status
                    ).toBe(200);
                    expect(
                        (
                            await shiftsApi.assignContractorShiftRaw(d4.freshB.contractorId, d4.csBConfirmId, {
                                role: 'agent',
                            })
                        ).status
                    ).toBe(200);
                    expect((await shiftsApi.getContractorShiftDetail(d4.freshB.token, d4.csBConfirmId)).status).toBe(
                        'assigned'
                    );

                    // Reject SB -> refused & shift leaves queue
                    expect(
                        (await shiftsApi.probeSecurityCheckActionRaw(d4.csBRejectId, 'reject', { actor: 'agent' }))
                            .status
                    ).toBe(200);
                    expect((await shiftsApi.getContractorShiftDetail(d4.freshB.token, d4.csBRejectId)).status).toBe(
                        'refused'
                    );

                    const afterReject = await pollUntil(
                        async () => {
                            const rows = await queueApi.getCrmShiftQueue(d4.sbOrderId, { actor: 'agent' });
                            return rows.every((r) => r.id !== d4.sbRejectShiftId) ? rows : null;
                        },
                        { timeoutMs: 15_000, intervalMs: 300, description: 'Phase B S_SB_REJECT leaves queue' }
                    );
                    expect(afterReject.map((r) => r.id)).toEqual([d4.sbConfirmShiftId]);
                });
            } finally {
                await phaseBCleanup.runAll();
            }
        });
    }
);
