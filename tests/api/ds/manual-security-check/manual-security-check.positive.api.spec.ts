import { expect, test } from '@playwright/test';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { assignSecurityCheckErrorSchema } from '@shared/api/common/schemas/shift.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { MANUAL_SEC_BYPASS_ERROR_SUBSTRING } from '@shared/helpers/manualSecurityCheckCases.js';
import { seedManualSecurityCheckScenario } from '@shared/helpers/manualSecurityCheckSetup.js';
import { acquireSlotLease, defaultLeaseOwner } from '@shared/helpers/slotLease.js';

test.describe.serial('DS Manual Security Check API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23593', () => {
    test.describe(
        'Smoke manual SB confirm and reject flows',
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
            test('[API-MANUALSEC-001] Manual confirm-security-check unlocks security_check -> applied (verified in shift detail & apply-requests) and allows subsequent assign -> assigned', async () => {
                test.setTimeout(120_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-MANUALSEC-001]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const shiftsApi = new ShiftsApi();
                    try {
                        const seeded = await seedManualSecurityCheckScenario({
                            testId: '001',
                            cleanup,
                            shiftCount: 1,
                        });
                        const shiftId = seeded.sbContractorShiftIds[0];

                        // 1. Direct assign while in security_check must be blocked with 400 (#23302 / #23593)
                        const blockedAssignRes = await shiftsApi.assignContractorShiftRaw(
                            seeded.contractorId,
                            shiftId,
                            { role: 'agent' }
                        );
                        expect(blockedAssignRes.status, 'Direct assign in security_check must return 400').toBe(400);
                        const errBody = assertSchema(
                            assignSecurityCheckErrorSchema,
                            blockedAssignRes.data,
                            'PATCH open-shift assign in security_check'
                        );
                        expect(errBody.assign.join(' ')).toContain(MANUAL_SEC_BYPASS_ERROR_SUBSTRING);

                        // 2. Manual confirm-security-check transitions shift strictly to applied
                        const confirmRes = await shiftsApi.probeSecurityCheckActionRaw(shiftId, 'confirm', {
                            actor: 'agent',
                        });
                        expect(confirmRes.status, 'POST confirm-security-check must return 200').toBe(200);

                        const afterConfirm = await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shiftId);
                        expect(afterConfirm.status).toBe('applied');

                        // 3. Verify CRM apply-requests reflects updated applied status
                        const applyRequests = await shiftsApi.listApplyRequestsTypedAsCrm({ limit: 50 });
                        const matchingGroup = applyRequests.find(
                            (g) =>
                                g.order.id === seeded.sbOrderId &&
                                String(g.contractor.id) === String(seeded.contractorId)
                        );
                        expect(matchingGroup, 'Apply request group must exist in CRM list').toBeDefined();
                        const matchingShift = matchingGroup!.contractor_shifts.find((s) => s.id === shiftId);
                        expect(matchingShift?.status).toBe('applied');

                        // 4. Subsequent standard assign transitions applied -> assigned
                        const assignRes = await shiftsApi.assignContractorShiftRaw(seeded.contractorId, shiftId, {
                            role: 'agent',
                        });
                        expect(assignRes.status, 'Assign after confirm-security-check must return 200').toBe(200);

                        const afterAssign = await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shiftId);
                        expect(afterAssign.status).toBe('assigned');
                    } finally {
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });

            test('[API-MANUALSEC-002] Manual reject-security-check transitions security_check -> refused and blocks subsequent assign (400)', async () => {
                test.setTimeout(120_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-MANUALSEC-002]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const shiftsApi = new ShiftsApi();
                    try {
                        const seeded = await seedManualSecurityCheckScenario({
                            testId: '002',
                            cleanup,
                            shiftCount: 1,
                        });
                        const shiftId = seeded.sbContractorShiftIds[0];

                        const rejectRes = await shiftsApi.probeSecurityCheckActionRaw(shiftId, 'reject', {
                            actor: 'agent',
                        });
                        expect(rejectRes.status, 'POST reject-security-check must return 200').toBe(200);

                        const afterReject = await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shiftId);
                        expect(afterReject.status).toBe('refused');

                        // Subsequent assign on refused shift must fail with 400 and preserve refused status
                        const assignAfterReject = await shiftsApi.assignContractorShiftRaw(
                            seeded.contractorId,
                            shiftId,
                            { role: 'agent' }
                        );
                        expect(assignAfterReject.status, 'Assign on refused shift must return 400').toBe(400);

                        const stillRefused = await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shiftId);
                        expect(stillRefused.status).toBe('refused');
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
        'Regression multi-shift isolation and decoy precision',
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
            test('[API-MANUALSEC-003] Multi-shift isolation & decoy precision: confirm S1 and reject S2 operate strictly on target shifts without affecting sibling or decoy applied shift', async () => {
                test.setTimeout(120_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-MANUALSEC-003]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const shiftsApi = new ShiftsApi();
                    try {
                        const seeded = await seedManualSecurityCheckScenario({
                            testId: '003',
                            cleanup,
                            shiftCount: 2,
                            includeDecoyOrder: true,
                        });
                        const [shift1, shift2] = seeded.sbContractorShiftIds;
                        const decoyShiftId = seeded.decoyContractorShiftId!;

                        // 1. Confirm only S1 -> S1 becomes applied, S2 stays security_check, decoy stays applied
                        await shiftsApi.confirmSecurityCheckAsCrm(shift1);
                        expect((await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shift1)).status).toBe(
                            'applied'
                        );
                        expect((await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shift2)).status).toBe(
                            'security_check'
                        );
                        expect(
                            (await shiftsApi.getContractorShiftDetail(seeded.contractorToken, decoyShiftId)).status
                        ).toBe('applied');

                        // 2. Reject only S2 -> S2 becomes refused, S1 stays applied, decoy stays applied
                        await shiftsApi.rejectSecurityCheckAsCrm(shift2);
                        expect((await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shift1)).status).toBe(
                            'applied'
                        );
                        expect((await shiftsApi.getContractorShiftDetail(seeded.contractorToken, shift2)).status).toBe(
                            'refused'
                        );
                        expect(
                            (await shiftsApi.getContractorShiftDetail(seeded.contractorToken, decoyShiftId)).status
                        ).toBe('applied');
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
