import { test, expect } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ContractorsApi } from '@shared/api/admin/contractorsApi.js';
import { generateContractorData, generateSyntheticPhone } from '@shared/helpers/contractorDataFactory.js';
import { PHONE_BOUNDARY_CASES, assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function getContractor1Phone(): string {
    const env = getEnv();
    if (!env.DS_CONTRACTOR_PHONE) {
        throw new Error(`Missing DS_CONTRACTOR_PHONE in .env.${env.TEST_ENV}`);
    }
    return env.DS_CONTRACTOR_PHONE;
}

async function cleanupIfAccidentallyCreated(
    contractorsApi: ContractorsApi,
    resOk: boolean,
    body: Record<string, unknown>
): Promise<void> {
    if (!resOk || typeof body.phone !== 'string') {
        return;
    }
    const digits = body.phone.replace(/\D/g, '');
    const reservedDigits = getEnv().DS_CONTRACTOR_PHONE?.replace(/\D/g, '');
    if (reservedDigits && digits === reservedDigits) {
        return;
    }
    try {
        await contractorsApi.deleteByPhoneIfExists(body.phone);
    } catch (error) {
        console.warn(`[API-REG] Failed cleanup for accidental contractor ***${digits.slice(-4)}:`, error);
    }
}

test.describe('Contractor Registration API (Negative & Boundary) @ds_api @ds_crm_api @regression @negative @boundary @mutating @registration', () => {
    test('[API-REG-002] Rejects self-registration with 400 when required fields are missing or empty', async () => {
        const contractorsApi = new ContractorsApi();
        const invalidPayloads: Array<{ label: string; body: Record<string, unknown>; expectedErrorKey: string }> = [
            { label: 'empty object', body: {}, expectedErrorKey: 'phone' },
            { label: 'only phone provided', body: { phone: generateSyntheticPhone() }, expectedErrorKey: 'name' },
            {
                label: 'empty name',
                body: { phone: generateSyntheticPhone(), name: '', city_desired: 'Київ', categories: [] },
                expectedErrorKey: 'name',
            },
            {
                label: 'empty city_desired',
                body: { phone: generateSyntheticPhone(), name: 'Тест Контрактор', city_desired: '', categories: [] },
                expectedErrorKey: 'city_desired',
            },
        ];

        for (const item of invalidPayloads) {
            const res = await contractorsApi.registerSelfRaw(item.body);
            await cleanupIfAccidentallyCreated(contractorsApi, res.ok, item.body);
            // Strictly expect serializer validation error (400/422), never 401/403 auth-middleware false positives
            expect([400, 422], `Expected 400/422 for ${item.label}, got ${res.status}`).toContain(res.status);
            expect(
                res.data,
                `Expected validation error key "${item.expectedErrorKey}" for ${item.label}`
            ).toHaveProperty(item.expectedErrorKey);
            assertNoServerInfoLeak(res.data);
        }
    });

    test('[API-REG-003] Rejects boundary phone formats, oversized name (>250), oversized city (>100), and invalid category UUIDs', async () => {
        const contractorsApi = new ContractorsApi();
        const data = generateContractorData();

        const boundaryPayloads: Array<{ label: string; body: Record<string, unknown>; expectedErrorKey: string }> = [
            {
                label: 'too short phone (8 digits)',
                body: {
                    phone: PHONE_BOUNDARY_CASES.tooShort,
                    name: data.fullName,
                    city_desired: data.cityDesired,
                    categories: [],
                },
                expectedErrorKey: 'phone',
            },
            {
                label: 'too long phone (10 local digits)',
                body: {
                    phone: PHONE_BOUNDARY_CASES.tooLong,
                    name: data.fullName,
                    city_desired: data.cityDesired,
                    categories: [],
                },
                expectedErrorKey: 'phone',
            },
            {
                label: 'wrong country code (+1)',
                body: {
                    phone: PHONE_BOUNDARY_CASES.wrongCountryCode,
                    name: data.fullName,
                    city_desired: data.cityDesired,
                    categories: [],
                },
                expectedErrorKey: 'phone',
            },
            {
                label: 'non-numeric phone',
                body: {
                    phone: PHONE_BOUNDARY_CASES.nonNumeric,
                    name: data.fullName,
                    city_desired: data.cityDesired,
                    categories: [],
                },
                expectedErrorKey: 'phone',
            },
            {
                label: 'name exceeding 250 chars (251)',
                body: {
                    phone: generateSyntheticPhone(),
                    name: 'А'.repeat(251),
                    city_desired: data.cityDesired,
                    categories: [],
                },
                expectedErrorKey: 'name',
            },
            {
                label: 'city_desired exceeding 100 chars (101)',
                body: {
                    phone: generateSyntheticPhone(),
                    name: data.fullName,
                    city_desired: 'К'.repeat(101),
                    categories: [],
                },
                expectedErrorKey: 'city_desired',
            },
            {
                label: 'invalid category UUID',
                body: {
                    phone: generateSyntheticPhone(),
                    name: data.fullName,
                    city_desired: data.cityDesired,
                    categories: ['not-a-uuid'],
                },
                expectedErrorKey: 'categories',
            },
        ];

        for (const item of boundaryPayloads) {
            const res = await contractorsApi.registerSelfRaw(item.body);
            await cleanupIfAccidentallyCreated(contractorsApi, res.ok, item.body);
            expect([400, 422], `Expected 400/422 for ${item.label}, got ${res.status}`).toContain(res.status);
            expect(
                res.data,
                `Expected validation error key "${item.expectedErrorKey}" for ${item.label}`
            ).toHaveProperty(item.expectedErrorKey);
            assertNoServerInfoLeak(res.data);
        }
    });

    test('[API-REG-004] Rejects duplicate phone registration for already existing Contractor 1 with 400/409', async () => {
        const existingPhone = getContractor1Phone();
        const contractorsApi = new ContractorsApi();
        const categoryId = await contractorsApi.getFirstLeafCategoryId();
        const data = generateContractorData();

        const res = await contractorsApi.registerSelfRaw({
            phone: existingPhone,
            name: data.fullName,
            city_desired: data.cityDesired,
            categories: [categoryId],
        });
        expect([400, 409]).toContain(res.status);
        expect(JSON.stringify(res.data)).toMatch(/already exists|існує/i);
        assertNoServerInfoLeak(res.data);
    });

    test('[API-REG-005] Rejects null, literal "undefined"/"null", type confusion, whitespace-only, and invalid enum payloads on self-registration', async () => {
        const contractorsApi = new ContractorsApi();
        const data = generateContractorData();
        const validCategory = await contractorsApi.getFirstLeafCategoryId();

        const edgePayloads: Array<{ label: string; body: Record<string, unknown>; expectedErrorKey: string }> = [
            {
                label: 'all fields null',
                body: { phone: null, name: null, city_desired: null, categories: null, gender: null },
                expectedErrorKey: 'phone',
            },
            {
                label: 'phone null',
                body: { phone: null, name: data.fullName, city_desired: data.cityDesired, categories: [validCategory] },
                expectedErrorKey: 'phone',
            },
            {
                label: 'name null',
                body: {
                    phone: generateSyntheticPhone(),
                    name: null,
                    city_desired: data.cityDesired,
                    categories: [validCategory],
                },
                expectedErrorKey: 'name',
            },
            {
                label: 'categories null',
                body: {
                    phone: generateSyntheticPhone(),
                    name: data.fullName,
                    city_desired: data.cityDesired,
                    categories: null,
                },
                expectedErrorKey: 'categories',
            },
            {
                label: 'literal "undefined" strings',
                body: {
                    phone: 'undefined',
                    name: 'undefined',
                    city_desired: 'undefined',
                    categories: ['undefined'],
                },
                expectedErrorKey: 'categories',
            },
            {
                label: 'literal "null" / "NaN" strings',
                body: {
                    phone: 'null',
                    name: 'NaN',
                    city_desired: 'null',
                    categories: ['null'],
                },
                expectedErrorKey: 'categories',
            },
            {
                label: 'whitespace-only & zero-width fields',
                body: {
                    phone: '   ',
                    name: '   \t\n  ',
                    city_desired: '\u200B',
                    categories: [],
                },
                expectedErrorKey: 'name',
            },
            {
                label: 'type confusion (number/boolean/object instead of string/array)',
                body: {
                    phone: 380770009999,
                    name: true,
                    city_desired: { city: 'Київ' },
                    categories: validCategory,
                },
                expectedErrorKey: 'categories',
            },
            {
                label: 'categories array containing null & number',
                body: {
                    phone: generateSyntheticPhone(),
                    name: data.fullName,
                    city_desired: data.cityDesired,
                    categories: [null, 123, {}],
                },
                expectedErrorKey: 'categories',
            },
            {
                label: 'non-existent nil UUID in categories & invalid gender enum',
                body: {
                    phone: generateSyntheticPhone(),
                    name: data.fullName,
                    city_desired: data.cityDesired,
                    categories: ['00000000-0000-0000-0000-000000000000'],
                    gender: 'unknown_enum_value',
                },
                expectedErrorKey: 'gender',
            },
        ];

        for (const item of edgePayloads) {
            const res = await contractorsApi.registerSelfRaw(item.body);
            await cleanupIfAccidentallyCreated(contractorsApi, res.ok, item.body);
            expect([400, 422], `Expected 400/422 for ${item.label}, got ${res.status}`).toContain(res.status);
            expect(
                res.data,
                `Expected validation error key "${item.expectedErrorKey}" for ${item.label}`
            ).toHaveProperty(item.expectedErrorKey);
            assertNoServerInfoLeak(res.data);
        }
    });

    test('[API-REG-006] Rejects null, literal "undefined", type confusion, and boundary payloads on CRM contractor create', async () => {
        const contractorsApi = new ContractorsApi();
        const validCategory = await contractorsApi.getFirstLeafCategoryId();

        const crmEdgePayloads: Array<{ label: string; body: Record<string, unknown>; expectedErrorKey: string }> = [
            { label: 'CRM empty object', body: {}, expectedErrorKey: 'phone' },
            {
                label: 'CRM all fields null',
                body: { phone: null, first_name: null, last_name: null, categories: null },
                expectedErrorKey: 'phone',
            },
            {
                label: 'CRM literal "undefined" phone & first_name',
                body: { phone: 'undefined', first_name: 'undefined' },
                expectedErrorKey: 'phone',
            },
            {
                label: 'CRM whitespace phone & first_name',
                body: { phone: '   ', first_name: '   ' },
                expectedErrorKey: 'phone',
            },
            {
                label: 'CRM type confusion (object phone, array first_name, string categories)',
                body: { phone: { raw: '+380770009999' }, first_name: ['Test'], categories: validCategory },
                expectedErrorKey: 'phone',
            },
            {
                label: 'CRM oversized first_name (>250) & invalid UUID category',
                body: {
                    phone: generateSyntheticPhone(),
                    first_name: 'Б'.repeat(251),
                    categories: ['not-a-uuid'],
                },
                expectedErrorKey: 'categories',
            },
            {
                label: 'CRM non-existent nil UUID category',
                body: {
                    phone: generateSyntheticPhone(),
                    first_name: 'Тест',
                    categories: ['00000000-0000-0000-0000-000000000000'],
                },
                expectedErrorKey: 'categories',
            },
            {
                label: 'CRM duplicate existing Contractor 1 phone',
                body: {
                    phone: getContractor1Phone(),
                    first_name: 'Duplicate',
                    categories: [validCategory],
                },
                expectedErrorKey: 'phone',
            },
        ];

        for (const item of crmEdgePayloads) {
            const res = await contractorsApi.createViaCrmRaw(item.body);
            await cleanupIfAccidentallyCreated(contractorsApi, res.ok, item.body);
            expect([400, 409, 422], `Expected 400/409/422 for ${item.label}, got ${res.status}`).toContain(res.status);
            expect(
                res.data,
                `Expected validation error key "${item.expectedErrorKey}" for ${item.label}`
            ).toHaveProperty(item.expectedErrorKey);
            assertNoServerInfoLeak(res.data);
        }
    });

    test('[API-REG-008] Rejects non-leaf Level-0 (group) and Level-1 (subgroup) category UUIDs on contractor registration', async () => {
        const contractorsApi = new ContractorsApi();
        const { level0Id, level1Id } = await contractorsApi.getNonLeafCategoryIds();

        const levelCases: Array<{ label: string; categoryId: string }> = [
            { label: 'Level-0 root group category', categoryId: level0Id },
            { label: 'Level-1 subgroup category', categoryId: level1Id },
        ];

        for (const item of levelCases) {
            const crmBody = {
                phone: generateSyntheticPhone(),
                first_name: 'LevelCheck',
                categories: [item.categoryId],
            };
            const crmRes = await contractorsApi.createViaCrmRaw(crmBody);
            await cleanupIfAccidentallyCreated(contractorsApi, crmRes.ok, crmBody);
            expect([400, 422], `Expected 400/422 for CRM ${item.label}, got ${crmRes.status}`).toContain(crmRes.status);
            expect(crmRes.data, `Expected categories error for CRM ${item.label}`).toHaveProperty('categories');
            expect(JSON.stringify(crmRes.data)).toMatch(/Invalid category level|level/i);
            assertNoServerInfoLeak(crmRes.data);
        }
    });
});
