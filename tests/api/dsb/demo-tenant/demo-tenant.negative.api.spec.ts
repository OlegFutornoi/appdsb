import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';
import { probeCrossChainBolaResults, resolveDemoActorConfig } from '@shared/helpers/dsbTenantIsolationHelpers.js';

function getDsbBaseUrl(): string {
    const env = getEnv();
    const baseUrl = env.DSB_ADMIN_API_URL || env.ADMIN_API_URL;
    if (!baseUrl) {
        throw new Error(`Missing DSB_ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return baseUrl.replace(/\/+$/, '');
}

function requireForaCredentials(): {
    adminEmail: string;
    adminPassword: string;
    agentEmail: string;
    agentPassword: string;
    contractorPhone: string;
    contractorOtp: string;
} {
    const env = getEnv();
    if (
        !env.DSB_FORA_ADMIN_EMAIL ||
        !env.DSB_FORA_ADMIN_PASSWORD ||
        !env.DSB_FORA_AGENT_EMAIL ||
        !env.DSB_FORA_AGENT_PASSWORD ||
        !env.DSB_CONTRACTOR_1_PHONE ||
        !env.DSB_CONTRACTOR_1_OTP
    ) {
        throw new Error(
            'Missing DSB_FORA_ADMIN_*, DSB_FORA_AGENT_*, or DSB_CONTRACTOR_1_* in .env.<env> for cross-tenant isolation tests'
        );
    }
    return {
        adminEmail: env.DSB_FORA_ADMIN_EMAIL,
        adminPassword: env.DSB_FORA_ADMIN_PASSWORD,
        agentEmail: env.DSB_FORA_AGENT_EMAIL,
        agentPassword: env.DSB_FORA_AGENT_PASSWORD,
        contractorPhone: env.DSB_CONTRACTOR_1_PHONE,
        contractorOtp: env.DSB_CONTRACTOR_1_OTP,
    };
}

function extractOrdersClientIds(data: unknown): string[] {
    const rows = Array.isArray(data)
        ? data
        : ((data as { results?: Array<{ client?: { id?: string } }> } | null)?.results ?? []);
    return rows.map((r) => (r as { client?: { id?: string } }).client?.id).filter((id): id is string => Boolean(id));
}

test.describe(
    'DSB DEMO Tenant Baseline Isolation & RBAC (Negative) — https://redmine.eco-n-tech.co.uk/issues/23635',
    {
        tag: [
            '@dsb_api', // product
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@security', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 120_000 });

        test('[DSB-DEMO-008] Verifies strict cross-tenant isolation between DEMO and Fora (stores, orders, contractors)', async () => {
            const fora = requireForaCredentials();
            const demoCfg = resolveDemoActorConfig();
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const demoApi = new DemoTenantApi(baseUrl);

            const demoAdminLogin = await authApi.loginWithEmail(demoCfg.adminEmail, demoCfg.adminPassword);
            const foraAdminLogin = await authApi.loginWithEmail(fora.adminEmail, fora.adminPassword);

            const demoCompanies = await demoApi.listCompanies(demoAdminLogin.token);
            const foraCompanies = await demoApi.listCompanies(foraAdminLogin.token);

            const demoCompanyIds = new Set(demoCompanies.map((c) => c.id));
            const foraCompanyIds = new Set(foraCompanies.map((c) => c.id));

            for (const id of demoCompanyIds) {
                expect(foraCompanyIds.has(id), `DEMO store ${id} must not appear in Fora`).toBe(false);
            }
            for (const storeName of demoCfg.expectedStores) {
                expect(
                    foraCompanies.some((c) => c.name === storeName),
                    `Fora must not see ${storeName}`
                ).toBe(false);
            }

            expect(foraCompanies.length).toBeGreaterThan(0);
            const crossStoreRes = await demoApi.probeRaw('GET', `/v1/companies/company/${foraCompanies[0].id}/`, {
                token: demoAdminLogin.token,
            });
            expect([403, 404]).toContain(crossStoreRes.status);

            const demoAgentLogin = await authApi.loginWithEmail(demoCfg.agentEmail, demoCfg.agentPassword);
            const demoOrdersRes = await demoApi.probeRaw('GET', '/v1/orders/order/', {
                token: demoAgentLogin.token,
                query: { page_size: 50 },
            });
            expect(demoOrdersRes.ok).toBe(true);
            for (const clientId of extractOrdersClientIds(demoOrdersRes.data)) {
                expect(foraCompanyIds.has(clientId), `DEMO order client ${clientId} belongs to Fora`).toBe(false);
            }

            const foraAgentLogin = await authApi.loginWithEmail(fora.agentEmail, fora.agentPassword);
            const checkRes = await demoApi.probeRaw('GET', '/v1/users/crm/contractors/check-phone/', {
                token: foraAgentLogin.token,
                query: { phone: demoCfg.contractorPhone },
            });
            expect(checkRes.ok).toBe(true);
            // Note: on staging, if the DEMO contractor phone is unique to DEMO, Fora check-phone returns exists=false
            expect((checkRes.data as { exists?: boolean }).exists).toBe(false);
        });

        test('[DSB-DEMO-010] Verifies unauthenticated 401 and cross-role 403 RBAC boundaries on tenant endpoints', async () => {
            const fora = requireForaCredentials();
            const demoCfg = resolveDemoActorConfig();
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const demoApi = new DemoTenantApi(baseUrl);

            const unauthTenantMe = await demoApi.probeRaw('GET', '/v1/tenants/me/');
            expect(unauthTenantMe.status).toBe(401);

            const unauthStaff = await demoApi.probeRaw('POST', '/v1/tenants/staff/', {
                body: {
                    role: 'agent',
                    name: 'Unauth',
                    phone: '+380999635097',
                    email: 'unauth@dospravy-demo.test',
                },
            });
            expect(unauthStaff.status).toBe(401);

            const contractorLogin = await authApi.loginContractorWithOtp(fora.contractorPhone, fora.contractorOtp);
            const contractorStaffRes = await demoApi.probeRaw('POST', '/v1/tenants/staff/', {
                token: contractorLogin.token,
                body: {
                    role: 'agent',
                    name: 'Role Escalation',
                    phone: '+380999635096',
                    email: 'escalation@dospravy-demo.test',
                },
            });
            expect(contractorStaffRes.status).toBe(403);

            const hrLogin = await demoApi.loginContactPersonWithEmail(demoCfg.hrEmail, demoCfg.hrPassword);
            const hrCrmRes = await demoApi.probeRaw('GET', '/v1/users/crm/contractors/', {
                token: hrLogin.token,
            });
            expect(hrCrmRes.status).toBe(403);
        });

        test('[DSB-DEMO-013] Verifies cross-chain HR & Supervisor BOLA inside Озерний торг (Липова нива <-> Сад і комора)', async () => {
            const results = await probeCrossChainBolaResults(getDsbBaseUrl());
            for (const r of results) {
                expect.soft([403, 404], r.label).toContain(r.status);
            }
        });
    }
);
