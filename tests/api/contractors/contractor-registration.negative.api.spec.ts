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

test.describe('Contractor Registration API (Negative & Boundary) @regression @negative @boundary', () => {
    test('[API-REG-002] Rejects self-registration when required fields are missing or empty', async () => {
        const contractorsApi = new ContractorsApi();
        const invalidPayloads: Array<Record<string, unknown>> = [
            {},
            { phone: generateSyntheticPhone() },
            { phone: generateSyntheticPhone(), name: '', city_desired: 'Київ', categories: [] },
            { phone: generateSyntheticPhone(), name: 'Тест Контрактор', city_desired: '', categories: [] },
        ];

        for (const payload of invalidPayloads) {
            const res = await contractorsApi.registerSelfRaw(payload);
            expect(res.status, `Expected 4xx for invalid payload ${JSON.stringify(payload)}`).toBeGreaterThanOrEqual(
                400
            );
            expect(res.status).toBeLessThan(500);
            assertNoServerInfoLeak(res.data);
        }
    });

    test('[API-REG-003] Rejects boundary phone formats, oversized name (>250), and invalid category UUIDs', async () => {
        const contractorsApi = new ContractorsApi();
        const data = generateContractorData();

        const boundaryPayloads: Array<{ label: string; body: Record<string, unknown> }> = [
            {
                label: 'too short phone (8 digits)',
                body: {
                    phone: PHONE_BOUNDARY_CASES.tooShort,
                    name: data.fullName,
                    city_desired: data.cityDesired,
                    categories: [],
                },
            },
            {
                label: 'non-numeric phone',
                body: {
                    phone: PHONE_BOUNDARY_CASES.nonNumeric,
                    name: data.fullName,
                    city_desired: data.cityDesired,
                    categories: [],
                },
            },
            {
                label: 'name exceeding 250 chars (251)',
                body: {
                    phone: generateSyntheticPhone(),
                    name: 'А'.repeat(251),
                    city_desired: data.cityDesired,
                    categories: [],
                },
            },
            {
                label: 'city_desired exceeding 100 chars (101)',
                body: {
                    phone: generateSyntheticPhone(),
                    name: data.fullName,
                    city_desired: 'К'.repeat(101),
                    categories: [],
                },
            },
            {
                label: 'invalid category UUID',
                body: {
                    phone: generateSyntheticPhone(),
                    name: data.fullName,
                    city_desired: data.cityDesired,
                    categories: ['not-a-uuid'],
                },
            },
        ];

        for (const item of boundaryPayloads) {
            const res = await contractorsApi.registerSelfRaw(item.body);
            expect(res.status, `Expected 4xx for ${item.label}, got ${res.status}`).toBeGreaterThanOrEqual(400);
            expect(res.status, `5xx server error on ${item.label}`).toBeLessThan(500);
            assertNoServerInfoLeak(res.data);
        }
    });

    test('[API-REG-004] Rejects duplicate phone registration for already existing Contractor 1', async () => {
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
        expect([400, 401, 403, 409]).toContain(res.status);
        assertNoServerInfoLeak(res.data);
    });

    test('[API-REG-005] Rejects null, literal "undefined"/"null", type confusion, whitespace-only, and invalid enum payloads on self-registration', async () => {
        const contractorsApi = new ContractorsApi();
        const data = generateContractorData();
        const validCategory = await contractorsApi.getFirstLeafCategoryId();

        const edgePayloads: Array<{ label: string; body: Record<string, unknown> }> = [
            {
                label: 'all fields null',
                body: { phone: null, name: null, city_desired: null, categories: null, gender: null },
            },
            {
                label: 'phone null',
                body: { phone: null, name: data.fullName, city_desired: data.cityDesired, categories: [validCategory] },
            },
            {
                label: 'name null',
                body: {
                    phone: generateSyntheticPhone(),
                    name: null,
                    city_desired: data.cityDesired,
                    categories: [validCategory],
                },
            },
            {
                label: 'categories null',
                body: {
                    phone: generateSyntheticPhone(),
                    name: data.fullName,
                    city_desired: data.cityDesired,
                    categories: null,
                },
            },
            {
                label: 'literal "undefined" strings',
                body: {
                    phone: 'undefined',
                    name: 'undefined',
                    city_desired: 'undefined',
                    categories: ['undefined'],
                },
            },
            {
                label: 'literal "null" / "NaN" strings',
                body: {
                    phone: 'null',
                    name: 'NaN',
                    city_desired: 'null',
                    categories: ['null'],
                },
            },
            {
                label: 'whitespace-only & zero-width fields',
                body: {
                    phone: '   ',
                    name: '   \t\n  ',
                    city_desired: '\u200B',
                    categories: [],
                },
            },
            {
                label: 'type confusion (number/boolean/object instead of string/array)',
                body: {
                    phone: 380770009999,
                    name: true,
                    city_desired: { city: 'Київ' },
                    categories: validCategory,
                },
            },
            {
                label: 'categories array containing null & number',
                body: {
                    phone: generateSyntheticPhone(),
                    name: data.fullName,
                    city_desired: data.cityDesired,
                    categories: [null, 123, {}],
                },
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
            },
        ];

        for (const item of edgePayloads) {
            const res = await contractorsApi.registerSelfRaw(item.body);
            expect(res.status, `Expected 4xx for ${item.label}, got ${res.status}`).toBeGreaterThanOrEqual(400);
            expect(res.status, `5xx server error on ${item.label}: ${JSON.stringify(res.data)}`).toBeLessThan(500);
            assertNoServerInfoLeak(res.data);
        }
    });

    test('[API-REG-006] Rejects null, literal "undefined", type confusion, and boundary payloads on CRM contractor create', async () => {
        const contractorsApi = new ContractorsApi();
        const validCategory = await contractorsApi.getFirstLeafCategoryId();

        const crmEdgePayloads: Array<{ label: string; body: Record<string, unknown> }> = [
            { label: 'CRM empty object', body: {} },
            {
                label: 'CRM all fields null',
                body: { phone: null, first_name: null, last_name: null, categories: null },
            },
            {
                label: 'CRM literal "undefined" phone & first_name',
                body: { phone: 'undefined', first_name: 'undefined' },
            },
            { label: 'CRM whitespace phone & first_name', body: { phone: '   ', first_name: '   ' } },
            {
                label: 'CRM type confusion (object phone, array first_name, string categories)',
                body: { phone: { raw: '+380770009999' }, first_name: ['Test'], categories: validCategory },
            },
            {
                label: 'CRM oversized first_name (>250) & invalid UUID category',
                body: {
                    phone: generateSyntheticPhone(),
                    first_name: 'Б'.repeat(251),
                    categories: ['not-a-uuid'],
                },
            },
            {
                label: 'CRM non-existent nil UUID category',
                body: {
                    phone: generateSyntheticPhone(),
                    first_name: 'Тест',
                    categories: ['00000000-0000-0000-0000-000000000000'],
                },
            },
            {
                label: 'CRM duplicate existing Contractor 1 phone',
                body: {
                    phone: getContractor1Phone(),
                    first_name: 'Duplicate',
                    categories: [validCategory],
                },
            },
        ];

        for (const item of crmEdgePayloads) {
            const res = await contractorsApi.createViaCrmRaw(item.body);
            expect(res.status, `Expected 4xx for ${item.label}, got ${res.status}`).toBeGreaterThanOrEqual(400);
            expect(res.status, `5xx server error on ${item.label}: ${JSON.stringify(res.data)}`).toBeLessThan(500);
            assertNoServerInfoLeak(res.data);
        }
    });
});
