import { expect, test } from '@playwright/test';
import { ContractorSecurityChecksApi } from '@shared/api/ds/contractorSecurityChecksApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { seedContractorSecurityChecksContext } from '@shared/helpers/contractorSecurityChecksSetup.js';
import { acquireSlotLease, defaultLeaseOwner } from '@shared/helpers/slotLease.js';
import {
    CSB_INVALID_PATCH_CASES,
    CSB_INVALID_POST_CASES,
    CSB_RBAC_CASES,
    executeCsbRbacCase,
} from '@tests/api/ds/contractor-security-checks/support/contractorSecurityChecksCases.js';

test.describe
    .serial('DS Contractor Security Checks API (Negative & Security) — https://redmine.eco-n-tech.co.uk/issues/23694', () => {
    test.describe(
        'Validation, boundary, method restrictions, and RBAC/BOLA',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@regression', // level
                '@negative', // type
                '@boundary', // type
                '@security', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-CSB-007] Data-driven invalid POST payloads return 400 and create no record', async () => {
                test.setTimeout(90_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-CSB-007]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: '007',
                            cleanup,
                        });

                        for (const c of CSB_INVALID_POST_CASES) {
                            const res = await csbApi.createRaw(ctx.contractorId, c.buildBody(ctx.companyId), {
                                actor: 'agent',
                            });
                            expect(
                                c.expectedStatuses,
                                `Case "${c.label}" expected [${c.expectedStatuses.join(',')}] got ${res.status}`
                            ).toContain(res.status);
                        }

                        const listAfter = await csbApi.list(ctx.contractorId);
                        expect(listAfter, 'Invalid POST calls must not create any security check').toEqual([]);
                    } finally {
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });

            test('[API-CSB-008] Data-driven invalid PATCH payloads return 400/404 and leave record unchanged', async () => {
                test.setTimeout(90_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-CSB-008]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: '008',
                            cleanup,
                        });

                        const seededCheck = await csbApi.create(ctx.contractorId, {
                            client: ctx.companyId,
                            status: 'pending',
                            comment: 'AQA immutable note',
                        });

                        for (const c of CSB_INVALID_PATCH_CASES) {
                            const res = await csbApi.patchRaw(
                                c.overrideContractorId ?? ctx.contractorId,
                                c.overrideCheckId ?? seededCheck.id,
                                c.body,
                                { actor: 'agent' }
                            );
                            expect(
                                c.expectedStatuses,
                                `Case "${c.label}" expected [${c.expectedStatuses.join(',')}] got ${res.status}`
                            ).toContain(res.status);
                        }

                        const listAfter = await csbApi.list(ctx.contractorId);
                        expect(listAfter).toHaveLength(1);
                        expect(listAfter[0].status).toBe('pending');
                        expect(listAfter[0].comment).toBe('AQA immutable note');
                    } finally {
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });

            test('[API-CSB-009] RBAC/BOLA matrix: anon -> 401, contractor/hr -> 403 on GET/POST/PATCH without mutating state', async () => {
                test.setTimeout(90_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-CSB-009]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: '009',
                            cleanup,
                        });

                        const seededCheck = await csbApi.create(ctx.contractorId, {
                            client: ctx.companyId,
                            status: 'pending',
                            comment: 'AQA protected check',
                        });

                        for (const c of CSB_RBAC_CASES) {
                            const res = await executeCsbRbacCase(csbApi, c, {
                                contractorId: ctx.contractorId,
                                companyId: ctx.companyId,
                                checkId: seededCheck.id,
                                contractorToken: ctx.contractorToken,
                            });

                            expect(
                                res.status,
                                `RBAC case "${c.id}" (${c.actor} ${c.method}) must return ${c.expectedStatus}`
                            ).toBe(c.expectedStatus);
                        }

                        const listAfter = await csbApi.list(ctx.contractorId);
                        expect(listAfter).toHaveLength(1);
                        expect(listAfter[0].status).toBe('pending');
                        expect(listAfter[0].comment).toBe('AQA protected check');
                    } finally {
                        await cleanup.runAll();
                    }
                } finally {
                    await lease.release();
                }
            });

            test('[API-CSB-010] DELETE /security-checks/{check_id}/ returns 405 Method Not Allowed and keeps record', async () => {
                test.setTimeout(90_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-CSB-010]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: '010',
                            cleanup,
                        });

                        const seededCheck = await csbApi.create(ctx.contractorId, {
                            client: ctx.companyId,
                            status: 'passed',
                            comment: 'AQA non-deletable check',
                        });

                        const deleteRes = await csbApi.deleteRaw(ctx.contractorId, seededCheck.id, {
                            actor: 'agent',
                        });
                        expect(deleteRes.status, 'DELETE must be disallowed with 405').toBe(405);

                        const listAfter = await csbApi.list(ctx.contractorId);
                        expect(listAfter).toHaveLength(1);
                        expect(listAfter[0].id).toBe(seededCheck.id);
                        expect(listAfter[0].status).toBe('passed');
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
