import { expect, test } from '@playwright/test';
import { requireDsbBillingApiEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { BillingApi } from '@shared/api/dsb/billingApi.js';
import { billingSnapshotListResponseSchema } from '@shared/api/dsb/schemas/billing.schema.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

const NON_EXISTENT_UUID = '00000000-0000-4000-8000-000000000000';

function assertSafeNegativePaginationResponse(status: number, data: unknown): void {
    expect([200, 400, 422], `Unexpected status ${status} on negative pagination`).toContain(status);
    if (status === 200) {
        assertSchema(
            billingSnapshotListResponseSchema,
            data,
            'GET /v1/tenants/billing/snapshots/ (negative pagination)'
        );
    }
    assertNoServerInfoLeak(data);
}

test.describe(
    'DSB Billing & Invoices API (Negative, RBAC & Boundary) — https://redmine.eco-n-tech.co.uk/issues/23169',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@regression', // suite level
            '@negative', // test type
            '@security', // RBAC / auth security
            '@boundary', // boundary & fuzz inputs
            '@mutating', // runs SQLi/path-traversal fuzz probes & live OTP login — never run on prod
            '@auth', // feature
        ],
    },
    () => {
        test('[DSB-BILLING-005] Unauthenticated requests to all billing endpoints return 401 without info leaks', async () => {
            const env = requireDsbBillingApiEnv();
            const billingApi = new BillingApi({
                baseUrl: env.apiUrl,
                adminEmail: env.adminEmail,
                adminPassword: env.adminPassword,
            });

            const snapshotId = await billingApi.getFirstSnapshotId();

            const endpoints = [
                '/v1/tenants/billing/',
                '/v1/tenants/billing/snapshots/',
                `/v1/tenants/billing/snapshots/${snapshotId}/`,
                `/v1/tenants/billing/snapshots/${snapshotId}/invoice/`,
                `/v1/tenants/billing/snapshots/${snapshotId}/report/`,
            ];

            for (const endpoint of endpoints) {
                const res = await billingApi.probeEndpoint(endpoint);
                expect(res.status, `Expected 401 on unauthenticated GET ${endpoint}`).toBe(401);
                assertNoServerInfoLeak(res.data);
            }
        });

        test('[DSB-BILLING-006] BFLA: CRM Agent, HR, and Contractor roles receive 403 on all billing endpoints', async () => {
            const env = requireDsbBillingApiEnv();
            const authApi = new ToworkAuthApi(env.apiUrl);
            const billingApi = new BillingApi({
                baseUrl: env.apiUrl,
                adminEmail: env.adminEmail,
                adminPassword: env.adminPassword,
            });

            const snapshotId = await billingApi.getFirstSnapshotId();

            const [agentAuth, hrToken, contractorAuth] = await Promise.all([
                authApi.loginWithEmail(env.agentEmail, env.agentPassword),
                authApi.createHrAuthManager({ phone: env.hrPhone, otp: env.hrOtp }).getToken(),
                authApi.loginContractorWithOtp(env.contractorPhone, env.contractorOtp),
            ]);

            const roleTokens = [
                { role: 'CRM Agent', token: agentAuth.token },
                { role: 'HR', token: hrToken },
                { role: 'Contractor', token: contractorAuth.token },
            ];

            const endpoints = [
                '/v1/tenants/billing/',
                '/v1/tenants/billing/snapshots/',
                `/v1/tenants/billing/snapshots/${snapshotId}/`,
                `/v1/tenants/billing/snapshots/${snapshotId}/invoice/`,
                `/v1/tenants/billing/snapshots/${snapshotId}/report/`,
            ];

            for (const { role, token } of roleTokens) {
                for (const endpoint of endpoints) {
                    const res = await billingApi.probeEndpoint(endpoint, { token });
                    expect(res.status, `SECURITY BFLA: ${role} gained ${res.status} on ${endpoint}`).toBe(403);
                    assertNoServerInfoLeak(res.data);
                }
            }
        });

        test('[DSB-BILLING-007] Invalid, non-existent, and fuzz snapshot IDs & pagination return 400/404 without 5xx leaks', async () => {
            const env = requireDsbBillingApiEnv();
            const billingApi = new BillingApi({
                baseUrl: env.apiUrl,
                adminEmail: env.adminEmail,
                adminPassword: env.adminPassword,
            });
            const authHeader = await billingApi.getAuthHeader();
            const token = authHeader.Authorization.replace(/^Bearer\s+/, '');

            const nonExistentEndpoints = [
                `/v1/tenants/billing/snapshots/${NON_EXISTENT_UUID}/`,
                `/v1/tenants/billing/snapshots/${NON_EXISTENT_UUID}/invoice/`,
                `/v1/tenants/billing/snapshots/${NON_EXISTENT_UUID}/report/`,
            ];
            for (const endpoint of nonExistentEndpoints) {
                const res = await billingApi.probeEndpoint(endpoint, { token });
                expect(res.status, `Expected 404 on non-existent snapshot ${endpoint}`).toBe(404);
                assertNoServerInfoLeak(res.data);
            }

            const malformedIds = ['not-a-uuid', '123', "' OR '1'='1", '..%2F..%2F'];
            for (const badId of malformedIds) {
                const res = await billingApi.probeEndpoint(
                    `/v1/tenants/billing/snapshots/${encodeURIComponent(badId)}/`,
                    {
                        token,
                    }
                );
                expect(res.status, `5xx leak on malformed snapshot ID "${badId}"`).toBeLessThan(500);
                expect([400, 404]).toContain(res.status);
                assertNoServerInfoLeak(res.data);
            }

            const badPagination = await billingApi.probeEndpoint('/v1/tenants/billing/snapshots/', {
                token,
                query: { limit: -1, offset: -5 },
            });
            assertSafeNegativePaginationResponse(badPagination.status, badPagination.data);
        });
    }
);
