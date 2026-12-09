import { expect, test } from '@playwright/test';
import { getEnv, requireDsCrmWebEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import { buildKyivShiftOrderTime } from '@shared/helpers/securityCheckCases.js';
import { acquireSlotLease, defaultLeaseOwner } from '@shared/helpers/slotLease.js';
import { CompanySecurityPage } from '@tests/web/ds/crm/pages/CompanySecurityPage.js';
import { OrderSecurityModerationPage } from '@tests/web/ds/crm/pages/OrderSecurityModerationPage.js';

test.describe(
    'DS CRM Company Security Check Web UI (Positive) — https://redmine.eco-n-tech.co.uk/issues/23557 https://redmine.eco-n-tech.co.uk/issues/23556',
    {
        tag: [
            '@ds_crm', // product
            '@mutating', // safety
            '@smoke', // level
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ mode: 'serial' });

        test('[CRM-SECCHECK-001] Editing company security block sends multipart PATCH, persists across reload, supports checkbox toggle without losing contacts, and shows checkbox on Create Company form', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsCrmWebEnv();
            const ordersApi = new OrdersApi(env.apiUrl);
            const securityApi = new CompanySecurityApi(env.apiUrl);
            const cleanup = new CleanupRegistry();

            const hrProfile = await ordersApi.getHrProfile();
            const companyId = hrProfile.company.id;
            const originalSnapshot = await securityApi.snapshotCompanySecurity(companyId);
            cleanup.register(`restore company ${companyId} security snapshot`, async () => {
                await securityApi.restoreCompanySecurity(companyId, originalSnapshot);
            });

            const uid = Date.now().toString(36).toUpperCase();
            const expectedName = `AQA Security Officer ${uid}`;
            const expectedContact = `+38093111${uid.slice(-4).padStart(4, '0').replace(/\D/g, '7')}`;

            const companyPage = new CompanySecurityPage(page, env.crmWebUrl);
            companyPage.startRuntimeGuard();
            try {
                await companyPage.loginAs(env.agentEmail, env.agentPassword);
                await companyPage.gotoCompanyDetail(companyId);

                // 1. Enable security check + set name & contact -> verify PATCH (not PUT) + multipart + persistence
                const enablePatch = await companyPage.saveSecurityFieldsAndCapture(companyId, {
                    isRequired: true,
                    name: expectedName,
                    contact: expectedContact,
                });
                expect(enablePatch.method).toBe('PATCH');
                expect(enablePatch.contentType).toContain('multipart/form-data');
                expect(enablePatch.body.is_security_check_required).toBe(true);
                expect(enablePatch.body.security_name).toBe(expectedName);
                expect(enablePatch.body.security_contact).toBe(expectedContact);

                // 2. Reload company page and verify UI editor + live API both reflect persisted values
                await companyPage.gotoCompanyDetail(companyId);
                await companyPage.assertSecurityFieldsInEditor({
                    isRequired: true,
                    name: expectedName,
                    contact: expectedContact,
                });
                const apiAfterEnable = await securityApi.getCompany(companyId);
                expect(apiAfterEnable.is_security_check_required).toBe(true);
                expect(apiAfterEnable.security_name).toBe(expectedName);
                expect(apiAfterEnable.security_contact).toBe(expectedContact);

                // 3. Toggle checkbox OFF while keeping name & contact intact
                const disablePatch = await companyPage.saveSecurityFieldsAndCapture(companyId, {
                    isRequired: false,
                });
                expect(disablePatch.method).toBe('PATCH');
                expect(disablePatch.body.is_security_check_required).toBe(false);
                expect(disablePatch.body.security_name).toBe(expectedName);
                expect(disablePatch.body.security_contact).toBe(expectedContact);

                // 4. Verify Create Company form also renders the security check checkbox (#23557)
                await companyPage.openCreateCompanyFormAndAssertSecurityCheckbox();

                companyPage.assertZeroRuntimeErrors();
            } finally {
                companyPage.stopRuntimeGuard();
                await cleanup.runAll();
            }
        });

        test('[CRM-SECCHECK-003] Hybrid API+UI: order inheriting security check passes CRM moderation, blocks candidate confirmation with На перевірці СБ until security check is confirmed in UI, then unlocks confirmation', async ({
            page,
        }) => {
            test.setTimeout(120_000);
            const env = requireDsCrmWebEnv();
            const fullEnv = getEnv();
            const slot2Phone = requireDefined(fullEnv.DS_CONTRACTOR_2_PHONE, 'Missing DS_CONTRACTOR_2_PHONE');
            const slot2Otp = requireDefined(fullEnv.DS_CONTRACTOR_2_OTP, 'Missing DS_CONTRACTOR_2_OTP');

            const lease = await acquireSlotLease('slot2', defaultLeaseOwner('CRM-SECCHECK-003'));
            try {
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi(env.apiUrl);
                const shiftsApi = new ShiftsApi(env.apiUrl);
                const securityApi = new CompanySecurityApi(env.apiUrl);
                const contractorsApi = new ContractorsApi(env.apiUrl);
                const authApi = new ToworkAuthApi(env.apiUrl);

                const hrProfile = await ordersApi.getHrProfile();
                const companyId = hrProfile.company.id;
                const originalSnapshot = await securityApi.snapshotCompanySecurity(companyId);
                cleanup.register(`restore company ${companyId} security snapshot`, async () => {
                    await securityApi.restoreCompanySecurity(companyId, originalSnapshot);
                });

                const moderationPage = new OrderSecurityModerationPage(page, env.crmWebUrl);
                try {
                    // API SETUP 1: Enable mandatory Security Check on company
                    const uid = Date.now().toString(36).toUpperCase();
                    await securityApi.updateCompanySecurity(companyId, {
                        is_security_check_required: true,
                        security_name: `AQA SB Officer ${uid}`,
                        security_contact: '+380671234567',
                    });

                    // API SETUP 2: Seed fresh unverified contractor (slot2)
                    await contractorsApi.deleteByPhoneIfExists(slot2Phone);
                    const categories = await contractorsApi.getRandomLeafCategories(1);
                    const category = requireDefined(categories[0], 'Expected at least 1 leaf category');
                    const generated = generateContractorData({ cityDesired: 'Київ' });
                    const [firstName, ...restName] = generated.fullName.split(' ');
                    const lastName = restName.join(' ') || 'Автотест';
                    const { contractor } = await contractorsApi.createViaCrm({
                        phone: slot2Phone,
                        first_name: firstName,
                        last_name: lastName,
                        city_desired: 'Київ',
                        categories: [category.id],
                    });
                    cleanup.register(`delete temporary contractor ${contractor.id}`, async () => {
                        await contractorsApi.deleteContractor(contractor.id);
                    });
                    const { token: contractorToken } = await authApi.loginContractorWithOtp(slot2Phone, slot2Otp);

                    // API SETUP 3: Create HR order with +61h shift (inherits company security check, lands on moderation)
                    const orderTitle = `SB-HYBRID-${uid}`;
                    const slot61h = buildKyivShiftOrderTime(61);
                    const { order } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: orderTitle,
                        extraPayloadFields: {
                            name: orderTitle,
                            order_time: [slot61h.orderTimeEntry],
                        },
                    });
                    cleanup.register(`hard-delete order ${order.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(order.id);
                    });
                    expect(order.status, 'Newly created HR order must start on moderation').toBe('moderation');

                    // UI STEP 1: Approve order on CRM Moderation (/orders)
                    moderationPage.startRuntimeGuard();
                    await moderationPage.loginAs(env.agentEmail, env.agentPassword);
                    await moderationPage.approveOrderOnModeration(order.id, orderTitle);

                    // API BRIDGE: Verify order is active & inherited security check, then apply unverified contractor -> security_check
                    const crmOrderDetail = await securityApi.getCrmAgentOrderDetail(order.id);
                    expect(crmOrderDetail.is_security_check_required).toBe(true);
                    const shifts = await securityApi.getOrderShifts('v2', order.id, contractorToken);
                    expect(shifts).toHaveLength(1);
                    const contractorShiftId = await shiftsApi.applyToShiftAsContractor(
                        contractorToken,
                        shifts[0].id,
                        order.id
                    );
                    const shiftBeforeConfirm = await shiftsApi.getContractorShiftDetail(
                        contractorToken,
                        contractorShiftId
                    );
                    expect(shiftBeforeConfirm.status).toBe('security_check');

                    // UI STEP 2: On /activeOrders, verify "На перевірці СБ" is visible and main Підтвердити is DISABLED
                    await moderationPage.openApplyRequestsAndVerifySecurityCheckGate(slot2Phone, orderTitle);

                    // UI STEP 3: Expand "На перевірці СБ", click Підтвердити -> verify POST 200 and main Підтвердити UNLOCKS
                    await moderationPage.confirmSecurityCheckInUiAndVerifyUnlock(slot2Phone, contractorShiftId);

                    // API POSTCONDITION: Confirm backend shift transitioned out of security_check
                    const shiftAfterConfirm = await shiftsApi.getContractorShiftDetail(
                        contractorToken,
                        contractorShiftId
                    );
                    expect(shiftAfterConfirm.status).not.toBe('security_check');

                    moderationPage.assertZeroRuntimeErrors();
                } finally {
                    moderationPage.stopRuntimeGuard();
                    await cleanup.runAll();
                }
            } finally {
                await lease.release();
            }
        });
    }
);
