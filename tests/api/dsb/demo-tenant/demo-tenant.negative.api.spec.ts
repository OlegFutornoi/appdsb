import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    DEMO_CONTACTS,
    DEMO_CONTRACTORS,
    DEMO_STAFF_ACCOUNTS,
    DEMO_STORES,
} from '@shared/helpers/dsbDemoTenantDataset.js';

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

function findFirstOwnedSpecialization(data: unknown): { name: string; parentId: string } | null {
    const results = (
        data as {
            results?: Array<{ name: string; is_owned?: boolean; parent?: { id?: string } | null }>;
        } | null
    )?.results;
    const found = results?.find((s) => s.is_owned && s.parent?.id);
    if (!found?.parent?.id) {
        return null;
    }
    return { name: found.name, parentId: found.parent.id };
}

test.describe(
    'DSB DEMO Tenant Isolation, Logic & #23635 Critical Checks (Negative) — https://redmine.eco-n-tech.co.uk/issues/23635',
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
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const demoApi = new DemoTenantApi(baseUrl);

            const demoAdminLogin = await authApi.loginWithEmail(
                DEMO_STAFF_ACCOUNTS[0].email,
                DEMO_STAFF_ACCOUNTS[0].password
            );
            const foraAdminLogin = await authApi.loginWithEmail(fora.adminEmail, fora.adminPassword);

            const demoCompanies = await demoApi.listCompanies(demoAdminLogin.token);
            const foraCompanies = await demoApi.listCompanies(foraAdminLogin.token);

            const demoCompanyIds = new Set(demoCompanies.map((c) => c.id));
            const foraCompanyIds = new Set(foraCompanies.map((c) => c.id));

            // 1. Zero overlap between DEMO and Fora stores
            for (const id of demoCompanyIds) {
                expect(foraCompanyIds.has(id), `DEMO store ${id} must not appear in Fora`).toBe(false);
            }
            for (const storeSpec of DEMO_STORES) {
                expect(
                    foraCompanies.some((c) => c.name === storeSpec.name),
                    `Fora must not see ${storeSpec.name}`
                ).toBe(false);
            }

            // 2. Cross-tenant direct read of Fora store by DEMO Admin must fail (403/404)
            expect(foraCompanies.length).toBeGreaterThan(0);
            const crossStoreRes = await demoApi.probeRaw('GET', `/v1/companies/company/${foraCompanies[0].id}/`, {
                token: demoAdminLogin.token,
            });
            expect([403, 404]).toContain(crossStoreRes.status);

            // 3. DEMO CRM orders must not include Fora orders
            const demoAgent = DEMO_STAFF_ACCOUNTS[2];
            const demoAgentLogin = await authApi.loginWithEmail(demoAgent.email, demoAgent.password);
            const demoOrdersRes = await demoApi.probeRaw('GET', '/v1/orders/order/', {
                token: demoAgentLogin.token,
                query: { page_size: 50 },
            });
            expect(demoOrdersRes.ok).toBe(true);
            for (const clientId of extractOrdersClientIds(demoOrdersRes.data)) {
                expect(foraCompanyIds.has(clientId), `DEMO order client ${clientId} belongs to Fora`).toBe(false);
            }

            // 4. Fora Agent check-phone must NOT find DEMO-exclusive contractor
            const foraAgentLogin = await authApi.loginWithEmail(fora.agentEmail, fora.agentPassword);
            const checkRes = await demoApi.probeRaw('GET', '/v1/users/crm/contractors/check-phone/', {
                token: foraAgentLogin.token,
                query: { phone: DEMO_CONTRACTORS[0].phone },
            });
            expect(checkRes.ok).toBe(true);
            expect((checkRes.data as { exists?: boolean }).exists).toBe(false);
        });

        test('[DSB-DEMO-009] Probes #23635 critical uniqueness constraints (contractor phone, company name, staff email, specialization)', async () => {
            const fora = requireForaCredentials();
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const demoApi = new DemoTenantApi(baseUrl);
            const cleanup = new CleanupRegistry();

            const demoAdminLogin = await authApi.loginWithEmail(
                DEMO_STAFF_ACCOUNTS[0].email,
                DEMO_STAFF_ACCOUNTS[0].password
            );
            const demoAgentLogin = await authApi.loginWithEmail(
                DEMO_STAFF_ACCOUNTS[2].email,
                DEMO_STAFF_ACCOUNTS[2].password
            );
            const foraAdminLogin = await authApi.loginWithEmail(fora.adminEmail, fora.adminPassword);

            try {
                // 1. Existing Fora contractor phone in DEMO CRM
                const contractorRes = await demoApi.createContractorAsCrmRaw(demoAgentLogin.token, {
                    phone: fora.contractorPhone,
                    first_name: 'Collision',
                    last_name: 'Probe',
                });
                await test.info().attach('check-1-contractor-phone', {
                    body: `${contractorRes.status}: ${JSON.stringify(contractorRes.data)}`,
                    contentType: 'text/plain',
                });
                expect(contractorRes.status).toBe(400);

                // 2. Existing Fora company name in DEMO
                const foraCompanies = await demoApi.listCompanies(foraAdminLogin.token);
                expect(foraCompanies.length).toBeGreaterThan(0);
                const dupCompanyRes = await demoApi.createCompanyMultipartRaw(
                    demoAdminLogin.token,
                    { ...DEMO_STORES[0], name: foraCompanies[0].name, shopNumber: 'DUP-999' },
                    'ba1860cf-3c5c-4324-8320-834a8ecb7cfd',
                    { name: 'Dup Probe', email: 'dup.probe@dospravy-demo.test', phone: '+380999635099' }
                );
                await test.info().attach('check-2-company-name', {
                    body: `${dupCompanyRes.status}: ${JSON.stringify(dupCompanyRes.data)}`,
                    contentType: 'text/plain',
                });
                expect(dupCompanyRes.status).toBe(400);

                // 3. Existing Fora admin email in DEMO staff
                const dupStaffRes = await demoApi.createTenantStaffRaw(demoAdminLogin.token, {
                    role: 'agent',
                    name: 'Dup Staff Probe',
                    phone: '+380999635098',
                    email: fora.adminEmail,
                    password: 'DemoPass2026!',
                });
                await test.info().attach('check-3-staff-email', {
                    body: `${dupStaffRes.status}: ${JSON.stringify(dupStaffRes.data)}`,
                    contentType: 'text/plain',
                });
                expect(dupStaffRes.status).toBe(400);

                // 4. Private specialization name collision under shared parent
                const foraSpecs = await demoApi.probeRaw('GET', '/v1/tenants/categories/specializations/', {
                    token: foraAdminLogin.token,
                });
                const ownedSpec = findFirstOwnedSpecialization(foraSpecs.data);
                expect(ownedSpec).not.toBeNull();
                const dupSpecRes = await demoApi.probeRaw('POST', '/v1/tenants/categories/specializations/', {
                    token: demoAdminLogin.token,
                    body: { name: ownedSpec!.name, parent: ownedSpec!.parentId },
                });
                await test.info().attach('check-4-specialization-name', {
                    body: `${dupSpecRes.status}: ${JSON.stringify(dupSpecRes.data)}`,
                    contentType: 'text/plain',
                });
                expect(dupSpecRes.status).toBe(400);
            } finally {
                await cleanup.runAll();
            }
        });

        test('[DSB-DEMO-010] Probes #23635 unauthenticated open-orders mixing and RBAC 401/403 boundaries', async () => {
            const fora = requireForaCredentials();
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const demoApi = new DemoTenantApi(baseUrl);

            // 1. Unauthenticated access to protected tenant endpoints must return 401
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

            // 2. Cross-role RBAC: Contractor and HR cannot create tenant staff or CRM contractors (403)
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

            const hrLogin = await demoApi.loginContactPersonWithEmail(
                DEMO_CONTACTS[0].email,
                DEMO_STAFF_ACCOUNTS[0].password
            );
            const hrCrmRes = await demoApi.probeRaw('GET', '/v1/users/crm/contractors/', {
                token: hrLogin.token,
            });
            expect(hrCrmRes.status).toBe(403);

            // 3. Unauthenticated public open feed probe (/v1/orders/order/open/ & /v2/orders/order/open/)
            const v1Open = await demoApi.probeRaw('GET', '/v1/orders/order/open/', { query: { page_size: 20 } });
            const v2Open = await demoApi.probeRaw('GET', '/v2/orders/order/open/', { query: { page_size: 20 } });
            await test.info().attach('open-feed-probe', {
                body: `v1=${v1Open.status}, v2=${v2Open.status}`,
                contentType: 'text/plain',
            });
            expect([200, 401, 403]).toContain(v1Open.status);
            expect([200, 401, 403]).toContain(v2Open.status);
        });
    }
);
