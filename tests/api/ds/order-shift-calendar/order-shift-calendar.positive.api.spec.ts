import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { ShiftQueueApi } from '@shared/api/ds/shiftQueueApi.js';
import { maskSensitive } from '@shared/api/httpClient.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { toKyivCalendarDateFromIso } from '@shared/helpers/feedCalendarCases.js';
import {
    extractOrderShiftId,
    seedOrderShiftCalendarMultiDay,
    seedOrderShiftCalendarSecurityScenario,
    seedOrderShiftCalendarStatusScenario,
} from '@shared/helpers/orderShiftCalendarCases.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { acquireSlotLease } from '@shared/helpers/slotLease.js';

test.describe('DS Order Shift Calendar API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23609', () => {
    test.describe.configure({ mode: 'serial' });

    let cleanup: CleanupRegistry;
    let contractorsApi: ContractorsApi;
    let queueApi: ShiftQueueApi;
    let shiftsApi: ShiftsApi;

    test.beforeEach(() => {
        cleanup = new CleanupRegistry();
        contractorsApi = new ContractorsApi();
        queueApi = new ShiftQueueApi();
        shiftsApi = new ShiftsApi();
    });

    test.afterEach(async () => {
        await cleanup.runAll();
    });

    test.describe(
        'Smoke shift calendar contracts',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@smoke', // level
                '@positive', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-SHIFTCAL-001] Multi-day batch apply persistence and date_start/date_end gap & post-overnight filtering', async () => {
                test.setTimeout(90_000);
                const env = getEnv();
                const lease = await acquireSlotLease('ds-contractor-2');
                try {
                    const actorB = await contractorsApi.ensureContractorSession(
                        env.DS_CONTRACTOR_2_PHONE!,
                        env.DS_CONTRACTOR_2_OTP!,
                        cleanup
                    );
                    const seeded = await seedOrderShiftCalendarMultiDay(cleanup);

                    // All 7 scheduled dates appear in v2 shifts grouped by Kyiv start date, excluding gap/phantom days
                    const kyivStartDates = new Set(seeded.shifts.map((s) => toKyivCalendarDateFromIso(s.date_start)));
                    for (const scheduledDate of seeded.scheduledDates) {
                        expect(kyivStartDates.has(scheduledDate), `Expected scheduled date ${scheduledDate}`).toBe(
                            true
                        );
                    }
                    for (const emptyDate of [...seeded.gapDates, seeded.postOvernightPhantomDate]) {
                        expect(kyivStartDates.has(emptyDate), `Expected no shift starting on ${emptyDate}`).toBe(false);
                    }

                    // Pure gap day (Day+4) returns 0 shifts via ?date_start=&date_end=
                    const pureGap = await queueApi.getV2OrderShifts(seeded.orderId, {
                        actor: 'contractor',
                        token: actorB.token,
                        query: { date_start: seeded.gapDates[0], date_end: seeded.gapDates[0] },
                    });
                    expect(pureGap, `Expected 0 shifts on pure gap date ${seeded.gapDates[0]}`).toHaveLength(0);

                    // Post-overnight dates (Day+10, Day+12) never emit a shift starting on those dates
                    for (const postNightDate of [seeded.gapDates[1], seeded.postOvernightPhantomDate]) {
                        const postNight = await queueApi.getV2OrderShifts(seeded.orderId, {
                            actor: 'contractor',
                            token: actorB.token,
                            query: { date_start: postNightDate, date_end: postNightDate },
                        });
                        for (const s of postNight) {
                            expect(s.is_night).toBe(seeded.expectedNightByShiftId.get(s.id));
                            expect(seeded.expectedNightByShiftId.has(s.id)).toBe(true);
                            expect(toKyivCalendarDateFromIso(s.date_start)).not.toBe(postNightDate);
                        }
                    }

                    // Batch apply across Day+3 daytime + Day+5 evening
                    const selectedIds = [...seeded.daytimeShiftIds, seeded.eveningShiftId];
                    const applyRes = await queueApi.applyToShiftsRaw(actorB.token, selectedIds);
                    expect(applyRes.status, JSON.stringify(maskSensitive(applyRes.data)).slice(0, 500)).toBe(200);

                    const myShifts = await shiftsApi.listMyShiftsForOrder(actorB.token, seeded.orderId);
                    expect(myShifts).toHaveLength(selectedIds.length);
                    const appliedShiftIds = myShifts.map(extractOrderShiftId);
                    for (const id of selectedIds) {
                        expect(appliedShiftIds).toContain(id);
                    }
                } finally {
                    await lease.release();
                }
            });

            test('[API-SHIFTCAL-002] 60h security check can_apply gating, negative control, and CRM confirm unlock lifecycle', async () => {
                test.setTimeout(90_000);
                const lease = await acquireSlotLease('ds-contractor-2');
                let restoreSecurity: (() => Promise<void>) | undefined;
                try {
                    const seeded = await seedOrderShiftCalendarSecurityScenario(cleanup);
                    restoreSecurity = seeded.restoreSecurity;

                    expect(seeded.blockedShift.can_apply).toBe(false);
                    expect(seeded.allowedShift.can_apply).toBe(true);
                    expect(seeded.negativeControlShift.can_apply).toBe(true);

                    // Apply to >=60h shift -> lands in status='security_check'
                    const applyRes = await queueApi.applyToShiftsRaw(seeded.contractorB.token, [
                        seeded.allowedShift.id,
                    ]);
                    expect(applyRes.status).toBe(200);

                    const beforeConfirm = await shiftsApi.listMyShiftsForOrder(
                        seeded.contractorB.token,
                        seeded.securityOrderId
                    );
                    expect(beforeConfirm.length).toBeGreaterThan(0);
                    expect(beforeConfirm[0].status).toBe('security_check');

                    // Confirm security check as CRM
                    await shiftsApi.confirmSecurityCheckAsCrm(beforeConfirm[0].id);

                    // Both <60h shift unlocks (can_apply=true) AND Day+4 transitions out of security_check
                    const unlocked = await pollUntil(
                        async () => {
                            const list = await queueApi.getV2OrderShifts(seeded.securityOrderId, {
                                actor: 'contractor',
                                token: seeded.contractorB.token,
                            });
                            const blocked = list.find((s) => s.id === seeded.blockedShift.id);
                            return blocked?.can_apply === true ? blocked : null;
                        },
                        {
                            timeoutMs: 15_000,
                            intervalMs: 500,
                            description: '<60h shift can_apply unlocks after CRM confirm',
                        }
                    );
                    expect(unlocked.can_apply).toBe(true);

                    const afterConfirm = await shiftsApi.listMyShiftsForOrder(
                        seeded.contractorB.token,
                        seeded.securityOrderId
                    );
                    expect(afterConfirm[0].status).not.toBe('security_check');

                    // Applying to previously blocked <60h shift now succeeds with 200
                    const applyUnlockedRes = await queueApi.applyToShiftsRaw(seeded.contractorB.token, [
                        seeded.blockedShift.id,
                    ]);
                    expect(applyUnlockedRes.status).toBe(200);
                } finally {
                    await restoreSecurity?.();
                    await lease.release();
                }
            });
        }
    );

    test.describe(
        'Regression shift calendar status & classification contracts',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@regression', // level
                '@positive', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-SHIFTCAL-003] 3-status + same-day mixed-status shifts/my parity and Actor A/B BOLA isolation', async () => {
                test.setTimeout(90_000);
                const env = getEnv();
                const lease = await acquireSlotLease('ds-contractor-2');
                try {
                    const actorA = await contractorsApi.ensureContractorSession(
                        env.DS_CONTRACTOR_1_PHONE!,
                        env.DS_CONTRACTOR_1_OTP!,
                        cleanup
                    );
                    const actorB = await contractorsApi.ensureContractorSession(
                        env.DS_CONTRACTOR_2_PHONE!,
                        env.DS_CONTRACTOR_2_OTP!,
                        cleanup
                    );
                    const seeded = await seedOrderShiftCalendarStatusScenario(cleanup, actorA, actorB);

                    const actorBShifts = await shiftsApi.listMyShiftsForOrder(actorB.token, seeded.orderId);
                    expect(actorBShifts).toHaveLength(4);

                    const byShiftId = new Map(actorBShifts.map((s) => [extractOrderShiftId(s), s]));
                    expect(byShiftId.get(seeded.confirmedShift.id)?.status).toBe('assigned');
                    expect(byShiftId.get(seeded.sameDayPendingShift.id)?.status).toBe('applied');
                    expect(byShiftId.get(seeded.pendingFreeShift.id)?.status).toBe('applied');
                    expect(byShiftId.get(seeded.queuedFullShift.id)?.status).toBe('applied');

                    const v2Shifts = await queueApi.getV2OrderShifts(seeded.orderId, {
                        actor: 'contractor',
                        token: actorB.token,
                    });
                    const v2ById = new Map(v2Shifts.map((s) => [s.id, s]));
                    expect(v2ById.get(seeded.pendingFreeShift.id)?.is_full).toBe(false);
                    expect(v2ById.get(seeded.pendingFreeShift.id)?.assigned_count).toBe(0);
                    expect(v2ById.get(seeded.pendingFreeShift.id)?.applications_count).toBe(1);
                    expect(v2ById.get(seeded.queuedFullShift.id)?.is_full).toBe(true);
                    expect(v2ById.get(seeded.queuedFullShift.id)?.assigned_count).toBe(1);
                    expect(v2ById.get(seeded.queuedFullShift.id)?.applications_count).toBe(1);

                    // BOLA: Actor A must only see Actor A's own shift, never Actor B's confirmed/pending shifts
                    const actorAShifts = await shiftsApi.listMyShiftsForOrder(actorA.token, seeded.orderId);
                    expect(actorAShifts).toHaveLength(1);
                    const actorAShiftIds = actorAShifts.map(extractOrderShiftId);
                    expect(actorAShiftIds).toContain(seeded.queuedFullShift.id);
                    expect(actorAShiftIds).not.toContain(seeded.confirmedShift.id);
                    expect(actorAShiftIds).not.toContain(seeded.sameDayPendingShift.id);
                    expect(actorAShiftIds).not.toContain(seeded.pendingFreeShift.id);
                } finally {
                    await lease.release();
                }
            });

            test('[API-SHIFTCAL-004] Day vs evening vs overnight is_night classification boundaries', async () => {
                test.setTimeout(90_000);
                const env = getEnv();
                const lease = await acquireSlotLease('ds-contractor-2');
                try {
                    const actorB = await contractorsApi.ensureContractorSession(
                        env.DS_CONTRACTOR_2_PHONE!,
                        env.DS_CONTRACTOR_2_OTP!,
                        cleanup
                    );
                    const seeded = await seedOrderShiftCalendarMultiDay(cleanup);
                    const authShifts = await queueApi.getV2OrderShifts(seeded.orderId, {
                        actor: 'contractor',
                        token: actorB.token,
                    });

                    for (const [label, list] of [
                        ['anon', seeded.shifts],
                        ['contractor', authShifts],
                    ] as const) {
                        const byId = new Map(list.map((s) => [s.id, s]));
                        expect(byId.size).toBe(seeded.expectedNightByShiftId.size);
                        for (const [shiftId, expectedNight] of seeded.expectedNightByShiftId) {
                            expect(byId.get(shiftId)?.is_night, `${label} shift ${shiftId}`).toBe(expectedNight);
                        }
                    }

                    // Post-overnight Day+12 has zero shifts starting on Day+12
                    const day12 = await queueApi.getV2OrderShifts(seeded.orderId, {
                        actor: 'anon',
                        query: {
                            date_start: seeded.postOvernightPhantomDate,
                            date_end: seeded.postOvernightPhantomDate,
                        },
                    });
                    for (const s of day12) {
                        expect(seeded.expectedNightByShiftId.has(s.id)).toBe(true);
                        expect(s.is_night).toBe(seeded.expectedNightByShiftId.get(s.id));
                        expect(toKyivCalendarDateFromIso(s.date_start)).not.toBe(seeded.postOvernightPhantomDate);
                    }

                    // Overnight shift is applyable (200)
                    const applyNight = await queueApi.applyToShiftsRaw(actorB.token, [seeded.overnightShiftIds[0]]);
                    expect(applyNight.status, JSON.stringify(maskSensitive(applyNight.data)).slice(0, 500)).toBe(200);
                } finally {
                    await lease.release();
                }
            });
        }
    );
});
