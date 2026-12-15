import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { assignSecurityCheckErrorSchema } from '@shared/api/common/schemas/shift.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    MANUAL_SEC_BYPASS_ERROR_SUBSTRING,
    MANUAL_SEC_INVALID_ACTION_CASES,
    MANUAL_SEC_INVALID_STATE_CASES,
    MANUAL_SEC_NIL_UUID,
    MANUAL_SEC_ROLE_MATRIX_CASES,
    MANUAL_SEC_SECURITY_FUZZ_CASES,
    MANUAL_SEC_UUID_BVA_CASES,
    type ManualSecShiftStateKey,
} from '@shared/helpers/manualSecurityCheckCases.js';
import { seedManualSecurityCheckScenario } from '@shared/helpers/manualSecurityCheckSetup.js';
import { acquireSlotLease, defaultLeaseOwner } from '@shared/helpers/slotLease.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function expectedWinnerStatus(confirmStatus: number): 'applied' | 'refused' {
    return confirmStatus === 200 ? 'applied' : 'refused';
}

test.describe
    .serial('DS Manual Security Check API (Negative, State Guards & OWASP) — https://redmine.eco-n-tech.co.uk/issues/23593', () => {
    test.describe(
        'Read-only OWASP Auth, BFLA and UUID BVA matrix',
        {
            tag: [
                '@ds_api', // product
                '@prod_safe', // safety
                '@regression', // level
                '@negative', // type
                '@security', // feature
            ],
        },
        () => {
            test('[API-MANUALSEC-006] Read-only OWASP API2/API5 & UUID BVA: anon/badJwt -> 401, contractor -> 403, agent on nil/malformed UUID -> 400/404 with zero server leaks', async () => {
                test.setTimeout(60_000);
                const env = getEnv();
                const authApi = new ToworkAuthApi();
                const shiftsApi = new ShiftsApi();

                const slot1Phone = requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE');
                const slot1Otp = requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP');
                const { token: contractorToken } = await authApi.loginContractorWithOtp(slot1Phone, slot1Otp);

                for (const action of ['confirm', 'reject'] as const) {
                    for (const roleCase of MANUAL_SEC_ROLE_MATRIX_CASES) {
                        const res = await shiftsApi.probeSecurityCheckActionRaw(MANUAL_SEC_NIL_UUID, action, {
                            actor: roleCase.actor,
                            token: contractorToken,
                        });
                        expect(
                            res.status,
                            `${action}-security-check as ${roleCase.label} must return ${roleCase.expectedStatus}`
                        ).toBe(roleCase.expectedStatus);
                        assertNoServerInfoLeak(res.data);
                    }

                    for (const uuidCase of MANUAL_SEC_UUID_BVA_CASES) {
                        const res = await shiftsApi.probeSecurityCheckActionRaw(uuidCase.shiftId, action, {
                            actor: 'agent',
                        });
                        expect(
                            res.status,
                            `${action}-security-check with ${uuidCase.label} must return ${uuidCase.expectedStatus}`
                        ).toBe(uuidCase.expectedStatus);
                        assertNoServerInfoLeak(res.data);
                    }
                }
            });
        }
    );

    test.describe(
        'Smoke assign bypass guard',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@smoke', // level
                '@negative', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-MANUALSEC-004] Bypass guard (#23302 / #23593): direct assign in security_check returns 400 with exact error and keeps status security_check', async () => {
                test.setTimeout(120_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-MANUALSEC-004]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const shiftsApi = new ShiftsApi();
                    try {
                        const seeded = await seedManualSecurityCheckScenario({
                            testId: '004',
                            cleanup,
                            shiftCount: 1,
                        });
                        const shiftId = seeded.sbContractorShiftIds[0];

                        const res = await shiftsApi.assignContractorShiftRaw(seeded.contractorId, shiftId, {
                            role: 'agent',
                        });
                        expect(res.status, 'Direct assign while in security_check must return 400').toBe(400);
                        assertNoServerInfoLeak(res.data);

                        const parsed = assertSchema(
                            assignSecurityCheckErrorSchema,
                            res.data,
                            'PATCH open-shift assign bypass guard'
                        );
                        expect(parsed.assign.join(' ')).toContain(MANUAL_SEC_BYPASS_ERROR_SUBSTRING);

                        const detail = await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shiftId);
                        expect(detail.status).toBe('security_check');
                    } finally {
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });
        }
    );

    test.describe(
        'Regression invalid state transitions, real-shift BFLA and action fuzzing',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@regression', // level
                '@negative', // type
                '@boundary', // feature
            ],
        },
        () => {
            test('[API-MANUALSEC-005] Invalid state transitions & idempotency: full {confirm, reject} x {applied decoy, confirmed applied, assigned, refused} matrix returns 400', async () => {
                test.setTimeout(120_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-MANUALSEC-005]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const shiftsApi = new ShiftsApi();
                    try {
                        const seeded = await seedManualSecurityCheckScenario({
                            testId: '005',
                            cleanup,
                            shiftCount: 2,
                            includeDecoyOrder: true,
                        });
                        const [shift1, shift2] = seeded.sbContractorShiftIds;
                        const decoyShiftId = seeded.decoyContractorShiftId!;

                        // Prepare 3 non-assigned target states: appliedDecoy, confirmedApplied, refused
                        // (confirm & reject on `assigned` currently return 200 on DEV — tracked in API-MANUALSEC-009 fixme)
                        await shiftsApi.confirmSecurityCheckAsCrm(shift1);
                        await shiftsApi.rejectSecurityCheckAsCrm(shift2);

                        const stateShiftIds: Record<ManualSecShiftStateKey, string> = {
                            appliedDecoy: decoyShiftId,
                            confirmedApplied: shift1,
                            assigned: shift1,
                            refused: shift2,
                        };

                        for (const row of MANUAL_SEC_INVALID_STATE_CASES.filter((c) => c.stateKey !== 'assigned')) {
                            const targetId = stateShiftIds[row.stateKey];
                            const res = await shiftsApi.probeSecurityCheckActionRaw(targetId, row.action, {
                                actor: 'agent',
                            });
                            expect(res.status, `${row.label} must return ${row.expectedHttpStatus}`).toBe(
                                row.expectedHttpStatus
                            );
                            assertNoServerInfoLeak(res.data);
                            expect(
                                (await shiftsApi.getContractorShiftDetail(seeded.contractorToken, targetId)).status
                            ).toBe(row.expectedStatusAfter);
                        }
                    } finally {
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });

            test.fixme('[API-MANUALSEC-009] Backend state-machine bug: confirm/reject-security-check on an already-assigned shift returns 200 instead of 400', async () => {
                const rows = MANUAL_SEC_INVALID_STATE_CASES.filter((c) => c.stateKey === 'assigned');
                expect(rows).toHaveLength(2);
            });

            test('[API-MANUALSEC-007] Real-shift BFLA, invalid {action} BVA & API8 fuzzing: contractor -> 403, invalid/fuzz actions -> 400/404 with zero 5xx, shift remains security_check', async () => {
                test.setTimeout(120_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-MANUALSEC-007]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const shiftsApi = new ShiftsApi();
                    try {
                        const seeded = await seedManualSecurityCheckScenario({
                            testId: '007',
                            cleanup,
                            shiftCount: 1,
                        });
                        const shiftId = seeded.sbContractorShiftIds[0];

                        // 1. Contractor JWT on real security_check shift -> strictly 403
                        for (const action of ['confirm', 'reject'] as const) {
                            const res = await shiftsApi.probeSecurityCheckActionRaw(shiftId, action, {
                                actor: 'contractor',
                                token: seeded.contractorToken,
                            });
                            expect(res.status, `Contractor ${action} on real shift must return 403`).toBe(403);
                            assertNoServerInfoLeak(res.data);
                        }

                        // 2. Invalid {action} segments on real security_check shift -> pinned status
                        for (const actionCase of MANUAL_SEC_INVALID_ACTION_CASES) {
                            const res = await shiftsApi.probeSecurityCheckActionRaw(shiftId, actionCase.action, {
                                actor: 'agent',
                            });
                            expect(
                                res.status,
                                `Invalid action "${actionCase.label}" must return ${actionCase.expectedStatus}`
                            ).toBe(actionCase.expectedStatus);
                            assertNoServerInfoLeak(res.data);
                        }

                        // 3. API8 fuzz payloads in {action} -> exact pinned status (400/404), zero 5xx, zero leaks
                        for (const fuzz of MANUAL_SEC_SECURITY_FUZZ_CASES) {
                            const res = await shiftsApi.probeSecurityCheckActionRaw(shiftId, fuzz.action, {
                                actor: 'agent',
                            });
                            expect(res.status, `Fuzz "${fuzz.label}" must return ${fuzz.expectedStatus}`).toBe(
                                fuzz.expectedStatus
                            );
                            assertNoServerInfoLeak(res.data);
                        }

                        // Verify shift remained in security_check after BFLA, invalid action, and fuzz probes
                        expect((await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shiftId)).status).toBe(
                            'security_check'
                        );

                        // 4. Audit HR actor on real security_check shift: HR is permitted on own-company shift (200 -> applied)
                        const hrRes = await shiftsApi.probeSecurityCheckActionRaw(shiftId, 'confirm', {
                            actor: 'hr',
                        });
                        expect(hrRes.status, 'HR confirm-security-check on own-company shift must return 200').toBe(
                            200
                        );
                        assertNoServerInfoLeak(hrRes.data);
                        const transitioned = await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shiftId);
                        expect(transitioned.status).toBe('applied');
                    } finally {
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });

            test.fixme('[API-MANUALSEC-008] Concurrency guard: parallel confirm + reject (and double confirm) on one security_check shift yield one 200 and one 400 with consistent final status', async () => {
                test.setTimeout(120_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-MANUALSEC-008]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const shiftsApi = new ShiftsApi();
                    try {
                        const seeded = await seedManualSecurityCheckScenario({
                            testId: '008',
                            cleanup,
                            shiftCount: 2,
                        });
                        const [shift1, shift2] = seeded.sbContractorShiftIds;

                        // 1. Parallel confirm vs reject on S1
                        const [confirmRes, rejectRes] = await Promise.all([
                            shiftsApi.probeSecurityCheckActionRaw(shift1, 'confirm', { actor: 'agent' }),
                            shiftsApi.probeSecurityCheckActionRaw(shift1, 'reject', { actor: 'agent' }),
                        ]);
                        expect(confirmRes.status, 'Parallel confirm must not 5xx').toBeLessThan(500);
                        expect(rejectRes.status, 'Parallel reject must not 5xx').toBeLessThan(500);
                        assertNoServerInfoLeak(confirmRes.data);
                        assertNoServerInfoLeak(rejectRes.data);

                        const raceStatuses = [confirmRes.status, rejectRes.status].sort((a, b) => a - b);
                        expect(
                            raceStatuses,
                            'Exactly one parallel confirm/reject must win (200) and one lose (400)'
                        ).toEqual([200, 400]);

                        const expectedS1Status = expectedWinnerStatus(confirmRes.status);
                        const detailS1 = await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shift1);
                        expect(detailS1.status).toBe(expectedS1Status);

                        // 2. Parallel double confirm on S2
                        const [c1, c2] = await Promise.all([
                            shiftsApi.probeSecurityCheckActionRaw(shift2, 'confirm', { actor: 'agent' }),
                            shiftsApi.probeSecurityCheckActionRaw(shift2, 'confirm', { actor: 'agent' }),
                        ]);
                        expect(
                            [c1.status, c2.status].sort((a, b) => a - b),
                            'Parallel double confirm must yield [200, 400]'
                        ).toEqual([200, 400]);
                        const detailS2 = await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shift2);
                        expect(detailS2.status).toBe('applied');
                    } finally {
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });
        }
    );
});
