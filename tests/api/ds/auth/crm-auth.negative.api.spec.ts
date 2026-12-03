import { test, expect } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function getRequiredApiUrl(): string {
    const apiUrl = getEnv().ADMIN_API_URL;
    if (!apiUrl) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${getEnv().TEST_ENV}`);
    }
    return apiUrl;
}

test.describe(
    'Towork CRM Auth API (Negative & Boundary)',
    {
        tag: [
            '@ds_crm_api', // product
            '@prod', // env
            '@prod_safe', // safety
            '@regression', // level
            '@negative', // type
            '@auth', // feature
        ],
    },
    () => {
        test('[API-AUTH-002] Rejects invalid CRM credentials with 400/401 @smoke', async () => {
            const client = new HttpClient(getRequiredApiUrl());
            const res = await client.post<Record<string, unknown>>('/v1/users/login/', {
                email: 'nonexistent.qa.audit@example.invalid',
                password: 'WrongPassword123!',
            });
            expect([400, 401]).toContain(res.status);
            assertNoServerInfoLeak(res.data);
            expect(res.data?.access).toBeUndefined();
            expect(res.data?.token).toBeUndefined();
        });

        test('[API-AUTH-003] Rejects empty and malformed login payloads @boundary', async () => {
            const client = new HttpClient(getRequiredApiUrl());
            const invalidPayloads = [
                { email: '', password: '' },
                { email: 'not-an-email', password: 'SomePassword1!' },
                { email: 'missing.password@example.com' },
            ];

            for (const payload of invalidPayloads) {
                const res = await client.post<Record<string, unknown>>('/v1/users/login/', payload);
                expect([400, 401, 422]).toContain(res.status);
                assertNoServerInfoLeak(res.data);
                expect(res.data?.access).toBeUndefined();
            }
        });
    }
);
