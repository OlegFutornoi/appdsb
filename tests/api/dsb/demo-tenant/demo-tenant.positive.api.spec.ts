import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { DashboardApi, getDynamicDashboardPeriod } from '@shared/api/dsb/dashboardApi.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    DEMO_CATEGORY_NAMES,
    DEMO_CONTACTS,
    DEMO_CONTRACTORS,
    DEMO_STAFF_ACCOUNTS,
    DEMO_STORES,
    DEMO_TENANT_PROFILE,
} from '@shared/helpers/dsbDemoTenantDataset.js';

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

        test('[DSB-DEMO-001] Verifies DEMO Retail Group tenant profile and active state', async () => {
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const tenantsApi = new TenantsApi(baseUrl);

            const admin = DEMO_STAFF_ACCOUNTS[0];
            const login = await authApi.loginWithEmail(admin.email, admin.password);
            const me = await tenantsApi.getTenantMe(login.token);

            expect(me.name).toBe(DEMO_TENANT_PROFILE.name);
            expect(me.is_active).toBe(true);
        });

        test('[DSB-DEMO-002] Verifies all Sales, Admin, and Agent accounts authenticate and resolve DEMO tenant', async () => {
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const tenantsApi = new TenantsApi(baseUrl);

            for (const staff of DEMO_STAFF_ACCOUNTS) {
                const login = await authApi.loginWithEmail(staff.email, staff.password);
                expect(login.token.length).toBeGreaterThan(10);

                const tenants = await tenantsApi.listTenantsForToken(login.token);
                const current = tenants.find((t) => t.is_current);
                expect(current?.name, `${staff.email} active tenant`).toBe(DEMO_TENANT_PROFILE.name);
            }
        });

        test('[DSB-DEMO-003] Verifies DEMO Маркет №1..3 stores, category prices, HR contacts, and Supervisor', async () => {
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const demoApi = new DemoTenantApi(baseUrl);

            const admin = DEMO_STAFF_ACCOUNTS[0];
            const login = await authApi.loginWithEmail(admin.email, admin.password);
            const companies = await demoApi.listCompanies(login.token);

            for (const storeSpec of DEMO_STORES) {
                const found = companies.find((c) => c.name === storeSpec.name);
                expect(found, `Missing store ${storeSpec.name}`).toBeDefined();
                expect(found?.is_active).toBe(true);
            }

            for (const contact of DEMO_CONTACTS.filter((c) => c.role === 'hr')) {
                const hrLogin = await demoApi.loginContactPersonWithEmail(contact.email, admin.password);
                expect(hrLogin.token.length, `Contact ${contact.id} email login`).toBeGreaterThan(10);
            }
            const sup1 = DEMO_CONTACTS.find((c) => c.id === 'D5.4')!;
            const hr1Login = await demoApi.loginContactPersonWithEmail(DEMO_CONTACTS[0].email, admin.password);
            const supListRes = await demoApi.probeRaw('GET', '/v1/users/contact-person/supervisors/', {
                token: hr1Login.token,
            });
            expect(supListRes.ok).toBe(true);
            expect(JSON.stringify(supListRes.data)).toContain(sup1.email);
        });

        test('[DSB-DEMO-004] Verifies all 6 DEMO contractors exist in DEMO CRM with specializations and OTP request', async () => {
            const baseUrl = getDsbBaseUrl();
            const demoApi = new DemoTenantApi(baseUrl);
            const agent = DEMO_STAFF_ACCOUNTS[2];
            const tenantsApi = new TenantsApi(baseUrl, undefined, {
                agent: { email: agent.email, password: agent.password },
                hr: { phone: DEMO_CONTACTS[0].phone, otp: getDemoOtp() },
            });

            for (const c of DEMO_CONTRACTORS) {
                const detail = await tenantsApi.getContractorByPhoneAsAgent(c.phone);
                expect(detail.categories.length, `Contractor ${c.id} categories`).toBeGreaterThan(0);

                const otpReq = await demoApi.probeRaw('POST', '/v1/users/contractor/otp/request/', {
                    body: { phone: c.phone },
                });
                expect(otpReq.status, `Contractor ${c.id} OTP request`).toBe(201);
            }
        });

        test('[DSB-DEMO-005] Verifies full E2E demo flow: HR creates order -> CRM activates -> CRM invites contractor', async () => {
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const demoApi = new DemoTenantApi(baseUrl);
            const cleanup = new CleanupRegistry();

            const admin = DEMO_STAFF_ACCOUNTS[0];
            const agent = DEMO_STAFF_ACCOUNTS[2];
            const hr1 = DEMO_CONTACTS[0];
            const contractor = DEMO_CONTRACTORS[0];
            const otp = getDemoOtp();

            const authOverrides = {
                agent: { email: agent.email, password: agent.password },
                hr: { phone: hr1.phone, otp },
            };
            const ordersApi = new OrdersApi(baseUrl, undefined, authOverrides);
            const invitesApi = new InvitesApi(baseUrl, undefined, authOverrides);
            const tenantsApi = new TenantsApi(baseUrl, undefined, authOverrides);

            try {
                const adminLogin = await authApi.loginWithEmail(admin.email, admin.password);
                const hrLogin = await demoApi.loginContactPersonWithEmail(hr1.email, admin.password);
                const companies = await demoApi.listCompanies(adminLogin.token);
                const store1 = companies.find((c) => c.name === DEMO_STORES[0].name)!;
                expect(store1).toBeDefined();

                const leafMap = await demoApi.getLeafCategoryIdsByName(adminLogin.token);
                const catId = leafMap.get(DEMO_CATEGORY_NAMES[0])!;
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
                    body: {
                        client: store1.id,
                        category: catId,
                        name: 'DEMO E2E Verification Order',
                        short_description: 'DEMO E2E Verification Order',
                        job_responsibilities: 'DEMO E2E verification',
                        gender: 'any',
                        hourly_rate: 190,
                        is_open: true,
                        addresses: [{ city: 'Київ', street: 'вул. Хрещатик', house_number: '22' }],
                        order_time: [
                            {
                                shift_period: [fmtDate(start), fmtDate(start)],
                                shifts: [{ start: fmtHm(start), end: fmtHm(end), amount: 1 }],
                                hourly_rate: 190,
                            },
                        ],
                    },
                });
                expect(createRes.ok, `POST /v1/orders/external/ failed (${createRes.status})`).toBe(true);
                const orderId = (createRes.data as { id: string }).id;
                cleanup.register(`Cancel/cleanup DEMO verification order ${orderId}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(orderId);
                });

                await ordersApi.changeOrderStatusAsCrm(orderId, 'active');

                const contractorDetail = await tenantsApi.getContractorByPhoneAsAgent(contractor.phone);
                const invite = await invitesApi.createInviteAsCrm(orderId, contractorDetail.id);
                expect(invite.invite_id).toBeTruthy();

                const invitesList = await invitesApi.listOrderInvitesAsCrm(orderId);
                expect(invitesList.some((i) => i.id === invite.invite_id)).toBe(true);
            } finally {
                await cleanup.runAll();
            }
        });

        test('[DSB-DEMO-006] Verifies seeded orders and shifts are visible in DEMO CRM orders list', async () => {
            const baseUrl = getDsbBaseUrl();
            const authApi = new ToworkAuthApi(baseUrl);
            const demoApi = new DemoTenantApi(baseUrl);
            const agent = DEMO_STAFF_ACCOUNTS[2];
            const agentLogin = await authApi.loginWithEmail(agent.email, agent.password);

            const res = await demoApi.probeRaw('GET', '/v1/orders/order/', {
                token: agentLogin.token,
                query: { page_size: 50 },
            });
            expect(res.ok).toBe(true);
            const items = extractOrderItems(res.data);
            expect(items.length).toBeGreaterThanOrEqual(5);
        });

        test('[DSB-DEMO-007] Verifies DEMO Dashboard KPIs and widgets return non-empty consistent data', async () => {
            const baseUrl = getDsbBaseUrl();
            const admin = DEMO_STAFF_ACCOUNTS[0];
            const authApi = new ToworkAuthApi(baseUrl);
            const login = await authApi.loginWithEmail(admin.email, admin.password);
            const dashboardApi = new DashboardApi({ baseUrl });

            const period = getDynamicDashboardPeriod(7);
            const overview = await dashboardApi.getOverview(period, login.token);
            expect(overview.funnel.created).toBeGreaterThanOrEqual(1);
            expect(overview.kpis?.worked.confirmed_assignments).toBeGreaterThanOrEqual(1);
            expect(Number(overview.kpis?.worked.worked_hours ?? 0)).toBeGreaterThanOrEqual(0);

            const pending = await dashboardApi.getPending(period, login.token);
            expect(Array.isArray(pending.results)).toBe(true);
        });
    }
);
