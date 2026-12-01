import { test, expect } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import {
    PHONE_BOUNDARY_CASES,
    SECURITY_FUZZ_PAYLOADS,
    assertNoServerInfoLeak,
} from '@shared/helpers/testDataGenerators.js';

function getRequiredApiUrl(): string {
    const apiUrl = getEnv().ADMIN_API_URL;
    if (!apiUrl) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${getEnv().TEST_ENV}`);
    }
    return apiUrl;
}

function getRequiredContractorCreds(): { phone: string; otp: string } {
    const env = getEnv();
    if (!env.DS_CONTRACTOR_PHONE || !env.DS_CONTRACTOR_OTP) {
        throw new Error(`Missing DS_CONTRACTOR_PHONE or DS_CONTRACTOR_OTP in .env.${env.TEST_ENV}`);
    }
    return { phone: env.DS_CONTRACTOR_PHONE, otp: env.DS_CONTRACTOR_OTP };
}

test.describe('Towork API Security & Boundary Audit @ds_api @ds_crm_api @security @regression @negative @mutating @auth', () => {
    test('[API-SEC-001] Protected CRM and Contractor endpoints reject unauthenticated requests with 401', async () => {
        const client = new HttpClient(getRequiredApiUrl());
        const protectedEndpoints = [
            '/v1/users/agent/orders/',
            '/v1/users/crm/contractors/',
            '/v1/users/contractor/me/',
            '/v1/users/supervisor/me/',
        ];

        for (const endpoint of protectedEndpoints) {
            const res = await client.get<unknown>(endpoint);
            expect(res.status, `Expected 401 on unauthenticated GET ${endpoint}`).toBe(401);
            assertNoServerInfoLeak(res.data);
        }
    });

    test('[API-SEC-002] BFLA: Contractor JWT cannot access CRM Agent or CRM Contractor endpoints', async () => {
        const { phone, otp } = getRequiredContractorCreds();
        const apiUrl = getRequiredApiUrl();
        const authApi = new ToworkAuthApi(apiUrl);
        const { token } = await authApi.loginContractorWithOtp(phone, otp);
        const client = new HttpClient(apiUrl);
        const contractorHeaders = { Authorization: `Bearer ${token}` };

        const privilegedEndpoints = ['/v1/users/agent/orders/', '/v1/users/crm/contractors/'];
        for (const endpoint of privilegedEndpoints) {
            const res = await client.get<unknown>(endpoint, { headers: contractorHeaders });
            expect([401, 403], `SECURITY BFLA: Contractor token gained ${res.status} on ${endpoint}!`).toContain(
                res.status
            );
            assertNoServerInfoLeak(res.data);
        }
    });

    test('[API-SEC-003] Login and OTP endpoints resist SQLi, XSS, oversized, and boundary inputs without 500 or stack leaks @boundary', async () => {
        const client = new HttpClient(getRequiredApiUrl());

        for (const probe of SECURITY_FUZZ_PAYLOADS) {
            const loginRes = await client.post<unknown>('/v1/users/login/', {
                email: probe.value,
                password: probe.value,
            });
            expect(loginRes.status, `5xx error on login fuzz (${probe.label})`).toBeLessThan(500);
            expect([400, 401, 422]).toContain(loginRes.status);
            assertNoServerInfoLeak(loginRes.data);
        }

        for (const [label, badPhone] of Object.entries(PHONE_BOUNDARY_CASES)) {
            const otpRes = await client.post<unknown>('/v1/users/contractor/otp/request/', {
                phone: badPhone,
                device_type: 'ios',
            });
            expect(otpRes.status, `5xx error on OTP phone boundary (${label}: "${badPhone}")`).toBeLessThan(500);
            expect([400, 422], `Expected 400/422 on OTP phone boundary (${label}: "${badPhone}")`).toContain(
                otpRes.status
            );
            assertNoServerInfoLeak(otpRes.data);
        }
    });
});
