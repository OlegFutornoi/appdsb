import { test, expect } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/admin/authApi.js';
import { ContractorsApi } from '@shared/api/admin/contractorsApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { generateContractorData, generateSyntheticPhone } from '@shared/helpers/contractorDataFactory.js';
import { SECURITY_FUZZ_PAYLOADS, assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function getRequiredApiUrl(): string {
    const apiUrl = getEnv().ADMIN_API_URL;
    if (!apiUrl) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${getEnv().TEST_ENV}`);
    }
    return apiUrl;
}

function getContractor1Creds(): { phone: string; otp: string } {
    const env = getEnv();
    if (!env.DS_CONTRACTOR_PHONE || !env.DS_CONTRACTOR_OTP) {
        throw new Error(`Missing DS_CONTRACTOR_PHONE or DS_CONTRACTOR_OTP in .env.${env.TEST_ENV}`);
    }
    return { phone: env.DS_CONTRACTOR_PHONE, otp: env.DS_CONTRACTOR_OTP };
}

async function cleanupBypassedContractor(
    contractorsApi: ContractorsApi,
    wasCreated: boolean,
    phone: string
): Promise<void> {
    if (wasCreated) {
        await contractorsApi.deleteByPhoneIfExists(phone).catch(() => undefined);
    }
}

test.describe('Contractor Registration Security Audit @ds_api @ds_crm_api @security @regression @negative @mutating @registration', () => {
    test('[API-SEC-004] OTP Bypass & Mass Assignment Check: Direct POST /v1/users/contractor/ without OTP verification MUST be rejected', async () => {
        const contractorsApi = new ContractorsApi();
        const categoryId = await contractorsApi.getFirstLeafCategoryId();
        const data = generateContractorData();
        const unverifiedPhone = generateSyntheticPhone();

        // 1. Clean OTP-bypass check (no extra privileged fields that could mask an OTP bypass with a field-400)
        const res = await contractorsApi.registerSelfRaw({
            phone: unverifiedPhone,
            name: data.fullName,
            city_desired: data.cityDesired,
            categories: [categoryId],
        });

        await cleanupBypassedContractor(contractorsApi, res.ok, unverifiedPhone);

        assertNoServerInfoLeak(res.data);
        expect(
            [400, 401, 403],
            `SECURITY FINDING (OTP BYPASS): POST /v1/users/contractor/ created an account (${res.status}) for unverified phone ${unverifiedPhone} WITHOUT OTP verification!`
        ).toContain(res.status);
        const checkAfter = await contractorsApi.checkPhone(unverifiedPhone);
        expect(checkAfter.exists, `Unverified phone ${unverifiedPhone} was persisted despite ${res.status}!`).toBe(
            false
        );
    });

    test('[API-SEC-005] BFLA & Unauthenticated Access: CRM contractor endpoints reject anonymous requests and Contractor JWT', async () => {
        const { phone, otp } = getContractor1Creds();
        const apiUrl = getRequiredApiUrl();
        const client = new HttpClient(apiUrl);

        // 1. Unauthenticated (no token) MUST be rejected with 401
        const anonCreate = await client.post<unknown>('/v1/users/crm/contractors/', {
            phone: generateSyntheticPhone(),
            first_name: 'AnonCreate',
        });
        expect(anonCreate.status, `SECURITY: Anonymous CRM create returned ${anonCreate.status}`).toBe(401);
        assertNoServerInfoLeak(anonCreate.data);

        const anonDelete = await client.delete<unknown>(
            '/v1/users/crm/contractors/00000000-0000-0000-0000-000000000000/'
        );
        expect(anonDelete.status, `SECURITY: Anonymous CRM delete returned ${anonDelete.status}`).toBe(401);
        assertNoServerInfoLeak(anonDelete.data);

        // 2. Contractor JWT (lower privilege) MUST get 401/403 on CRM create, delete, and check-phone (BFLA)
        const { token } = await new ToworkAuthApi(apiUrl).loginContractorWithOtp(phone, otp);
        const headers = { Authorization: `Bearer ${token}` };

        const createRes = await client.post<unknown>(
            '/v1/users/crm/contractors/',
            { phone: generateSyntheticPhone(), first_name: 'PrivilegeEscalation' },
            { headers }
        );
        expect([401, 403], `SECURITY BFLA: Contractor created CRM record (${createRes.status})!`).toContain(
            createRes.status
        );
        assertNoServerInfoLeak(createRes.data);

        const deleteRes = await client.delete<unknown>(
            '/v1/users/crm/contractors/00000000-0000-0000-0000-000000000000/',
            { headers }
        );
        expect([401, 403], `SECURITY BFLA: Contractor accessed CRM DELETE (${deleteRes.status})!`).toContain(
            deleteRes.status
        );
        assertNoServerInfoLeak(deleteRes.data);

        const checkPhoneRes = await client.get<unknown>('/v1/users/crm/contractors/check-phone/', {
            headers,
            query: { phone },
        });
        expect([401, 403], `SECURITY BFLA: Contractor accessed CRM check-phone (${checkPhoneRes.status})!`).toContain(
            checkPhoneRes.status
        );
        assertNoServerInfoLeak(checkPhoneRes.data);
    });

    test('[API-SEC-006] Registration endpoint rejects SQLi, XSS, and oversized fuzz payloads with 4xx without 5xx or stack leaks', async () => {
        const contractorsApi = new ContractorsApi();

        for (const probe of SECURITY_FUZZ_PAYLOADS) {
            const res = await contractorsApi.registerSelfRaw({
                phone: probe.value,
                name: probe.value,
                city_desired: probe.value,
                categories: [],
            });
            expect(
                [400, 413, 422],
                `SECURITY: Fuzz payload (${probe.label}) returned unexpected HTTP ${res.status}`
            ).toContain(res.status);
            assertNoServerInfoLeak(res.data);
        }
    });
});
