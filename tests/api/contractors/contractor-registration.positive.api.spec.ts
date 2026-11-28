import { test, expect } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ContractorsApi } from '@shared/api/admin/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { generateContractorData } from '@shared/helpers/contractorDataFactory.js';

function getContractor3Phone(): string {
    const env = getEnv();
    if (!env.DS_CONTRACTOR_3_PHONE) {
        throw new Error(`Missing DS_CONTRACTOR_3_PHONE in .env.${env.TEST_ENV}`);
    }
    return env.DS_CONTRACTOR_3_PHONE;
}

test.describe('Contractor Registration API (Positive) @regression', () => {
    const cleanup = new CleanupRegistry();

    test.afterEach(async () => {
        await cleanup.runAll();
    });

    test('[API-REG-001] Creates a new contractor via CRM API with dynamic specializations, verifies persistence, and cleans up', async () => {
        const phone = getContractor3Phone();
        const contractorsApi = new ContractorsApi();
        const selectedCategories = await contractorsApi.getRandomLeafCategories(2);
        expect(selectedCategories.length).toBeGreaterThanOrEqual(2);

        // Pre-cleanup in case a previous interrupted run left Contractor 3 in DB
        await contractorsApi.deleteByPhoneIfExists(phone);

        let createdContractorId = '';

        await test.step('Create Contractor 3 via POST /v1/users/crm/contractors/', async () => {
            const profile = generateContractorData();
            const { status, contractor } = await contractorsApi.createViaCrm({
                phone,
                first_name: profile.firstName,
                last_name: profile.lastName,
                city_desired: profile.cityDesired,
                gender: profile.gender,
                categories: selectedCategories.map((c) => c.id),
                source: 'agent',
            });
            expect([200, 201]).toContain(status);
            expect(contractor.phone.replace(/\D/g, '')).toContain(phone.replace(/\D/g, '').slice(-9));
            createdContractorId = contractor.id;

            // Safety net: ensure deletion runs in afterEach even if assertions below fail
            cleanup.register(`Delete Contractor 3 (${phone})`, async () => {
                await contractorsApi.deleteByPhoneIfExists(phone);
            });
        });

        await test.step('Confirm contractor exists via check-phone and CRM search', async () => {
            const postCheck = await contractorsApi.checkPhone(phone);
            expect(postCheck.exists).toBe(true);
            expect(postCheck.contractor_id).toBe(createdContractorId);

            const searchRes = await contractorsApi.findByPhone(phone);
            expect(searchRes.count).toBeGreaterThanOrEqual(1);
            const matched = searchRes.results.find((c) => c.id === createdContractorId);
            expect(matched).toBeDefined();
        });

        await test.step('Delete Contractor 3 via DELETE /v1/users/crm/contractors/{id}/ and verify removal', async () => {
            const delStatus = await contractorsApi.deleteContractor(createdContractorId);
            expect([200, 204]).toContain(delStatus);

            const afterDeleteCheck = await contractorsApi.checkPhone(phone);
            expect(afterDeleteCheck.exists).toBe(false);
        });
    });
});
