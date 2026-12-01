import { expect, test } from '@playwright/test';
import { requireDsbBillingApiEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/admin/authApi.js';
import { DashboardApi, getDynamicDashboardPeriod, type DashboardExportPath } from '@shared/api/admin/dashboardApi.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

const EXPORT_PATHS: DashboardExportPath[] = [
    'people/locations/export/',
    'people/categories/export/',
    'people/staff/export/',
    'outcomes/export/',
];

const JSON_PATHS = ['', 'locations/', 'people/', 'people/locations/', 'people/categories/', 'outcomes/'];

test.describe(
    'DSB Dashboard Part 3 API (Negative & RBAC) — https://redmine.eco-n-tech.co.uk/issues/23505 (#23504)',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@regression', // suite level
            '@negative', // test type
            '@security', // security / RBAC
            '@mutating', // runs live OTP logins for HR & Contractor — never run on prod
            '@profile', // feature
        ],
    },
    () => {
        test('[DSB-DASH-008] Unauthenticated requests to dashboard and all 4 XLSX export endpoints return 401', async () => {
            const env = requireDsbBillingApiEnv();
            const period = getDynamicDashboardPeriod(365);
            const api = new DashboardApi({
                baseUrl: env.apiUrl,
                adminEmail: env.adminEmail,
                adminPassword: env.adminPassword,
            });

            for (const subPath of [...JSON_PATHS, ...EXPORT_PATHS]) {
                const res = await api.rawPost(subPath, period);
                expect(res.status, `Unauthenticated POST /v1/tenants/dashboard/${subPath} must return 401`).toBe(401);
                assertNoServerInfoLeak(res.data);
            }
        });

        test('[DSB-DASH-009] Non-CRM roles (HR and Contractor) receive 403 Forbidden on all dashboard and XLSX export endpoints', async () => {
            const env = requireDsbBillingApiEnv();
            const period = getDynamicDashboardPeriod(365);
            const authApi = new ToworkAuthApi(env.apiUrl);
            const api = new DashboardApi({
                baseUrl: env.apiUrl,
                adminEmail: env.adminEmail,
                adminPassword: env.adminPassword,
            });

            const [hrToken, contractorAuth] = await Promise.all([
                authApi.createHrAuthManager({ phone: env.hrPhone, otp: env.hrOtp }).getToken(),
                authApi.loginContractorWithOtp(env.contractorPhone, env.contractorOtp),
            ]);

            const forbiddenRoles = [
                { role: 'HR', token: hrToken },
                { role: 'Contractor', token: contractorAuth.token },
            ];

            for (const { role, token } of forbiddenRoles) {
                for (const subPath of JSON_PATHS) {
                    const res = await api.rawPost(subPath, period, token);
                    expect(res.status, `${role} must get 403 on dashboard/${subPath}`).toBe(403);
                    assertNoServerInfoLeak(res.data);
                }

                for (const exportPath of EXPORT_PATHS) {
                    const exportRes = await api.downloadExport(exportPath, period, token);
                    expect(exportRes.status, `${role} must get 403 on ${exportPath}`).toBe(403);
                    assertNoServerInfoLeak(exportRes.buffer.toString('utf8'));
                }
            }
        });

        test('[DSB-DASH-010] Malformed date formats and reversed date ranges return 400/422 without info leaks on dashboard and exports', async () => {
            const env = requireDsbBillingApiEnv();
            const period = getDynamicDashboardPeriod(30);
            const authApi = new ToworkAuthApi(env.apiUrl);
            const adminLogin = await authApi.loginWithEmail(env.adminEmail, env.adminPassword);
            const api = new DashboardApi({
                baseUrl: env.apiUrl,
                adminEmail: env.adminEmail,
                adminPassword: env.adminPassword,
            });

            const malformedPayloads = [
                { date_from: 'not-a-date', date_to: period.date_to },
                { date_from: period.date_to, date_to: period.date_from },
            ];

            for (const subPath of ['', 'outcomes/export/']) {
                for (const payload of malformedPayloads) {
                    const res = await api.rawPost(subPath, payload, adminLogin.token);
                    expect(
                        [400, 422],
                        `Malformed payload ${JSON.stringify(payload)} on dashboard/${subPath} must return 400/422 (got ${res.status})`
                    ).toContain(res.status);
                    assertNoServerInfoLeak(res.data);
                }
            }
        });
    }
);
