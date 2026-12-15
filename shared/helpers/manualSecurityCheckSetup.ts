import { expect } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';
import { buildKyivShiftOrderTime } from '@shared/helpers/securityCheckCases.js';

export interface SeedManualSecurityCheckOptions {
    testId: string;
    cleanup: CleanupRegistry;
    shiftCount?: 1 | 2;
    includeDecoyOrder?: boolean;
}

export interface SeededManualSecurityCheckScenario {
    companyId: string;
    contractorId: string;
    contractorPhone: string;
    contractorToken: string;
    sbOrderId: string;
    sbOrderTitle: string;
    sbContractorShiftIds: string[];
    decoyOrderId?: string;
    decoyOrderTitle?: string;
    decoyContractorShiftId?: string;
}

/**
 * Stage B API-level seeder for #23593:
 * - Snapshots & enables company `is_security_check_required=true` (D1)
 * - Recreates Fresh Unverified Contractor A in slot2 (D2)
 * - Creates & activates SB order with 1 or 2 >=61h shifts and applies Contractor A -> `security_check` (D3)
 * - Optionally creates & activates decoy non-SB order (`is_security_check_required=false`) -> `applied` (D4)
 */
export async function seedManualSecurityCheckScenario(
    options: SeedManualSecurityCheckOptions
): Promise<SeededManualSecurityCheckScenario> {
    const env = getEnv();
    const apiUrl = requireDefined(env.ADMIN_API_URL, `Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    const slot2Phone = requireDefined(env.DS_CONTRACTOR_2_PHONE, 'Missing DS_CONTRACTOR_2_PHONE');
    const slot2Otp = requireDefined(env.DS_CONTRACTOR_2_OTP, 'Missing DS_CONTRACTOR_2_OTP');

    const ordersApi = new OrdersApi(apiUrl);
    const shiftsApi = new ShiftsApi(apiUrl);
    const securityApi = new CompanySecurityApi(apiUrl);
    const contractorsApi = new ContractorsApi(apiUrl);
    const authApi = new ToworkAuthApi(apiUrl);

    const hrProfile = await ordersApi.getHrProfile();
    const companyId = hrProfile.company.id;
    const originalSnapshot = await securityApi.snapshotCompanySecurity(companyId);
    options.cleanup.register(`restore company ${companyId} security snapshot`, async () => {
        await securityApi.restoreCompanySecurity(companyId, originalSnapshot);
    });

    const uid = `${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    await securityApi.updateCompanySecurity(companyId, {
        is_security_check_required: true,
        security_name: `AQA SB Officer ${uid}`,
        security_contact: '+380671234567',
    });

    await contractorsApi.deleteByPhoneIfExists(slot2Phone);
    const categories = await contractorsApi.getRandomLeafCategories(1);
    const category = requireDefined(categories[0], 'Expected at least 1 leaf category for contractor seeding');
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
    options.cleanup.register(`delete temporary contractor ${contractor.id}`, async () => {
        await contractorsApi.deleteContractor(contractor.id);
    });

    const { token: contractorToken } = await authApi.loginContractorWithOtp(slot2Phone, slot2Otp);

    const shiftCount = options.shiftCount ?? 1;
    const slot61h = buildKyivShiftOrderTime(61);
    const orderTimeEntries = [slot61h.orderTimeEntry];
    if (shiftCount === 2) {
        orderTimeEntries.push(buildKyivShiftOrderTime(65).orderTimeEntry);
    }

    const sbOrderTitle = `MANUALSEC-${options.testId}-${uid}`;
    const { order: sbOrder } = await ordersApi.createVacancyAsHr({
        categoryId: category.id,
        categoryName: category.name,
        testId: sbOrderTitle,
        extraPayloadFields: {
            name: sbOrderTitle,
            order_time: orderTimeEntries,
        },
    });
    options.cleanup.register(`hard-delete SB order ${sbOrder.id}`, async () => {
        await ordersApi.cleanupOrderAsCrm(sbOrder.id);
    });
    await ordersApi.changeOrderStatusAsCrm(sbOrder.id, 'active', true);

    const sbShifts = [...(await securityApi.getOrderShifts('v2', sbOrder.id, contractorToken))].sort(
        (a, b) => new Date(a.date_start).getTime() - new Date(b.date_start).getTime()
    );
    expect(sbShifts, `Expected ${shiftCount} shift(s) on SB order ${sbOrder.id}`).toHaveLength(shiftCount);

    const sbContractorShiftIds: string[] = [];
    for (const shift of sbShifts) {
        const csId = await shiftsApi.applyToShiftAsContractor(contractorToken, shift.id, sbOrder.id);
        const detail = await shiftsApi.getContractorShiftDetail(contractorToken, csId);
        expect(detail.status, `Seeded SB shift ${csId} must land in security_check`).toBe('security_check');
        sbContractorShiftIds.push(csId);
    }

    let decoyOrderId: string | undefined;
    let decoyOrderTitle: string | undefined;
    let decoyContractorShiftId: string | undefined;

    if (options.includeDecoyOrder) {
        decoyOrderTitle = `MANUALSEC-DECOY-${options.testId}-${uid}`;
        const decoySlot = buildKyivShiftOrderTime(61);
        const { order: decoyOrder } = await ordersApi.createVacancyAsHr({
            categoryId: category.id,
            categoryName: category.name,
            testId: decoyOrderTitle,
            extraPayloadFields: {
                name: decoyOrderTitle,
                is_security_check_required: false,
                order_time: [decoySlot.orderTimeEntry],
            },
        });
        options.cleanup.register(`hard-delete decoy order ${decoyOrder.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(decoyOrder.id);
        });
        await ordersApi.changeOrderStatusAsCrm(decoyOrder.id, 'active', true);

        const decoyShifts = await securityApi.getOrderShifts('v2', decoyOrder.id, contractorToken);
        expect(decoyShifts).toHaveLength(1);
        decoyContractorShiftId = await shiftsApi.applyToShiftAsContractor(
            contractorToken,
            decoyShifts[0].id,
            decoyOrder.id
        );
        const decoyDetail = await shiftsApi.getContractorShiftDetail(contractorToken, decoyContractorShiftId);
        expect(decoyDetail.status, `Seeded decoy shift ${decoyContractorShiftId} must land in applied`).toBe('applied');
        decoyOrderId = decoyOrder.id;
    }

    return {
        companyId,
        contractorId: String(contractor.id),
        contractorPhone: slot2Phone,
        contractorToken,
        sbOrderId: sbOrder.id,
        sbOrderTitle,
        sbContractorShiftIds,
        decoyOrderId,
        decoyOrderTitle,
        decoyContractorShiftId,
    };
}
