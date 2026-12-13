import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import {
    assertNoSecurityContactLeak,
    assertPublicEndpointContainsOrder,
    CompanySecurityApi,
} from '@shared/api/ds/companySecurityApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import {
    applySecurityErrorSchema,
    companyExternalBootstrapSchema,
    type OrderSecurityShiftItem,
} from '@shared/api/ds/schemas/companySecurity.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import {
    buildKyivShiftOrderTime,
    COMPANY_PATCH_BVA_CASES,
    NIL_UUID,
    SECURITY_CHECK_60H_ERROR_TEXT,
    SECURITY_FUZZ_STRINGS,
    SECURITY_PUBLIC_ENDPOINTS,
} from '@shared/helpers/securityCheckCases.js';
import { acquireSlotLease, defaultLeaseOwner } from '@shared/helpers/slotLease.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function requireSlot1Credentials(): { phone: string; otp: string } {
    const env = getEnv();
    return {
        phone: requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
        otp: requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
    };
}

function requireSlot2Credentials(): { phone: string; otp: string } {
    const env = getEnv();
    return {
        phone: requireDefined(env.DS_CONTRACTOR_2_PHONE, 'Missing DS_CONTRACTOR_2_PHONE'),
        otp: requireDefined(env.DS_CONTRACTOR_2_OTP, 'Missing DS_CONTRACTOR_2_OTP'),
    };
}

function sortShiftsByStart(shifts: readonly OrderSecurityShiftItem[]): OrderSecurityShiftItem[] {
    return [...shifts].sort((a, b) => new Date(a.date_start).getTime() - new Date(b.date_start).getTime());
}

async function seedFreshUnverifiedContractor(
    contractorsApi: ContractorsApi,
    authApi: ToworkAuthApi,
    cleanup: CleanupRegistry
): Promise<{ token: string; categoryId: string; categoryName: string }> {
    const { phone, otp } = requireSlot2Credentials();
    await contractorsApi.deleteByPhoneIfExists(phone);
    const categories = await contractorsApi.getRandomLeafCategories(1);
    const category = requireDefined(categories[0], 'Expected at least 1 leaf category for contractor seeding');
    const generated = generateContractorData({ cityDesired: 'Київ' });
    const [firstName, ...restName] = generated.fullName.split(' ');
    const lastName = restName.join(' ') || 'Автотест';

    const { contractor } = await contractorsApi.createViaCrm({
        phone,
        first_name: firstName,
        last_name: lastName,
        city_desired: 'Київ',
        categories: [category.id],
    });
    cleanup.register(`delete temporary contractor ${contractor.id}`, async () => {
        await contractorsApi.deleteContractor(contractor.id);
    });

    const { token } = await authApi.loginContractorWithOtp(phone, otp);
    return { token, categoryId: category.id, categoryName: category.name };
}

