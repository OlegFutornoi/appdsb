import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorSecurityChecksApi } from '@shared/api/ds/contractorSecurityChecksApi.js';
import { contractorSecurityCheckItemSchema } from '@shared/api/ds/schemas/contractorSecurityChecks.schema.js';
import { maskSensitive } from '@shared/api/httpClient.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { seedContractorSecurityChecksContext } from '@shared/helpers/contractorSecurityChecksSetup.js';
import { acquireSlotLease, defaultLeaseOwner } from '@shared/helpers/slotLease.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';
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

            test('[API-CSB-013] Cross-contractor BOLA: PATCH contractor B URL with contractor A check_id returns 404 without mutating check A', async () => {
                test.setTimeout(90_000);
                const env = getEnv();
                const slot1Phone = requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE');

                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-CSB-013]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: '013',
                            cleanup,
                        });
                        // Strictly read-only lookup of Contractor B (slot1) — never modified or deleted.
                        const contractorBId = await csbApi.findContractorIdByPhone(slot1Phone);
                        expect(contractorBId, 'Contractor B must differ from Contractor A').not.toBe(ctx.contractorId);

                        const initialNote = 'AQA protected contractor A check';
                        const checkA = await csbApi.create(ctx.contractorId, {
                            client: ctx.companyId,
                            status: 'pending',
                            comment: initialNote,
                        });

                        const bolaRes = await csbApi.patchRaw(
                            contractorBId,
                            checkA.id,
                            { status: 'passed', comment: 'AQA BOLA tamper attempt' },
                            { actor: 'agent' }
                        );
                        expect(bolaRes.status, 'Cross-contractor PATCH with foreign check_id must return 404').toBe(
                            404
                        );
                        assertNoServerInfoLeak(bolaRes.data);

                        const listA = await csbApi.list(ctx.contractorId);
                        expect(listA).toHaveLength(1);
                        expect(listA[0].id).toBe(checkA.id);
                        expect(listA[0].status, 'Contractor A check status must remain unchanged').toBe('pending');
                        expect(listA[0].comment, 'Contractor A check comment must remain unchanged').toBe(initialNote);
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
        'Duplicate company POST boundary',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@regression', // level
                '@negative', // type
                '@boundary', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-CSB-011] Duplicate POST for same (contractor, client) performs HTTP 200 idempotent upsert without duplicate card', async () => {
                test.setTimeout(90_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-CSB-011]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const csbApi = new ContractorSecurityChecksApi();
                    try {
                        const ctx = await seedContractorSecurityChecksContext({
                            testId: '011',
                            cleanup,
                        });

                        const initialNote = 'AQA initial check before duplicate POST';
                        const created = await csbApi.create(ctx.contractorId, {
                            client: ctx.companyId,
                            status: 'pending',
                            comment: initialNote,
                        });

                        const dupRes = await csbApi.createRaw(
                            ctx.contractorId,
                            {
                                client: ctx.companyId,
                                status: 'passed',
                                comment: 'AQA duplicate POST attempt',
                            },
                            { actor: 'agent' }
                        );

                        test.info().annotations.push({
                            type: 'duplicate-post-status',
                            description: `HTTP ${dupRes.status}: ${JSON.stringify(maskSensitive(dupRes.data)).slice(0, 300)}`,
                        });

                        // Verified on dev: duplicate POST performs idempotent upsert (HTTP 200) preserving check id.
                        expect(
                            dupRes.status,
                            `Duplicate POST must upsert existing record with HTTP 200, got ${dupRes.status}`
                        ).toBe(200);
                        const upserted = assertSchema(
                            contractorSecurityCheckItemSchema,
                            dupRes.data,
                            'Duplicate POST /v1/users/crm/contractors/{id}/security-checks/'
                        );
                        expect(upserted.id, 'Upsert response must preserve existing check id').toBe(created.id);
                        expect(upserted.company.id).toBe(ctx.companyId);
                        expect(upserted.status).toBe('passed');
                        expect(upserted.is_valid).toBe(true);
                        expect(upserted.comment).toBe('AQA duplicate POST attempt');

                        const listAfter = await csbApi.list(ctx.contractorId);
                        expect(
                            listAfter,
                            'Duplicate POST must never create a second record for the same company'
                        ).toHaveLength(1);
                        expect(listAfter[0].id, 'Existing check id must be preserved').toBe(created.id);
                        expect(listAfter[0].status).toBe('passed');
                        expect(listAfter[0].comment).toBe('AQA duplicate POST attempt');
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
