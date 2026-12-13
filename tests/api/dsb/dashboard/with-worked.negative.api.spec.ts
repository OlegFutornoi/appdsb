import { expect, test } from '@playwright/test';
import { requireDsbBillingApiEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DashboardApi, getDynamicDashboardPeriod } from '@shared/api/dsb/dashboardApi.js';
import { OnboardingApi } from '@shared/api/dsb/onboardingApi.js';
import {
    UNKNOWN_CLIENT_UUID,
    WORKED_OVERVIEW_BVA_CASES,
    WORKED_OVERVIEW_SECURITY_FUZZ_CASES,
} from '@shared/helpers/dashboardWorkedCases.js';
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
    'DSB Dashboard Funnel with_worked API (Negative Foreign Tenant Isolation) — https://redmine.eco-n-tech.co.uk/issues/23570',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@prod_safe', // env safety (read-only)
            '@regression', // suite level
            '@negative', // test type
            '@security', // tenant isolation
            '@orders', // feature
        ],
    },
    () => {
        test('[DSB-DASH-027] Foreign or unknown client UUID returns 200 with zero funnel counters and zero cross-tenant leakage on POST & GET /v1/tenants/dashboard/', async () => {
            const api = createDashboardApi();
            const period = getDynamicDashboardPeriod(365);
            const foreignFilter = { ...period, client: [UNKNOWN_CLIENT_UUID] };

            const [postOverview, getOverview] = await Promise.all([
                api.getOverview(foreignFilter),
                api.getOverviewViaGet(foreignFilter),
            ]);

            for (const overview of [postOverview, getOverview]) {
                expect(overview.funnel.created).toBe(0);
                expect(overview.funnel.with_apply).toBe(0);
                expect(overview.funnel.with_confirmed).toBe(0);
                expect(overview.funnel.with_worked).toBe(0);
                expect(overview.funnel.with_rated).toBe(0);
                expect(overview.funnel.leaks, 'Overview funnel.leaks must be present').toBeDefined();
                expect(overview.funnel.leaks!.worked_not_rated).toBe(0);
                expect(overview.kpis?.worked, 'Overview kpis.worked must be present').toBeDefined();
                expect(overview.kpis!.worked.agreed_assignments).toBe(0);
            }
        });
    }
);

test.describe(
    'DSB Dashboard Funnel with_worked API (Negative RBAC & Auth Guard) — https://redmine.eco-n-tech.co.uk/issues/23570',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@mutating', // performs live OTP/supervisor logins — never run on prod
            '@regression', // suite level
            '@negative', // test type
            '@security', // RBAC & Auth guard
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ mode: 'serial' });

        test('[DSB-DASH-025] RBAC & Auth guard: HR, Supervisor, and Contractor receive 403 while unauthenticated and invalid JWT receive 401 on POST & GET /v1/tenants/dashboard/', async () => {
            const env = requireDsbBillingApiEnv();
            const period = getDynamicDashboardPeriod(30);
            const authApi = new ToworkAuthApi(env.apiUrl);
            const onboardingApi = new OnboardingApi(env.apiUrl);
            const api = createDashboardApi();

            // 1. Unauthenticated & invalid JWT -> 401
            const [postNoAuth, getNoAuth, postBadJwt, getBadJwt] = await Promise.all([
                api.rawPost('', period),
                api.rawGet('', period),
                api.rawPost('', period, 'invalid.jwt.token'),
                api.rawGet('', period, 'invalid.jwt.token'),
            ]);
            for (const res of [postNoAuth, getNoAuth, postBadJwt, getBadJwt]) {
                expect(res.status, `Expected 401 on unauthenticated/invalid JWT (got ${res.status})`).toBe(401);
                assertNoServerInfoLeak(res.data);
            }

            // 2. Lower-privilege authenticated roles (HR, Supervisor, Contractor) -> 403
            const [hrToken, supervisorAuth, contractorAuth] = await Promise.all([
                authApi.createHrAuthManager({ phone: env.hrPhone, otp: env.hrOtp }).getToken(),
                onboardingApi.resetSupervisorAndLogin(),
                authApi.loginContractorWithOtp(env.contractorPhone, env.contractorOtp),
            ]);

            const forbiddenRoles = [
                { role: 'HR', token: hrToken },
                { role: 'Supervisor', token: supervisorAuth.token },
                { role: 'Contractor', token: contractorAuth.token },
            ];
            expect(forbiddenRoles.length).toBeGreaterThan(0);

            for (const { role, token } of forbiddenRoles) {
                const [postRes, getRes] = await Promise.all([
                    api.rawPost('', period, token),
                    api.rawGet('', period, token),
                ]);
                expect(postRes.status, `${role} must get 403 on POST /v1/tenants/dashboard/`).toBe(403);
                expect(getRes.status, `${role} must get 403 on GET /v1/tenants/dashboard/`).toBe(403);
                assertNoServerInfoLeak(postRes.data);
                assertNoServerInfoLeak(getRes.data);
            }
        });
    }
);

test.describe(
    'DSB Dashboard Funnel with_worked API (Negative BVA & Security Fuzzing) — https://redmine.eco-n-tech.co.uk/issues/23570',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@mutating', // OWASP fuzzing — never run on prod
            '@regression', // suite level
            '@negative', // test type
            '@boundary', // BVA
            '@security', // OWASP fuzzing
            '@orders', // feature
        ],
    },
    () => {
        test('[DSB-DASH-026] Data-driven BVA & OWASP API8 fuzzing on POST & GET /v1/tenants/dashboard/ returns 400/422 with zero 5xx and zero server info leaks', async () => {
            const env = requireDsbBillingApiEnv();
            const authApi = new ToworkAuthApi(env.apiUrl);
            const adminAuth = await authApi.loginWithEmail(env.adminEmail, env.adminPassword);
            const api = createDashboardApi();

            const allCases = [...WORKED_OVERVIEW_BVA_CASES, ...WORKED_OVERVIEW_SECURITY_FUZZ_CASES];
            expect(allCases.length).toBeGreaterThan(0);

            for (const testCase of allCases) {
                const [postRes, getRes] = await Promise.all([
                    api.rawPost('', testCase.postBody, adminAuth.token),
                    api.rawGet('', testCase.getQuery, adminAuth.token),
                ]);

                expect(
                    testCase.expectedStatuses,
                    `POST "${testCase.label}" returned unexpected HTTP ${postRes.status}`
                ).toContain(postRes.status);
                expect(
                    testCase.expectedStatuses,
                    `GET "${testCase.label}" returned unexpected HTTP ${getRes.status}`
                ).toContain(getRes.status);

                assertNoServerInfoLeak(postRes.data);
                assertNoServerInfoLeak(getRes.data);
                expect(JSON.stringify(postRes.data).length).toBeGreaterThan(2);
                expect(JSON.stringify(getRes.data).length).toBeGreaterThan(2);
            }
        });
    }
);
