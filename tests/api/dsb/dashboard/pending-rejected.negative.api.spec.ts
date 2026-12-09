import { expect, test } from '@playwright/test';
import { requireDsbBillingApiEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DashboardApi, getDynamicDashboardPeriod } from '@shared/api/dsb/dashboardApi.js';
import {
    PENDING_INVALID_DATE_BVA_CASES,
    PENDING_PAGINATION_BVA_CASES,
    PENDING_SECURITY_FUZZ_CASES,
} from '@shared/helpers/dashboardPendingCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function createDashboardApi(): DashboardApi {
    const env = requireDsbBillingApiEnv();
    return new DashboardApi({
        baseUrl: env.apiUrl,
        adminEmail: env.adminEmail,
        adminPassword: env.adminPassword,
    });
}

test.describe(
    'DSB Dashboard Pending & Refused API (Negative Auth Guard) — https://redmine.eco-n-tech.co.uk/issues/23591',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@prod_safe', // env safety (read-only)
            '@regression', // suite level
            '@negative', // test type
            '@security', // OWASP auth guard
            '@orders', // feature
        ],
    },
    () => {
        test('[DSB-DASH-016] Unauthenticated POST & GET /v1/tenants/dashboard/pending/ return 401 with zero server info leak', async () => {
            const api = createDashboardApi();
            const period = getDynamicDashboardPeriod(30);

            const [postNoAuth, getNoAuth, postBadToken, getBadToken] = await Promise.all([
                api.rawPost('pending/', period),
                api.rawGet('pending/', period),
                api.rawPost('pending/', period, 'invalid.jwt.token'),
                api.rawGet('pending/', period, 'invalid.jwt.token'),
            ]);

            for (const res of [postNoAuth, getNoAuth, postBadToken, getBadToken]) {
                expect(res.status, `Expected 401 on unauthorized /pending/ (got ${res.status})`).toBe(401);
                assertNoServerInfoLeak(res.data);
            }
        });
    }
);

test.describe(
    'DSB Dashboard Pending & Refused API (Negative RBAC, BVA & Security Fuzzing) — https://redmine.eco-n-tech.co.uk/issues/23591',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@mutating', // performs live OTP logins & OWASP injection fuzzing — never run on prod
            '@regression', // suite level
            '@negative', // test type
            '@boundary', // BVA
            '@security', // RBAC & OWASP fuzzing
            '@orders', // feature
        ],
    },
    () => {
        test('[DSB-DASH-017] Non-CRM roles (HR and Contractor) receive 403 Forbidden on both POST & GET /v1/tenants/dashboard/pending/', async () => {
            const env = requireDsbBillingApiEnv();
            const period = getDynamicDashboardPeriod(30);
            const authApi = new ToworkAuthApi(env.apiUrl);
            const api = createDashboardApi();

            const [hrToken, contractorAuth] = await Promise.all([
                authApi.createHrAuthManager({ phone: env.hrPhone, otp: env.hrOtp }).getToken(),
                authApi.loginContractorWithOtp(env.contractorPhone, env.contractorOtp),
            ]);

            const forbiddenRoles = [
                { role: 'HR', token: hrToken },
                { role: 'Contractor', token: contractorAuth.token },
            ];

            for (const { role, token } of forbiddenRoles) {
                const [postRes, getRes] = await Promise.all([
                    api.rawPost('pending/', period, token),
                    api.rawGet('pending/', period, token),
                ]);
                expect(postRes.status, `${role} must get 403 on POST /pending/`).toBe(403);
                expect(getRes.status, `${role} must get 403 on GET /pending/`).toBe(403);
                assertNoServerInfoLeak(postRes.data);
                assertNoServerInfoLeak(getRes.data);
            }
        });

        test('[DSB-DASH-018] BVA & injection payloads on /v1/tenants/dashboard/pending/ never return 500 or leak stack traces', async () => {
            const env = requireDsbBillingApiEnv();
            const authApi = new ToworkAuthApi(env.apiUrl);
            const adminAuth = await authApi.loginWithEmail(env.adminEmail, env.adminPassword);
            const api = createDashboardApi();
            const period = getDynamicDashboardPeriod(30);

            for (const bvaCase of PENDING_INVALID_DATE_BVA_CASES) {
                const res = await api.rawPost('pending/', bvaCase.body, adminAuth.token);
                expect(
                    bvaCase.expectedStatuses,
                    `Date BVA "${bvaCase.label}" returned unexpected HTTP ${res.status}`
                ).toContain(res.status);
                assertNoServerInfoLeak(res.data);
            }

            for (const bvaCase of [...PENDING_PAGINATION_BVA_CASES, ...PENDING_SECURITY_FUZZ_CASES]) {
                const res = await api.rawPost('pending/', { ...period, ...bvaCase.body }, adminAuth.token);
                expect(
                    bvaCase.expectedStatuses,
                    `Filter BVA/Fuzz "${bvaCase.label}" returned unexpected HTTP ${res.status}`
                ).toContain(res.status);
                assertNoServerInfoLeak(res.data);
            }
        });
    }
);
