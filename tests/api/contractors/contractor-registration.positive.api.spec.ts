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

function assertPersistedCategoriesIfReturned(
    categories: Array<string | { id: string }> | undefined,
    expectedIds: string[]
): void {
    if (categories === undefined) {
        return;
    }
    expect(Array.isArray(categories), 'Expected categories to be an array').toBe(true);
    expect(categories.length, 'Expected persisted categories not to be empty').toBeGreaterThanOrEqual(
        expectedIds.length
    );
    const persistedIds = categories.map((c) => (typeof c === 'string' ? c : c.id));
    for (const id of expectedIds) {
        expect(persistedIds).toContain(id);
    }
}

test.describe('Contractor Registration API (Positive) @ds_crm_api @regression @positive @mutating @registration', () => {
    test.describe.configure({ mode: 'serial' });

    const cleanup = new CleanupRegistry();

    test.afterEach(async () => {
        await cleanup.runAll();
    });

    test('[API-REG-001] Creates a new contractor via CRM API with dynamic specializations, verifies persistence, and cleans up', async () => {
        const phone = getContractor3Phone();
        const contractorsApi = new ContractorsApi();
        const selectedCategories = await contractorsApi.getRandomLeafCategories(2);
        expect(selectedCategories.length).toBeGreaterThanOrEqual(2);
        const expectedCategoryIds = selectedCategories.map((c) => c.id);
        const profile = generateContractorData();

        // Pre-cleanup in case a previous interrupted run left Contractor 3 in DB
        await contractorsApi.deleteByPhoneIfExists(phone);

        let createdContractorId = '';

        await test.step('Create Contractor 3 via POST /v1/users/crm/contractors/', async () => {
            const { status, contractor } = await contractorsApi.createViaCrm({
                phone,
                first_name: profile.firstName,
                last_name: profile.lastName,
                city_desired: profile.cityDesired,
                gender: profile.gender,
                categories: expectedCategoryIds,
                source: 'agent',
            });
            expect([200, 201]).toContain(status);
            expect(contractor.phone.replace(/\D/g, '')).toContain(phone.replace(/\D/g, '').slice(-9));
            expect(contractor.first_name).toBe(profile.firstName);
            expect(contractor.last_name).toBe(profile.lastName);
            expect(contractor.city_desired).toContain(profile.cityDesired);
            createdContractorId = contractor.id;

            // Safety net: ensure deletion runs in afterEach even if assertions below fail
            cleanup.register(`Delete Contractor 3 (${phone})`, async () => {
                await contractorsApi.deleteByPhoneIfExists(phone);
            });
        });

        await test.step('Confirm contractor and submitted fields persisted via check-phone and CRM search', async () => {
            const postCheck = await contractorsApi.checkPhone(phone);
            expect(postCheck.exists).toBe(true);
            expect(postCheck.contractor_id).toBe(createdContractorId);

            const searchRes = await contractorsApi.findByPhone(phone);
            expect(searchRes.count).toBeGreaterThanOrEqual(1);
            const matched = searchRes.results.find((c) => c.id === createdContractorId);
            expect(matched).toBeDefined();
            expect(matched?.first_name).toBe(profile.firstName);
            expect(matched?.last_name).toBe(profile.lastName);
            expect(matched?.city_desired).toContain(profile.cityDesired);
            assertPersistedCategoriesIfReturned(matched?.categories, expectedCategoryIds);
        });

        await test.step('Delete Contractor 3 via DELETE /v1/users/crm/contractors/{id}/ and verify removal', async () => {
            const delStatus = await contractorsApi.deleteContractor(createdContractorId);
            expect([200, 204]).toContain(delStatus);

            const afterDeleteCheck = await contractorsApi.checkPhone(phone);
            expect(afterDeleteCheck.exists).toBe(false);
            cleanup.clear();
        });
    });

    test('[API-REG-007] Boundary (Max Collection): Creates contractor with ALL approved specializations, verifies persistence, and cleans up @boundary', async () => {
        const phone = getContractor3Phone();
        const contractorsApi = new ContractorsApi();
        const allCategories = await contractorsApi.getLeafCategories({
            excludeOtherGroup: false,
            onlyCleanNames: false,
        });
        expect(allCategories.length).toBeGreaterThan(10);
        const allCategoryIds = allCategories.map((c) => c.id);
        const profile = generateContractorData();

        await contractorsApi.deleteByPhoneIfExists(phone);

        let createdContractorId = '';

        await test.step(`Create Contractor 3 with ALL ${allCategoryIds.length} specializations`, async () => {
            const { status, contractor } = await contractorsApi.createViaCrm({
                phone,
                first_name: profile.firstName,
                last_name: profile.lastName,
                city_desired: profile.cityDesired,
                gender: profile.gender,
                categories: allCategoryIds,
                source: 'agent',
            });
            expect([200, 201]).toContain(status);
            createdContractorId = contractor.id;

            cleanup.register(`Delete Contractor 3 (${phone}) after ALL-categories boundary test`, async () => {
                await contractorsApi.deleteByPhoneIfExists(phone);
            });
        });

        await test.step('Verify contractor with ALL specializations persisted in CRM', async () => {
            const postCheck = await contractorsApi.checkPhone(phone);
            expect(postCheck.exists).toBe(true);
            expect(postCheck.contractor_id).toBe(createdContractorId);

            const searchRes = await contractorsApi.findByPhone(phone);
            const matched = searchRes.results.find((c) => c.id === createdContractorId);
            expect(matched).toBeDefined();
            assertPersistedCategoriesIfReturned(matched?.categories, allCategoryIds);
        });

        await test.step('Delete Contractor 3 and verify clean removal', async () => {
            const delStatus = await contractorsApi.deleteContractor(createdContractorId);
            expect([200, 204]).toContain(delStatus);

            const afterDeleteCheck = await contractorsApi.checkPhone(phone);
            expect(afterDeleteCheck.exists).toBe(false);
            cleanup.clear();
        });
    });
});
