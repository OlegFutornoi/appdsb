import { test, expect } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { assertSchema, paginatedOrdersSchema } from '@shared/api/common/schemas/core.schema.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function getRequiredApiUrl(): string {
    const apiUrl = getEnv().ADMIN_API_URL;
    if (!apiUrl) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${getEnv().TEST_ENV}`);
    }
    return apiUrl;
}

test.describe(
    'Towork CRM Auth API (Positive)',
    {
        tag: [
            '@ds_crm_api', // product
            '@prod', // env
            '@prod_safe', // safety
            '@smoke', // level
            '@regression', // level
            '@positive', // type
            '@auth', // feature
        ],
    },
    () => {
        test('[API-AUTH-001] CRM Agent can authenticate and fetch orders matching Zod contract', async () => {
            const apiUrl = getRequiredApiUrl();
            const authApi = new ToworkAuthApi(apiUrl);
            const authManager = authApi.createRoleAuthManager('agent');

            const headers = await test.step('Authenticate as CRM Agent', async () => {
                const authHeaders = await authManager.getAuthHeader();
                expect(authHeaders.Authorization).toMatch(/^Bearer .+/);
                return authHeaders;
            });

            await test.step('Fetch agent orders and validate strict Zod contract', async () => {
                const client = new HttpClient(apiUrl);
                const res = await client.get<unknown>('/v1/users/agent/orders/', { headers });
                expect(res.status).toBe(200);
                assertNoServerInfoLeak(res.data);
                const orders = assertSchema(paginatedOrdersSchema, res.data, 'GET /v1/users/agent/orders/');
                expect(orders.count).toBeGreaterThanOrEqual(orders.results.length);
            });
        });
    }
);
