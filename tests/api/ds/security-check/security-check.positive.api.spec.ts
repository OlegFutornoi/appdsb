import { expect, test } from '@playwright/test';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { buildKyivShiftOrderTime } from '@shared/helpers/securityCheckCases.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { acquireSlotLease, defaultLeaseOwner } from '@shared/helpers/slotLease.js';
import {
    buildWeekendReferenceShifts,
    seedFreshUnverifiedContractor,
    sortShiftsByStart,
} from './support/workingHours.js';

test.describe.serial('DS Security Check Logic API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23556', () => {
    test.describe(
        'Smoke positive security check flows',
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
            test('[API-SECCHECK-009] Working-hour cutoff ignores weekends and starts weekend applications from Monday 00:00 Kyiv time', async () => {
                test.setTimeout(90_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-SECCHECK-009]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const authApi = new ToworkAuthApi();
                    const contractorsApi = new ContractorsApi();
                    const ordersApi = new OrdersApi();
                    const securityApi = new CompanySecurityApi();
                    const companyId = (await ordersApi.getHrProfile()).company.id;
                    const snapshot = await securityApi.snapshotCompanySecurity(companyId);
                    try {
                        await securityApi.updateCompanySecurity(companyId, {
                            is_security_check_required: true,
                            security_name: `AQA weekday cutoff ${Date.now()}`,
                            security_contact: '+380671112299',
                        });
                        const { token, categoryId, categoryName } = await seedFreshUnverifiedContractor(
                            contractorsApi,
                            authApi,
                            cleanup,
                            2
                        );
                        const weekendShifts = buildWeekendReferenceShifts();
                        const { order } = await ordersApi.createVacancyAsHr({
                            categoryId,
                            categoryName,
                            testId: `API-SECCHECK-009-${Date.now()}`,
                            extraPayloadFields: {
                                order_time: weekendShifts.map((shift) => shift.orderTimeEntry),
                            },
                        });
                        cleanup.register(`hard-delete order ${order.id}`, async () => {
                            await ordersApi.cleanupOrderAsCrm(order.id);
                        });
                        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
                        const shifts = sortShiftsByStart(await securityApi.getOrderShifts('v2', order.id, token));
                        expect(shifts.map((shift) => new Date(shift.date_start).toISOString())).toEqual(
                            weekendShifts.map((shift) => shift.startUtc)
                        );
                        expect
                            .soft(
                                shifts.map((shift) => shift.can_apply),
                                'Eligibility at 59:59 / 60:00 / 60:01'
                            )
                            .toEqual([false, true, true]);
                        const earlyApply = await securityApi.applyToShiftsRaw(token, [shifts[0].id]);
                        expect.soft(earlyApply.status, 'Apply at 59:59').toBe(400);
                        const shiftsApi = new ShiftsApi();
                        const contractorShiftId = await shiftsApi.applyToShiftAsContractor(
                            token,
                            shifts[2].id,
                            order.id
                        );
                        const appliedShift = await shiftsApi.getContractorShiftDetail(token, contractorShiftId);
                        expect(appliedShift.status).toBe('security_check');
                    } finally {
                        await cleanup.runAll();
                        await securityApi.restoreCompanySecurity(companyId, snapshot);
                    }
                } finally {
                    await lease.release();
                }
            });

            test('[API-SECCHECK-001] Multipart PATCH /v1/companies/company/{id}/ persists security settings, preserves unset fields on partial PATCH, and exposes all 3 fields to own HR bootstrap', async () => {
                test.setTimeout(60_000);
                const ordersApi = new OrdersApi();
                const companySecurityApi = new CompanySecurityApi();

                const hrProfile = await ordersApi.getHrProfile();
                const companyId = hrProfile.company.id;
                const hrUserId = await companySecurityApi.getHrUserId();
                const snapshot = await companySecurityApi.snapshotCompanySecurity(companyId);

                const runTag = `${Date.now()}`;
                const initialName = `AQA Security Lead ${runTag}`;
                const initialContact = '+380671112233';
                const updatedName = `AQA Security Updated ${runTag}`;

                try {
                    const patched = await companySecurityApi.updateCompanySecurity(companyId, {
                        is_security_check_required: true,
                        security_name: initialName,
                        security_contact: initialContact,
                    });
                    expect(patched.is_security_check_required).toBe(true);
                    expect(patched.security_name).toBe(initialName);
                    expect(patched.security_contact).toBe(initialContact);

                    // Partial PATCH: omit is_security_check_required & security_contact -> both must be preserved
                    const partial = await companySecurityApi.updateCompanySecurity(companyId, {
                        security_name: updatedName,
                    });
                    expect(partial.is_security_check_required).toBe(true);
                    expect(partial.security_name).toBe(updatedName);
                    expect(partial.security_contact).toBe(initialContact);

                    // GET persistence check
                    const persisted = await companySecurityApi.getCompany(companyId);
                    expect(persisted.is_security_check_required).toBe(true);
                    expect(persisted.security_name).toBe(updatedName);
                    expect(persisted.security_contact).toBe(initialContact);

                    // HR bootstrap check
                    const hrBootstrap = await companySecurityApi.getCompanyExternalBootstrap(hrUserId, {
                        actor: 'hr',
                    });
                    expect(hrBootstrap.is_security_check_required).toBe(true);
                    expect(hrBootstrap.security_name).toBe(updatedName);
                    expect(hrBootstrap.security_contact).toBe(initialContact);
                } finally {
                    await companySecurityApi.restoreCompanySecurity(companyId, snapshot);
                }
            });

            test('[API-SECCHECK-004] 60-hour rule lifecycle: unverified contractor sees can_apply false (<60h) / true (>=60h), +110h apply lands in security_check, and CRM confirm unlocks +2h shift immediately', async () => {
                test.setTimeout(120_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-SECCHECK-004]'));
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
                            security_name: `AQA 60h Guard ${Date.now()}`,
                            security_contact: '+380671112244',
                        });

                        const { token, categoryId, categoryName } = await seedFreshUnverifiedContractor(
                            contractorsApi,
                            authApi,
                            cleanup,
                            2
                        );

                        const slot2h = buildKyivShiftOrderTime(2);
                        const slot59h = buildKyivShiftOrderTime(59);
                        const slot110h = buildKyivShiftOrderTime(110);

                        const { order } = await ordersApi.createVacancyAsHr({
                            categoryId,
                            categoryName,
                            testId: `API-SECCHECK-004-${Date.now()}`,
                            extraPayloadFields: {
                                order_time: [slot2h.orderTimeEntry, slot59h.orderTimeEntry, slot110h.orderTimeEntry],
                            },
                        });
                        cleanup.register(`hard-delete order ${order.id}`, async () => {
                            await ordersApi.cleanupOrderAsCrm(order.id);
                        });
                        await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

                        // Verify contractor eligibility using the mobile shifts endpoint
                        for (const version of ['v2'] as const) {
                            const shifts = sortShiftsByStart(
                                await companySecurityApi.getOrderShifts(version, order.id, token)
                            );
                            expect(shifts, `${version} shifts must contain all 3 seeded shifts`).toHaveLength(3);
                            expect(shifts[0].can_apply, `${version} +2h shift must have can_apply=false`).toBe(false);
                            expect(shifts[1].can_apply, `${version} +59h shift must have can_apply=false`).toBe(false);
                            expect(shifts[2].can_apply, `${version} +110h shift must have can_apply=true`).toBe(true);
                        }

                        const v2Before = sortShiftsByStart(
                            await companySecurityApi.getOrderShifts('v2', order.id, token)
                        );
                        const shift2h = v2Before[0];
                        const shift110h = v2Before[2];

                        // Apply to +110h shift -> 200 and lands in security_check
                        const contractorShiftId = await shiftsApi.applyToShiftAsContractor(
                            token,
                            shift110h.id,
                            order.id
                        );
                        const shiftDetail = await shiftsApi.getContractorShiftDetail(token, contractorShiftId);
                        expect(shiftDetail.status, '+110h shift apply must enter security_check').toBe(
                            'security_check'
                        );

                        // CRM confirms security check
                        await shiftsApi.confirmSecurityCheckAsCrm(contractorShiftId);

                        // Contractor shifts must immediately flip +2h and +59h to can_apply=true
                        for (const version of ['v2'] as const) {
                            const shiftsAfter = sortShiftsByStart(
                                await companySecurityApi.getOrderShifts(version, order.id, token)
                            );
                            expect(shiftsAfter).toHaveLength(3);
                            expect(shiftsAfter[0].can_apply, `${version} +2h shift must unlock after confirm`).toBe(
                                true
                            );
                            expect(shiftsAfter[1].can_apply, `${version} +59h shift must unlock after confirm`).toBe(
                                true
                            );
                        }

                        // Applying to +2h shift must now succeed with 200
                        const apply2hRes = await companySecurityApi.applyToShiftsRaw(token, [shift2h.id]);
                        expect(apply2hRes.status, 'Applying to +2h shift after security confirm must return 200').toBe(
                            200
                        );
                    } finally {
                        await cleanup.runAll();
                        await companySecurityApi.restoreCompanySecurity(companyId, snapshot);
                    }
                } finally {
                    await lease.release();
                }
            });
        }
    );

    test.describe(
        'Regression positive security check flows',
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
            test('[API-SECCHECK-002] POST /v1/orders/external/ inherits company security defaults across HR and CRM views, and POST /v1/orders/order/{id}/clone/ preserves all 3 security fields', async () => {
                test.setTimeout(60_000);
                const cleanup = new CleanupRegistry();
                const contractorsApi = new ContractorsApi();
                const ordersApi = new OrdersApi();
                const companySecurityApi = new CompanySecurityApi();

                const hrProfile = await ordersApi.getHrProfile();
                const companyId = hrProfile.company.id;
                const snapshot = await companySecurityApi.snapshotCompanySecurity(companyId);

                const runTag = `${Date.now()}`;
                const expectedName = `AQA Inherit Lead ${runTag}`;
                const expectedContact = '+380671112255';

                try {
                    await companySecurityApi.updateCompanySecurity(companyId, {
                        is_security_check_required: true,
                        security_name: expectedName,
                        security_contact: expectedContact,
                    });

                    const categories = await contractorsApi.getRandomLeafCategories(1);
                    const category = requireDefined(categories[0], 'Expected at least 1 leaf category');

                    const { order } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: `API-SECCHECK-002-${runTag}`,
                        timingOverrides: { startOffsetMinutes: 120, durationHours: 2 },
                    });
                    cleanup.register(`hard-delete source order ${order.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(order.id);
                    });

                    const hrOrder = await companySecurityApi.getHrOrderDetail(order.id);
                    expect(hrOrder.is_security_check_required).toBe(true);
                    expect(hrOrder.security_name).toBe(expectedName);
                    expect(hrOrder.security_contact).toBe(expectedContact);

                    const crmOrder = await companySecurityApi.getCrmAgentOrderDetail(order.id);
                    expect(crmOrder.is_security_check_required).toBe(true);
                    expect(crmOrder.security_name).toBe(expectedName);
                    expect(crmOrder.security_contact).toBe(expectedContact);

                    const cloned = await ordersApi.cloneOrderAsCrm(order.id);
                    cleanup.register(`hard-delete cloned order ${cloned.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(cloned.id);
                    });

                    const clonedHr = await companySecurityApi.getHrOrderDetail(cloned.id);
                    expect(clonedHr.is_security_check_required).toBe(true);
                    expect(clonedHr.security_name).toBe(expectedName);
                    expect(clonedHr.security_contact).toBe(expectedContact);

                    const clonedCrm = await companySecurityApi.getCrmAgentOrderDetail(cloned.id);
                    expect(clonedCrm.is_security_check_required).toBe(true);
                    expect(clonedCrm.security_name).toBe(expectedName);
                    expect(clonedCrm.security_contact).toBe(expectedContact);
                } finally {
                    await cleanup.runAll();
                    await companySecurityApi.restoreCompanySecurity(companyId, snapshot);
                }
            });

            test('[API-SECCHECK-003] Order-level security overrides (false overriding company true -> can_apply=true on +2h, partial security_name with empty contact, and PATCH /v1/orders/external/{id}/ toggle)', async () => {
                test.setTimeout(90_000);
                const lease = await acquireSlotLease('ds-contractor-2', defaultLeaseOwner('[API-SECCHECK-003]'));
                try {
                    const cleanup = new CleanupRegistry();
                    const authApi = new ToworkAuthApi();
                    const contractorsApi = new ContractorsApi();
                    const ordersApi = new OrdersApi();
                    const companySecurityApi = new CompanySecurityApi();

                    const hrProfile = await ordersApi.getHrProfile();
                    const companyId = hrProfile.company.id;
                    const snapshot = await companySecurityApi.snapshotCompanySecurity(companyId);

                    const runTag = `${Date.now()}`;
                    const companyName = `AQA Company Guard ${runTag}`;
                    const companyContact = '+380671112266';
                    const orderOnlyName = `AQA Order Only Guard ${runTag}`;
                    const patchedName = `AQA Patched Guard ${runTag}`;
                    const patchedContact = '+380671112277';

                    try {
                        await companySecurityApi.updateCompanySecurity(companyId, {
                            is_security_check_required: true,
                            security_name: companyName,
                            security_contact: companyContact,
                        });

                        const { token, categoryId, categoryName } = await seedFreshUnverifiedContractor(
                            contractorsApi,
                            authApi,
                            cleanup,
                            2
                        );

                        // 1. Explicit is_security_check_required: false overrides company true -> can_apply: true on +2h
                        const slot2h = buildKyivShiftOrderTime(2);
                        const { order: orderOverrideFalse } = await ordersApi.createVacancyAsHr({
                            categoryId,
                            categoryName,
                            testId: `API-SECCHECK-003-FALSE-${runTag}`,
                            extraPayloadFields: {
                                is_security_check_required: false,
                                order_time: [slot2h.orderTimeEntry],
                            },
                        });
                        cleanup.register(`hard-delete override-false order ${orderOverrideFalse.id}`, async () => {
                            await ordersApi.cleanupOrderAsCrm(orderOverrideFalse.id);
                        });
                        await ordersApi.changeOrderStatusAsCrm(orderOverrideFalse.id, 'active', true);

                        const hrOverrideFalse = await companySecurityApi.getHrOrderDetail(orderOverrideFalse.id);
                        expect(hrOverrideFalse.is_security_check_required).toBe(false);

                        for (const version of ['v2'] as const) {
                            const shifts = await companySecurityApi.getOrderShifts(
                                version,
                                orderOverrideFalse.id,
                                token
                            );
                            expect(shifts.length).toBeGreaterThan(0);
                            expect(
                                shifts[0].can_apply,
                                `${version} +2h shift must allow apply when order overrides is_security_check_required=false`
                            ).toBe(true);
                        }

                        // 2. Partial override: explicit security_name with empty security_contact: ""
                        const { order: orderPartial } = await ordersApi.createVacancyAsHr({
                            categoryId,
                            categoryName,
                            testId: `API-SECCHECK-003-PARTIAL-${runTag}`,
                            extraPayloadFields: {
                                is_security_check_required: true,
                                security_name: orderOnlyName,
                                security_contact: '',
                            },
                        });
                        cleanup.register(`hard-delete partial order ${orderPartial.id}`, async () => {
                            await ordersApi.cleanupOrderAsCrm(orderPartial.id);
                        });

                        const hrPartial = await companySecurityApi.getHrOrderDetail(orderPartial.id);
                        expect(hrPartial.is_security_check_required).toBe(true);
                        expect(hrPartial.security_name).toBe(orderOnlyName);
                        expect(hrPartial.security_contact).toBe('');

                        // 3. PATCH /v1/orders/external/{id}/ toggling security fields as CRM agent
                        const patchRes = await companySecurityApi.patchOrderSecurity(
                            orderPartial.id,
                            {
                                is_security_check_required: false,
                                security_name: patchedName,
                                security_contact: patchedContact,
                            },
                            { actor: 'agent' }
                        );
                        expect(patchRes.status, 'PATCH /v1/orders/external/{id}/ must return 200').toBe(200);

                        const hrPatched = await companySecurityApi.getHrOrderDetail(orderPartial.id);
                        expect(hrPatched.is_security_check_required).toBe(false);
                        expect(hrPatched.security_name).toBe(patchedName);
                        expect(hrPatched.security_contact).toBe(patchedContact);
                    } finally {
                        await cleanup.runAll();
                        await companySecurityApi.restoreCompanySecurity(companyId, snapshot);
                    }
                } finally {
                    await lease.release();
                }
            });
        }
    );
});
