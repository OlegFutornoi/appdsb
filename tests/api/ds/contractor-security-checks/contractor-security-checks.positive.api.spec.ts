import { expect, test } from '@playwright/test';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorSecurityChecksApi } from '@shared/api/ds/contractorSecurityChecksApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { seedContractorSecurityChecksContext } from '@shared/helpers/contractorSecurityChecksSetup.js';
import { acquireSlotLease, defaultLeaseOwner } from '@shared/helpers/slotLease.js';
import {
    CSB_STATUS_TRANSITIONS,
    getKyivOffsetIsoDate,
    getKyivTodayIsoDate,
} from '@tests/api/ds/contractor-security-checks/support/contractorSecurityChecksCases.js';

test.describe
    .serial('DS Contractor Security Checks API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23694', () => {
    test.describe(
        'Smoke CRUD, transitions, and failed cascade',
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
            test('[API-CSB-001] Empty list for fresh contractor, POST passed without check_date defaults to today and is_valid=true', async () => {
                test.setTimeout(90_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-CSB-001]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: '001',
                            cleanup,
                        });

                        const initialList = await csbApi.list(ctx.contractorId);
                        expect(initialList, 'Fresh contractor must have 0 security checks').toEqual([]);

                        const comment = 'AQA initial passed check';
                        const created = await csbApi.create(ctx.contractorId, {
                            client: ctx.companyId,
                            status: 'passed',
                            comment,
                        });

                        expect(created.company.id).toBe(ctx.companyId);
                        expect(created.company.name).toBe(ctx.companyName);
                        expect(created.status).toBe('passed');
                        expect(created.check_date).toBe(getKyivTodayIsoDate());
                        expect(created.is_valid).toBe(true);
                        expect(created.comment).toBe(comment);

                        const afterList = await csbApi.list(ctx.contractorId);
                        expect(afterList).toHaveLength(1);
                        expect(afterList[0].id).toBe(created.id);
                        expect(afterList[0].status).toBe('passed');
                        expect(afterList[0].is_valid).toBe(true);
                        expect(afterList[0].comment).toBe(comment);
                    } finally {
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });

            test('[API-CSB-002] POST pending with date/comment then PATCH pending -> passed -> failed -> passed preserves id', async () => {
                test.setTimeout(90_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-CSB-002]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: '002',
                            cleanup,
                        });

                        const initialDate = getKyivOffsetIsoDate(-1);
                        const created = await csbApi.create(ctx.contractorId, {
                            client: ctx.companyId,
                            status: 'pending',
                            check_date: initialDate,
                            comment: 'AQA pending check',
                        });
                        expect(created.status).toBe('pending');
                        expect(created.check_date).toBe(initialDate);
                        expect(created.is_valid).toBe(false);

                        for (const nextStatus of CSB_STATUS_TRANSITIONS) {
                            const updated = await csbApi.patch(ctx.contractorId, created.id, {
                                status: nextStatus,
                                comment: `AQA transition -> ${nextStatus}`,
                            });
                            expect(updated.id, 'PATCH must preserve security check id').toBe(created.id);
                            expect(updated.status).toBe(nextStatus);
                            expect(updated.comment).toBe(`AQA transition -> ${nextStatus}`);
                            expect(updated.is_valid).toBe(nextStatus === 'passed');
                        }

                        const finalList = await csbApi.list(ctx.contractorId);
                        expect(finalList).toHaveLength(1);
                        expect(finalList[0].id).toBe(created.id);
                        expect(finalList[0].status).toBe('passed');
                        expect(finalList[0].is_valid).toBe(true);
                    } finally {
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });

            test('[API-CSB-006] PATCH status=failed refuses SB shift (D4) while decoy non-SB shift (D5) stays applied', async () => {
                test.setTimeout(150_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-CSB-006]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    const shiftsApi = new ShiftsApi();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: '006',
                            cleanup,
                            seedSbOrder: true,
                            applyToSbOrder: true,
                            includeDecoyOrder: true,
                        });

                        const checksBefore = await csbApi.list(ctx.contractorId);
                        const companyCheck = checksBefore.find((c) => c.company.id === ctx.companyId);
                        expect(companyCheck, 'Applying to SB order must create/update pending check').toBeDefined();
                        expect(companyCheck!.status).toBe('pending');

                        const failedCheck = await csbApi.patch(ctx.contractorId, companyCheck!.id, {
                            status: 'failed',
                            comment: 'AQA SB rejected contractor',
                        });
                        expect(failedCheck.status).toBe('failed');
                        expect(failedCheck.is_valid).toBe(false);

                        const sbShiftAfter = await shiftsApi.getContractorShiftDetail(
                            ctx.contractorToken,
                            ctx.sbContractorShiftId!
                        );
                        expect(sbShiftAfter.status, 'SB shift must be refused when check fails').toBe('refused');

                        const decoyShiftAfter = await shiftsApi.getContractorShiftDetail(
                            ctx.contractorToken,
                            ctx.decoyContractorShiftId!
                        );
                        expect(decoyShiftAfter.status, 'Decoy non-SB shift must remain applied').toBe('applied');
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
        'Regression comment handling, expiry, and auto-pending on apply',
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
            test('[API-CSB-003] PATCH comment/date preserves status; status+comment preserves comment; status without comment clears it', async () => {
                test.setTimeout(90_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-CSB-003]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: '003',
                            cleanup,
                        });

                        const created = await csbApi.create(ctx.contractorId, {
                            client: ctx.companyId,
                            status: 'pending',
                            comment: 'Initial comment',
                        });

                        const customDate = getKyivOffsetIsoDate(-2);
                        const afterMetaPatch = await csbApi.patch(ctx.contractorId, created.id, {
                            check_date: customDate,
                            comment: 'Updated comment only',
                        });
                        expect(afterMetaPatch.status, 'Updating comment/date must preserve status').toBe('pending');
                        expect(afterMetaPatch.check_date).toBe(customDate);
                        expect(afterMetaPatch.comment).toBe('Updated comment only');

                        const afterStatusWithComment = await csbApi.patch(ctx.contractorId, created.id, {
                            status: 'passed',
                            comment: 'Passed with note',
                        });
                        expect(afterStatusWithComment.status).toBe('passed');
                        expect(afterStatusWithComment.comment).toBe('Passed with note');

                        const afterStatusWithoutComment = await csbApi.patch(ctx.contractorId, created.id, {
                            status: 'failed',
                        });
                        expect(afterStatusWithoutComment.status).toBe('failed');
                        expect(
                            afterStatusWithoutComment.comment,
                            'PATCH changing status without comment must clear comment'
                        ).toBe('');
                    } finally {
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });

            test('[API-CSB-004] Expired check (passed + old check_date) and renewal to passed with today date', async () => {
                test.setTimeout(90_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-CSB-004]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: '004',
                            cleanup,
                        });

                        const oldDate = '2020-01-15';
                        const created = await csbApi.create(ctx.contractorId, {
                            client: ctx.companyId,
                            status: 'passed',
                            check_date: oldDate,
                            comment: 'AQA old passed check',
                        });

                        expect(created.status).toBe('passed');
                        expect(created.check_date).toBe(oldDate);
                        expect(
                            created.is_valid,
                            'Old passed check must be valid iff valid_until is null (indefinite TTL)'
                        ).toBe(created.valid_until === null);

                        const today = getKyivTodayIsoDate();
                        const renewed = await csbApi.patch(ctx.contractorId, created.id, {
                            status: 'passed',
                            check_date: today,
                            comment: 'AQA renewed check',
                        });
                        expect(renewed.status).toBe('passed');
                        expect(renewed.check_date).toBe(today);
                        expect(renewed.is_valid).toBe(true);
                    } finally {
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });

            test('[API-CSB-005] Applying to SB shift auto-sets security check status=pending and clears old comment', async () => {
                test.setTimeout(150_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-CSB-005]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    const shiftsApi = new ShiftsApi();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: '005',
                            cleanup,
                            seedSbOrder: true,
                            applyToSbOrder: false,
                        });

                        const failedCheck = await csbApi.create(ctx.contractorId, {
                            client: ctx.companyId,
                            status: 'failed',
                            comment: 'AQA stale failure comment',
                        });
                        expect(failedCheck.status).toBe('failed');
                        expect(failedCheck.comment).toBe('AQA stale failure comment');

                        const csId = await shiftsApi.applyToShiftAsContractor(
                            ctx.contractorToken,
                            ctx.sbShiftId!,
                            ctx.sbOrderId!
                        );
                        const shiftDetail = await shiftsApi.getContractorShiftDetail(ctx.contractorToken, csId);
                        expect(shiftDetail.status).toBe('security_check');

                        const afterApplyList = await csbApi.list(ctx.contractorId);
                        const updatedCheck = afterApplyList.find((c) => c.company.id === ctx.companyId);
                        expect(updatedCheck).toBeDefined();
                        expect(updatedCheck!.id).toBe(failedCheck.id);
                        expect(updatedCheck!.status).toBe('pending');
                        expect(updatedCheck!.comment, 'Auto-pending on apply must clear previous comment').toBe('');
                    } finally {
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });

            test('[API-CSB-012] Multi-company isolation: updating Company A to failed leaves Company B check passed and valid', async () => {
                test.setTimeout(90_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-CSB-012]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: '012',
                            cleanup,
                        });
                        const companyB = await csbApi.findSecondCompany(ctx.companyId);
                        expect(companyB.id, 'Company B must differ from Company A').not.toBe(ctx.companyId);

                        const noteA = 'AQA company A initial passed';
                        const noteB = 'AQA company B decoy passed';
                        const checkA = await csbApi.create(ctx.contractorId, {
                            client: ctx.companyId,
                            status: 'passed',
                            comment: noteA,
                        });
                        const checkB = await csbApi.create(ctx.contractorId, {
                            client: companyB.id,
                            status: 'passed',
                            comment: noteB,
                        });

                        const updatedA = await csbApi.patch(ctx.contractorId, checkA.id, {
                            status: 'failed',
                            comment: 'AQA company A failed',
                        });
                        expect(updatedA.id).toBe(checkA.id);
                        expect(updatedA.status).toBe('failed');
                        expect(updatedA.is_valid).toBe(false);

                        const afterList = await csbApi.list(ctx.contractorId);
                        expect(afterList).toHaveLength(2);
                        const persistedA = afterList.find((c) => c.company.id === ctx.companyId);
                        const persistedB = afterList.find((c) => c.company.id === companyB.id);
                        expect(persistedA, 'Company A check must exist').toBeDefined();
                        expect(persistedB, 'Company B check must exist').toBeDefined();
                        expect(persistedA!.id).toBe(checkA.id);
                        expect(persistedA!.status).toBe('failed');
                        expect(persistedA!.is_valid).toBe(false);
                        expect(persistedB!.id).toBe(checkB.id);
                        expect(persistedB!.status, 'Company B check must remain passed').toBe('passed');
                        expect(persistedB!.is_valid, 'Company B check must remain valid').toBe(true);
                        expect(persistedB!.comment, 'Company B comment must remain untouched').toBe(noteB);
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
