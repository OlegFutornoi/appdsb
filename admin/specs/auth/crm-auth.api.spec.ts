import { test, expect } from '@playwright/test';
import { z } from 'zod';
import { getEnv } from '../../../config/env.js';
import { ToworkAuthApi } from '../../../shared/api/admin/authApi.js';
import { HttpClient } from '../../../shared/api/httpClient.js';

const paginatedOrdersSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    results: z.array(z.unknown()),
});

function getRequiredApiUrl(): string {
    const apiUrl = getEnv().ADMIN_API_URL;
    if (!apiUrl) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${getEnv().TEST_ENV}`);
    }
    return apiUrl;
}

test.describe('Towork CRM Auth API @smoke @regression', () => {
    test('[ADMIN-AUTH-001] CRM Agent can authenticate and fetch orders', async () => {
        const apiUrl = getRequiredApiUrl();
        const authApi = new ToworkAuthApi(apiUrl);
        const authManager = authApi.createRoleAuthManager('agent');

        const headers = await test.step('Authenticate as CRM Agent', async () => {
            const authHeaders = await authManager.getAuthHeader();
            expect(authHeaders.Authorization).toMatch(/^Bearer .+/);
            return authHeaders;
        });

        await test.step('Fetch agent orders and validate response contract', async () => {
            const client = new HttpClient(apiUrl);
            const res = await client.get<unknown>('/v1/users/agent/orders/', { headers });
            expect(res.status).toBe(200);
            const parsed = paginatedOrdersSchema.safeParse(res.data);
            expect(parsed.success, parsed.success ? '' : parsed.error.message).toBe(true);
        });
    });

    test('[ADMIN-AUTH-002] Rejects invalid CRM credentials with 400/401 @negative', async () => {
        const client = new HttpClient(getRequiredApiUrl());
        const res = await client.post<Record<string, unknown>>('/v1/users/login/', {
            email: 'nonexistent.qa.audit@example.invalid',
            password: 'WrongPassword123!',
        });
        expect([400, 401]).toContain(res.status);
        expect(res.data?.access).toBeUndefined();
        expect(res.data?.token).toBeUndefined();
    });
});
