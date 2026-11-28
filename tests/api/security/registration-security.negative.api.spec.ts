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

test.describe('Contractor Registration Security Audit @security @regression @negative', () => {
    test('[API-SEC-004] OTP Bypass Check: Direct POST /v1/users/contractor/ without OTP verification MUST be rejected', async () => {
        const contractorsApi = new ContractorsApi();
        const categoryId = await contractorsApi.getFirstLeafCategoryId();
        const data = generateContractorData();
        const unverifiedPhone = generateSyntheticPhone();

        const res = await contractorsApi.registerSelfRaw({
            phone: unverifiedPhone,
            name: data.fullName,
            city_desired: data.cityDesired,
            categories: [categoryId],
        });

        assertNoServerInfoLeak(res.data);
        // If backend returns 200/201 here, registration CAN be bypassed without OTP!
        expect(
            [400, 401, 403],
            `SECURITY FINDING (OTP BYPASS): POST /v1/users/contractor/ created an account (${res.status}) for unverified phone ${unverifiedPhone} WITHOUT OTP verification!`
        ).toContain(res.status);
    });

    test('[API-SEC-005] BFLA: Contractor JWT cannot create or delete contractors via CRM endpoints', async () => {
        const { phone, otp } = getContractor1Creds();
        const apiUrl = getRequiredApiUrl();
        const { token } = await new ToworkAuthApi(apiUrl).loginContractorWithOtp(phone, otp);
        const client = new HttpClient(apiUrl);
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
    });

    test('[API-SEC-006] Registration endpoint resists SQLi, XSS, and oversized fuzz payloads without 5xx or stack leaks', async () => {
        const contractorsApi = new ContractorsApi();

        for (const probe of SECURITY_FUZZ_PAYLOADS) {
            const res = await contractorsApi.registerSelfRaw({
                phone: probe.value,
                name: probe.value,
                city_desired: probe.value,
                categories: [],
            });
            expect(res.status, `5xx server error on registration fuzz (${probe.label})`).toBeLessThan(500);
            assertNoServerInfoLeak(res.data);
        }
    });
});
