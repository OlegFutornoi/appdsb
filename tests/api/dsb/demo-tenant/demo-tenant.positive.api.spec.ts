import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { DashboardApi, getDynamicDashboardPeriod } from '@shared/api/dsb/dashboardApi.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { DEMO_CATEGORY_NAMES, DEMO_CONTACTS } from '@shared/helpers/dsbDemoTenantDataset.js';
import {
    activateDemoOrderIfNeededHelper,
    buildDemoExternalOrderBody,
    collectOfficialDemoStructureHelper,
    resolveDemoActorConfig,
    resolveMatchedContractorIdHelper,
    resolveStoreCategoryAndRateHelper,
    runOfficialDemoChainWorkflowsHelper,
    verifyDemoAccountsAuthHelper,
    verifyDemoContactsAndSupHelper,
    verifyDemoContractorsHelper,
} from '@shared/helpers/dsbTenantIsolationHelpers.js';

function getDsbBaseUrl(): string {
    const env = getEnv();
    const baseUrl = env.DSB_ADMIN_API_URL || env.ADMIN_API_URL;
    if (!baseUrl) {
        throw new Error(`Missing DSB_ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return baseUrl.replace(/\/+$/, '');
}

function getDemoOtp(): string {
    const env = getEnv();
    return env.DSB_FORA_HR_OTP || env.HR_OTP || '1111';
}

function extractOrderItems(data: unknown): unknown[] {
    if (Array.isArray(data)) {
        return data;
    }
    return (data as { results?: unknown[] } | null)?.results ?? [];
}

test.describe(
    'DSB DEMO Tenant Positive E2E & Dashboard API — https://redmine.eco-n-tech.co.uk/issues/23635',
    {
        tag: [
            '@dsb_api', // product
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 120_000 });

        test('[DSB-DEMO-001] Verifies DEMO tenant profile and active state', async () => {
            const demoCfg = resolveDemoActorConfig();
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const tenantsApi = new TenantsApi(baseUrl);

            const login = await authApi.loginWithEmail(demoCfg.adminEmail, demoCfg.adminPassword);
            const me = await tenantsApi.getTenantMe(login.token);

            expect(me.name).toBe(demoCfg.expectedTenantName);
            expect(me.is_active).toBe(true);
            expect(Boolean((me as { is_demo?: boolean }).is_demo) || !demoCfg.isOfficialDemo).toBe(true);
        });

        test('[DSB-DEMO-002] Verifies Admin, HR, and Supervisor accounts authenticate and resolve DEMO tenant', async () => {
            const checks = await verifyDemoAccountsAuthHelper(getDsbBaseUrl());
            for (const c of checks) {
                expect(c.ok, c.label).toBe(true);
            }
        });

        test('[DSB-DEMO-003] Verifies DEMO stores, HR contacts, and Supervisor', async () => {
            const demoCfg = resolveDemoActorConfig();
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const demoApi = new DemoTenantApi(baseUrl);

            const login = await authApi.loginWithEmail(demoCfg.adminEmail, demoCfg.adminPassword);
            const companies = await demoApi.listCompanies(login.token);

            for (const storeName of demoCfg.expectedStores) {
                const found = companies.find((c) => c.name === storeName);
                expect(found, `Missing store ${storeName}`).toBeDefined();
                expect(found?.is_active).toBe(true);
            }

            const contactSup = await verifyDemoContactsAndSupHelper(baseUrl, demoApi);
            for (const ok of contactSup.contactTokensOk) {
                expect(ok, 'Contact login token').toBe(true);
            }
            expect(contactSup.supListOk).toBe(true);
            expect(contactSup.supListText).toContain(contactSup.expectedSupEmail);
        });

        test('[DSB-DEMO-004] Verifies DEMO contractors exist in DEMO CRM with specializations', async () => {
            const checks = await verifyDemoContractorsHelper(getDsbBaseUrl());
            for (const c of checks) {
                expect(c.ok, c.label).toBe(true);
            }
        });

        test('[DSB-DEMO-005] Verifies full E2E demo flow: HR creates order -> CRM activates -> CRM invites contractor', async () => {
            const demoCfg = resolveDemoActorConfig();
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const demoApi = new DemoTenantApi(baseUrl);
            const cleanup = new CleanupRegistry();

            const authOverrides = {
                agent: { email: demoCfg.agentEmail, password: demoCfg.agentPassword },
                hr: { phone: DEMO_CONTACTS[0].phone, otp: getDemoOtp() },
            };
            const ordersApi = new OrdersApi(baseUrl, undefined, authOverrides);
            const invitesApi = new InvitesApi(baseUrl, undefined, authOverrides);
            const tenantsApi = new TenantsApi(baseUrl, undefined, authOverrides);

            try {
                const adminLogin = await authApi.loginWithEmail(demoCfg.adminEmail, demoCfg.adminPassword);
                const hrLogin = await demoApi.loginContactPersonWithEmail(demoCfg.hrEmail, demoCfg.hrPassword);
                const companies = await demoApi.listCompanies(adminLogin.token);
                const targetStore = companies.find((c) => c.name === demoCfg.expectedStores[0]) ?? companies[0];
                expect(targetStore).toBeDefined();

                const contractorDetail = await tenantsApi.getContractorByPhoneAsAgent(demoCfg.contractorPhone);
                const contractorCatIds = contractorDetail.categories.map((c) => c.id);
                const { catId, hourlyRate } = await resolveStoreCategoryAndRateHelper(
                    demoApi,
                    adminLogin.token,
                    targetStore.id,
                    DEMO_CATEGORY_NAMES[0],
                    contractorCatIds
                );
                expect(catId).toBeDefined();

                const now = new Date();
                const start = new Date(now.getTime() + 60_000);
                const end = new Date(start.getTime() + 2 * 3_600_000);
                const fmtDate = (d: Date): string =>
                    new Intl.DateTimeFormat('en-CA', {
                        timeZone: 'Europe/Kyiv',
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                    }).format(d);
                const fmtHm = (d: Date): string =>
                    new Intl.DateTimeFormat('en-GB', {
                        timeZone: 'Europe/Kyiv',
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                    }).format(d);

                const createRes = await demoApi.probeRaw('POST', '/v1/orders/external/', {
                    token: hrLogin.token,
                    body: buildDemoExternalOrderBody({
                        isOfficialDemo: demoCfg.isOfficialDemo,
                        clientId: targetStore.id,
                        catId,
                        hourlyRate,
                        dateStr: fmtDate(start),
                        startHm: fmtHm(start),
                        endHm: fmtHm(end),
                    }),
                });
                expect(
                    createRes.ok,
                    `POST /v1/orders/external/ failed (${createRes.status}): ${JSON.stringify(createRes.data).slice(0, 300)}`
                ).toBe(true);
                const createdOrder = createRes.data as { id: string; status?: string };
                const orderId = createdOrder.id;
                cleanup.register(`Cancel/cleanup DEMO verification order ${orderId}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(orderId);
                });

                await activateDemoOrderIfNeededHelper(
                    (id, status) => ordersApi.changeOrderStatusAsCrm(id, status),
                    orderId,
                    createdOrder.status
                );

                const matchedContractorId = await resolveMatchedContractorIdHelper(
                    demoApi,
                    adminLogin.token,
                    orderId,
                    contractorDetail.id
                );
                const invite = await invitesApi.createInviteAsCrm(orderId, matchedContractorId);
                expect(invite.invite_id).toBeTruthy();

                const invitesList = await invitesApi.listOrderInvitesAsCrm(orderId);
                expect(invitesList.some((i) => i.id === invite.invite_id)).toBe(true);
            } finally {
                await cleanup.runAll();
            }
        });

        test('[DSB-DEMO-006] Verifies seeded orders and shifts are visible in DEMO CRM orders list', async () => {
            const demoCfg = resolveDemoActorConfig();
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const demoApi = new DemoTenantApi(baseUrl);
            const agentLogin = await authApi.loginWithEmail(demoCfg.agentEmail, demoCfg.agentPassword);

            const res = await demoApi.probeRaw('GET', '/v1/orders/order/', {
                token: agentLogin.token,
                query: { page_size: 50 },
            });
            expect(res.ok).toBe(true);
            const items = extractOrderItems(res.data);
            const totalCount = (res.data as { count?: number }).count ?? items.length;
            expect(totalCount).toBeGreaterThanOrEqual(demoCfg.isOfficialDemo ? 30 : 5);
        });

        test('[DSB-DEMO-007] Verifies DEMO Dashboard KPIs and widgets return non-empty consistent data', async () => {
            const demoCfg = resolveDemoActorConfig();
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const login = await authApi.loginWithEmail(demoCfg.adminEmail, demoCfg.adminPassword);
            const dashboardApi = new DashboardApi({ baseUrl });

            const period = getDynamicDashboardPeriod(16);
            const overview = await dashboardApi.getOverview(period, login.token);
            expect(overview.funnel.created).toBeGreaterThanOrEqual(1);
            expect(overview.kpis?.worked.confirmed_assignments).toBeGreaterThanOrEqual(0);
            expect(Number(overview.kpis?.worked.worked_hours ?? 0)).toBeGreaterThanOrEqual(0);

            const pending = await dashboardApi.getPending(period, login.token);
            expect(Array.isArray(pending.results)).toBe(true);
        });

        test('[DSB-DEMO-011] Verifies Озерний торг is_demo flag, 6 stores (hr_moderation split), and 0 billing snapshots', async () => {
            const stats = await collectOfficialDemoStructureHelper(getDsbBaseUrl());
            expect(!stats.ran || stats.isDemo, 'is_demo must be true').toBe(true);
            expect(!stats.ran || stats.totalStores === 6, 'must have 6 stores').toBe(true);
            expect(!stats.ran || stats.nyvaCount === 3, 'Липова нива must have 3 stores').toBe(true);
            expect(!stats.ran || stats.sadCount === 3, 'Сад і комора must have 3 stores').toBe(true);
            expect(!stats.ran || stats.nyvaAllModerated, 'Липова нива hr_moderation=true').toBe(true);
            expect(!stats.ran || stats.sadAllNotModerated, 'Сад і комора hr_moderation=false').toBe(true);
            expect(!stats.ran || stats.billingCount === 0, 'billing snapshots must be 0').toBe(true);
        });

        test('[DSB-DEMO-012] Verifies Chain 1 (Липова нива HR/Supervisor) vs Chain 2 (Сад і комора HR moderation) order workflows', async () => {
            const demoCfg = resolveDemoActorConfig();
            const baseUrl = getDsbBaseUrl();
            const cleanup = new CleanupRegistry();
            const ordersApi = new OrdersApi(baseUrl, undefined, {
                agent: { email: demoCfg.adminEmail, password: demoCfg.adminPassword },
            });

            try {
                const checks = await runOfficialDemoChainWorkflowsHelper(
                    baseUrl,
                    (label, fn) => cleanup.register(label, fn),
                    (orderId) => ordersApi.cleanupOrderAsCrm(orderId)
                );
                for (const c of checks) {
                    expect(c.actual, c.label).toBe(c.expected);
                }
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
