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

export interface SeedContractorSecurityChecksOptions {
    testId: string;
    cleanup: CleanupRegistry;
    seedSbOrder?: boolean;
    applyToSbOrder?: boolean;
    includeDecoyOrder?: boolean;
    enableCompanySecurity?: boolean;
}

export interface SeededContractorSecurityChecksContext {
    companyId: string;
    companyName: string;
    contractorId: string;
    contractorPhone: string;
    contractorFullName: string;
    contractorToken: string;
    categoryId: string;
    categoryName: string;
    sbOrderId?: string;
    sbOrderTitle?: string;
    sbShiftId?: string;
    sbContractorShiftId?: string;
    decoyOrderId?: string;
    decoyOrderTitle?: string;
    decoyContractorShiftId?: string;
}

/**
 * Stage B API-level seeder for #23694 Contractor Security Checks:
 * - Optionally snapshots & enables company `is_security_check_required=true` (D2)
 * - Recreates Fresh Contractor A in slot2 (D1) with 0 initial security checks
 * - Optionally creates & activates SB order (D4) and decoy non-SB order (D5)
 */
export async function seedContractorSecurityChecksContext(
    options: SeedContractorSecurityChecksOptions
): Promise<SeededContractorSecurityChecksContext> {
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
    const companyName = hrProfile.company.name;

    const uid = `${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    if (options.enableCompanySecurity ?? options.seedSbOrder ?? false) {
        const originalSnapshot = await securityApi.snapshotCompanySecurity(companyId);
        options.cleanup.register(`restore company ${companyId} security snapshot`, async () => {
            await securityApi.restoreCompanySecurity(companyId, originalSnapshot);
        });
        await securityApi.updateCompanySecurity(companyId, {
            is_security_check_required: true,
            security_name: `AQA CSB Officer ${uid}`,
            security_contact: '+380671234567',
        });
    }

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

    const result: SeededContractorSecurityChecksContext = {
        companyId,
        companyName,
        contractorId: String(contractor.id),
        contractorPhone: slot2Phone,
        contractorFullName: `${lastName} ${firstName}`,
        contractorToken,
        categoryId: category.id,
        categoryName: category.name,
    };

    if (options.seedSbOrder) {
        const slot61h = buildKyivShiftOrderTime(61);
        const sbOrderTitle = `CSB-${options.testId}-${uid}`;
        const { order: sbOrder } = await ordersApi.createVacancyAsHr({
            categoryId: category.id,
            categoryName: category.name,
            testId: sbOrderTitle,
            extraPayloadFields: {
                name: sbOrderTitle,
                order_time: [slot61h.orderTimeEntry],
            },
        });
        options.cleanup.register(`hard-delete SB order ${sbOrder.id}`, async () => {
            await ordersApi.cleanupOrderAsCrm(sbOrder.id);
        });
        await ordersApi.changeOrderStatusAsCrm(sbOrder.id, 'active', true);

        const sbShifts = await securityApi.getOrderShifts('v2', sbOrder.id, contractorToken);
        expect(sbShifts, `Expected 1 shift on SB order ${sbOrder.id}`).toHaveLength(1);
        result.sbOrderId = sbOrder.id;
        result.sbOrderTitle = sbOrderTitle;
        result.sbShiftId = sbShifts[0].id;

        if (options.applyToSbOrder ?? true) {
            const csId = await shiftsApi.applyToShiftAsContractor(contractorToken, sbShifts[0].id, sbOrder.id);
            const detail = await shiftsApi.getContractorShiftDetail(contractorToken, csId);
            expect(detail.status, `Seeded SB shift ${csId} must land in security_check`).toBe('security_check');
            result.sbContractorShiftId = csId;
        }
    }

    if (options.includeDecoyOrder) {
        const decoyOrderTitle = `CSB-DECOY-${options.testId}-${uid}`;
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
        expect(decoyShifts, `Expected 1 shift on decoy order ${decoyOrder.id}`).toHaveLength(1);
        const decoyCsId = await shiftsApi.applyToShiftAsContractor(contractorToken, decoyShifts[0].id, decoyOrder.id);
        const decoyDetail = await shiftsApi.getContractorShiftDetail(contractorToken, decoyCsId);
        expect(decoyDetail.status, `Seeded decoy shift ${decoyCsId} must land in applied`).toBe('applied');
        result.decoyOrderId = decoyOrder.id;
        result.decoyOrderTitle = decoyOrderTitle;
        result.decoyContractorShiftId = decoyCsId;
    }

    return result;
}
