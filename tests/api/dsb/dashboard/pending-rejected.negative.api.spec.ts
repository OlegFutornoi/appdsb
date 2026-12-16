import { expect, test } from '@playwright/test';
import { requireDsbBillingApiEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { DashboardApi, getDynamicDashboardPeriod } from '@shared/api/dsb/dashboardApi.js';
import { dashboardPendingPageSchema } from '@shared/api/dsb/schemas/dashboard.schema.js';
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

function assertPendingBvaOrFuzz200Body(
    label: string,
    body: Record<string, unknown>,
    status: number,
    data: unknown,
    baselineCount: number
): void {
    if (status !== 200) return;
    const parsed = assertSchema(dashboardPendingPageSchema, data, `POST /pending/ (${label})`);
    if (label.includes('unknown client UUID')) {
        expect(parsed.count).toBe(0);
        expect(parsed.results).toHaveLength(0);
    }
    if (label.includes('oversized limit')) {
        expect(parsed.results.length).toBeLessThanOrEqual(1000);
    }
    if ('search' in body) {
        // BE /pending/ currently ignores `search` (returns tenant-scoped baseline); verify SQLi/XSS never dumps extra rows.
        expect(
            parsed.count,
            `OWASP API8: search fuzz "${label}" must not bypass tenant scope or return more rows than baseline`
        ).toBeLessThanOrEqual(baselineCount);
    }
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

            const baseline = await api.getPending(period, adminAuth.token);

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
                assertPendingBvaOrFuzz200Body(bvaCase.label, bvaCase.body, res.status, res.data, baseline.count);
            }
        });

        test('[DSB-DASH-029] Non-existent calendar date 2026-02-30 on POST /v1/tenants/dashboard/pending/ returns 400 instead of 500 (known bug #125668)', async () => {
            test.fail(
                true,
                'Known minor bug from Journal #125668: 2026-02-30 returns HTTP 500 ValueError instead of 400 — https://redmine.eco-n-tech.co.uk/issues/23591'
            );
            const env = requireDsbBillingApiEnv();
            const authApi = new ToworkAuthApi(env.apiUrl);
            const adminAuth = await authApi.loginWithEmail(env.adminEmail, env.adminPassword);
            const api = createDashboardApi();

            const res = await api.rawPost(
                'pending/',
                { date_from: '2026-02-30', date_to: '2026-03-05' },
                adminAuth.token
            );
            expect(res.status).toBe(400);
            assertNoServerInfoLeak(res.data);
        });
    }
);