test.describe
    .serial('DS Security Check Logic API (Negative, BVA & OWASP Security) — https://redmine.eco-n-tech.co.uk/issues/23556', () => {
    test.describe(
        'Read-only RBAC and BOLA security matrix',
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
            test('[API-SECCHECK-005] OWASP API1/API2/API5 RBAC & BOLA matrix on /v1/companies/company/{id}/ and /v1/companies/company/external/{hrUserId}/', async () => {
                test.setTimeout(60_000);
                const authApi = new ToworkAuthApi();
                const ordersApi = new OrdersApi();
                const companySecurityApi = new CompanySecurityApi();

                const hrProfile = await ordersApi.getHrProfile();
                const companyId = hrProfile.company.id;
                const hrUserId = await companySecurityApi.getHrUserId();
                const { phone, otp } = requireSlot1Credentials();
                const { token: contractorToken } = await authApi.loginContractorWithOtp(phone, otp);

                // /v1/companies/company/{id}/ GET & PATCH RBAC matrix
                const companyRoleCases = [
                    { label: 'anon', options: { actor: 'anon' as const }, expectedStatus: 401 },
                    { label: 'hr', options: { actor: 'hr' as const }, expectedStatus: 403 },
                    {
                        label: 'contractor',
                        options: { actor: 'contractor' as const, token: contractorToken },
                        expectedStatus: 403,
                    },
                ];

                for (const roleCase of companyRoleCases) {
                    const getRes = await companySecurityApi.getCompanyRaw(companyId, roleCase.options);
                    expect(
                        getRes.status,
                        `GET /v1/companies/company/{id}/ as ${roleCase.label} must return ${roleCase.expectedStatus}`
                    ).toBe(roleCase.expectedStatus);
                    assertNoServerInfoLeak(getRes.data);

                    const patchRes = await companySecurityApi.patchCompanyMultipart(
                        companyId,
                        { is_security_check_required: true },
                        roleCase.options
                    );
                    expect(
                        patchRes.status,
                        `PATCH /v1/companies/company/{id}/ as ${roleCase.label} must return ${roleCase.expectedStatus}`
                    ).toBe(roleCase.expectedStatus);
                    assertNoServerInfoLeak(patchRes.data);
                }

                // /v1/companies/company/external/{hrUserId}/ RBAC & anon field-scrubbing matrix
                const agentExtRes = await companySecurityApi.getCompanyExternalBootstrapRaw(hrUserId, {
                    actor: 'agent',
                });
                expect(agentExtRes.status, 'Agent must receive 403 on external company bootstrap').toBe(403);
                assertNoServerInfoLeak(agentExtRes.data);

                const contractorExtRes = await companySecurityApi.getCompanyExternalBootstrapRaw(hrUserId, {
                    actor: 'contractor',
                    token: contractorToken,
                });
                expect(contractorExtRes.status, 'Contractor must receive 403 on external company bootstrap').toBe(403);
                assertNoServerInfoLeak(contractorExtRes.data);

                const anonExtRes = await companySecurityApi.getCompanyExternalBootstrapRaw(hrUserId, {
                    actor: 'anon',
                });
                expect(anonExtRes.status, 'Anon must receive 200 on external company bootstrap').toBe(200);
                const anonData = assertSchema(
                    companyExternalBootstrapSchema,
                    anonExtRes.data,
                    'GET /v1/companies/company/external/{hrUserId}/ (anon)'
                );
                expect(typeof anonData.is_security_check_required).toBe('boolean');
                assertNoSecurityContactLeak(
                    anonExtRes.data,
                    [],
                    'GET /v1/companies/company/external/{hrUserId}/ (anon)'
                );
            });
        }
    );

    test.describe(
        'Smoke public security-contact leak guard',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@smoke', // level
                '@negative', // type
                '@security', // feature
            ],
        },
        () => {
            test('[API-SECCHECK-006] Public data-leak regression guard (Journal #125370): zero leak of security_name/security_contact across all 6 public endpoints for anon and contractor', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const contractorsApi = new ContractorsApi();
                const ordersApi = new OrdersApi();
                const companySecurityApi = new CompanySecurityApi();

                const hrProfile = await ordersApi.getHrProfile();
                const companyId = hrProfile.company.id;
                const snapshot = await companySecurityApi.snapshotCompanySecurity(companyId);

                const runTag = `${Date.now()}`;
                const companySentinelName = `LEAKGUARD-CO-NAME-${runTag}`;
                const companySentinelContact = `+38099111${runTag.slice(-4)}`;
                const orderSentinelName = `LEAKGUARD-ORD-NAME-${runTag}`;
                const orderSentinelContact = `+38099222${runTag.slice(-4)}`;
                const sentinels = [
                    companySentinelName,
                    companySentinelContact,
                    orderSentinelName,
                    orderSentinelContact,
                ];

                try {
                    await companySecurityApi.updateCompanySecurity(companyId, {
                        is_security_check_required: true,
                        security_name: companySentinelName,
                        security_contact: companySentinelContact,
                    });

                    const { phone, otp } = requireSlot1Credentials();
                    const { token: contractorToken } = await contractorsApi.ensureContractorSession(
                        phone,
                        otp,
                        cleanup
                    );
                    const categories = await contractorsApi.getRandomLeafCategories(1);
                    const category = requireDefined(categories[0], 'Expected at least 1 leaf category');

                    const { order } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: `API-SECCHECK-006-${runTag}`,
                        timingOverrides: { startOffsetMinutes: 120, durationHours: 2 },
                        extraPayloadFields: {
                            is_security_check_required: true,
                            security_name: orderSentinelName,
                            security_contact: orderSentinelContact,
                        },
                    });
                    cleanup.register(`hard-delete leak-guard order ${order.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(order.id);
                    });
                    await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

                    expect(SECURITY_PUBLIC_ENDPOINTS).toHaveLength(6);

                    const callers = [
                        { label: 'anon', token: null, expectedV1Status: 401 },
                        { label: 'contractor', token: contractorToken, expectedV1Status: 403 },
                    ];

                    for (const caller of callers) {
                        for (const ep of SECURITY_PUBLIC_ENDPOINTS.filter((e) => e.version === 'v1')) {
                            const res = await companySecurityApi.probePublicEndpoint(ep, order.id, caller.token);
                            expect(
                                res.status,
                                `${ep.label} as ${caller.label} must return ${caller.expectedV1Status} (MR 677 lockdown)`
                            ).toBe(caller.expectedV1Status);
                            assertNoSecurityContactLeak(res.data, sentinels, `${ep.label} (${caller.label})`);
                        }
                        for (const ep of SECURITY_PUBLIC_ENDPOINTS.filter((e) => e.version === 'v2')) {
                            const res = await companySecurityApi.probePublicEndpoint(ep, order.id, caller.token);
                            expect(res.status, `${ep.label} as ${caller.label} must return 200`).toBe(200);
                            assertPublicEndpointContainsOrder(ep, res.data, order.id, `${ep.label} (${caller.label})`);
                            assertNoSecurityContactLeak(res.data, sentinels, `${ep.label} (${caller.label})`);
                        }
                    }
                } finally {
                    await cleanup.runAll();
                    await companySecurityApi.restoreCompanySecurity(companyId, snapshot);
                }
            });
        }
    );

    test.describe(
        'Regression 60h boundary and company PATCH BVA/fuzzing',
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
            test('[API-SECCHECK-007] 60-hour boundary enforcement & atomic mixed-batch rejection: +2h, +59h, and mixed [+2h, +61h] return 400 with zero contractor shifts created', async () => {
                test.setTimeout(120_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-SECCHECK-007]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const authApi = new ToworkAuthApi();
                    const contractorsApi = new ContractorsApi();
                    const ordersApi = new OrdersApi();
                    const shiftsApi = new ShiftsApi();
                    const companySecurityApi = new CompanySecurityApi();

                    const hrProfile = await ordersApi.getHrProfile();
                    const companyId = hrProfile.company.id;
                    const snapshot = await companySecurityApi.snapshotCompanySecurity(companyId);

                    try {
                        await companySecurityApi.updateCompanySecurity(companyId, {
                            is_security_check_required: true,
                            security_name: `AQA 60h Negative ${Date.now()}`,
                            security_contact: '+380671112288',
                        });

                        const { token, categoryId, categoryName } = await seedFreshUnverifiedContractor(
                            contractorsApi,
                            authApi,
                            cleanup
                        );

                        const slot2h = buildKyivShiftOrderTime(2);
                        const slot59h = buildKyivShiftOrderTime(59);
                        const slot61h = buildKyivShiftOrderTime(61);

                        const { order } = await ordersApi.createVacancyAsHr({
                            categoryId,
                            categoryName,
                            testId: `API-SECCHECK-007-${Date.now()}`,
                            extraPayloadFields: {
                                order_time: [slot2h.orderTimeEntry, slot59h.orderTimeEntry, slot61h.orderTimeEntry],
                            },
                        });
                        cleanup.register(`hard-delete 60h-boundary order ${order.id}`, async () => {
                            await ordersApi.cleanupOrderAsCrm(order.id);
                        });
                        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

                        const shifts = sortShiftsByStart(
                            await companySecurityApi.getOrderShifts('v2', order.id, token)
                        );
                        expect(shifts).toHaveLength(3);
                        const [shift2h, shift59h, shift61h] = shifts;

                        const rejectedBatches = [
                            { label: '+2h single shift', ids: [shift2h.id], rejectedId: shift2h.id },
                            { label: '+59h single shift', ids: [shift59h.id], rejectedId: shift59h.id },
                            {
                                label: 'mixed [+2h, +61h] batch',
                                ids: [shift2h.id, shift61h.id],
                                rejectedId: shift2h.id,
                            },
                        ];

                        for (const batch of rejectedBatches) {
                            const res = await companySecurityApi.applyToShiftsRaw(token, batch.ids);
                            expect(res.status, `Apply ${batch.label} must return 400`).toBe(400);
                            assertNoServerInfoLeak(res.data);

                            const parsed = assertSchema(
                                applySecurityErrorSchema,
                                res.data,
                                `POST /v1/orders/contractor/shifts/apply/ (${batch.label})`
                            );
                            const messages = parsed.shifts[batch.rejectedId];
                            expect(
                                messages,
                                `Expected shift error entry for ${batch.rejectedId} in ${batch.label}`
                            ).toBeDefined();
                            expect(messages).toContain(SECURITY_CHECK_60H_ERROR_TEXT);
                        }

                        // Atomic guarantee: zero shifts were created for this contractor on this order
                        const myShifts = await shiftsApi.listMyShiftsForOrder(token, order.id);
                        expect(myShifts, 'Rejected and mixed batches must leave zero contractor shifts').toHaveLength(
                            0
                        );
                    } finally {
                        await cleanup.runAll();
                        await companySecurityApi.restoreCompanySecurity(companyId, snapshot);
                    }
                } finally {
                    await lease.release();
                }
            });

            test('[API-SECCHECK-008] BVA & API8 fuzzing on PATCH /v1/companies/company/{id}/: 256-char security_name -> 400, non-boolean -> 400, nil UUID -> 404, SQLi/XSS -> zero 5xx & state restored', async () => {
                test.setTimeout(60_000);
                const ordersApi = new OrdersApi();
                const companySecurityApi = new CompanySecurityApi();

                const hrProfile = await ordersApi.getHrProfile();
                const companyId = hrProfile.company.id;
                const snapshot = await companySecurityApi.snapshotCompanySecurity(companyId);

                try {
                    // 1. BVA cases must return 400 with exact error key and leave server state unchanged
                    expect(COMPANY_PATCH_BVA_CASES.length).toBeGreaterThan(0);
                    for (const bvaCase of COMPANY_PATCH_BVA_CASES) {
                        const res = await companySecurityApi.patchCompanyMultipart(companyId, bvaCase.fields, {
                            actor: 'agent',
                        });
                        expect(
                            bvaCase.expectedStatuses,
                            `BVA case "${bvaCase.label}" got status ${res.status}`
                        ).toContain(res.status);
                        assertNoServerInfoLeak(res.data);
                        expect(
                            res.data && typeof res.data === 'object' && bvaCase.expectedErrorKey in res.data,
                            `BVA case "${bvaCase.label}" must report error key "${bvaCase.expectedErrorKey}"`
                        ).toBe(true);

                        const afterRejected = await companySecurityApi.getCompany(companyId);
                        expect(afterRejected.is_security_check_required).toBe(snapshot.is_security_check_required);
                        expect(afterRejected.security_name ?? '').toBe(snapshot.security_name);
                        expect(afterRejected.security_contact ?? '').toBe(snapshot.security_contact);
                    }

                    // 2. Nil UUID must return 404
                    const nilRes = await companySecurityApi.patchCompanyMultipart(
                        NIL_UUID,
                        { is_security_check_required: true },
                        { actor: 'agent' }
                    );
                    expect(nilRes.status, 'PATCH nil UUID company must return 404').toBe(404);
                    assertNoServerInfoLeak(nilRes.data);

                    // 3. API8 fuzzing payloads on security_name must never cause 5xx or server info leak
                    expect(SECURITY_FUZZ_STRINGS.length).toBeGreaterThan(0);
                    for (const fuzz of SECURITY_FUZZ_STRINGS) {
                        const fuzzRes = await companySecurityApi.patchCompanyMultipart(
                            companyId,
                            { security_name: fuzz.value },
                            { actor: 'agent' }
                        );
                        expect([200, 400, 422], `Fuzz "${fuzz.label}" must not cause 5xx`).toContain(fuzzRes.status);
                        assertNoServerInfoLeak(fuzzRes.data);

                        const companyAfterFuzz = await companySecurityApi.getCompany(companyId);
                        expect(companyAfterFuzz.id, 'Company identity must remain intact after fuzz').toBe(companyId);
                    }
                } finally {
                    await companySecurityApi.restoreCompanySecurity(companyId, snapshot);
                }
            });
        }
    );
});
