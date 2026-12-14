import fs from 'node:fs';
import path from 'node:path';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import {
    DEMO_CATEGORY_NAMES,
    DEMO_CONTACTS,
    DEMO_CONTRACTORS,
    DEMO_STAFF_ACCOUNTS,
    DEMO_STORES,
    DEMO_TENANT_PROFILE,
} from '@shared/helpers/dsbDemoTenantDataset.js';

function parseCliArgs(): { env: string; confirmProd: boolean } {
    const args = process.argv.slice(2);
    let env = process.env.TEST_ENV || 'dev';
    let confirmProd = false;
    for (const arg of args) {
        if (arg.startsWith('--env=')) {
            env = arg.slice('--env='.length).trim().toLowerCase();
        } else if (arg === '--confirm-prod') {
            confirmProd = true;
        }
    }
    return { env, confirmProd };
}

function formatKyivDate(offsetDays: number): string {
    const d = new Date(Date.now() + offsetDays * 86_400_000);
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(d);
}

class DjangoSeedHelper {
    private readonly adminBase: string;
    private readonly adminPrefix: string;
    private readonly cookies = new Map<string, string>();
    private loggedIn = false;

    constructor(
        rawUrl: string,
        private readonly username: string,
        private readonly password: string
    ) {
        this.adminBase = rawUrl.replace(/\/login\/?$/i, '').replace(/\/+$/, '');
        this.adminPrefix = new URL(this.adminBase).pathname;
    }

    private absorb(res: Response): void {
        for (const c of res.headers.getSetCookie?.() ?? []) {
            const [pair] = c.split(';');
            const idx = pair.indexOf('=');
            if (idx > 0) this.cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
        }
    }

    private hdr(): Record<string, string> {
        return { Cookie: [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ') };
    }

    private fetchWithTimeout(url: string, init: RequestInit = {}): Promise<Response> {
        return fetch(url, {
            ...init,
            signal: AbortSignal.timeout(30_000),
        });
    }

    async login(): Promise<void> {
        if (this.loggedIn) return;
        const r1 = await this.fetchWithTimeout(`${this.adminBase}/login/`, { redirect: 'manual' });
        this.absorb(r1);
        const html1 = await r1.text();
        const csrf =
            html1.match(/name="csrfmiddlewaretoken"\s+value="([^"]+)"/)?.[1] || this.cookies.get('csrftoken') || '';
        const r2 = await this.fetchWithTimeout(`${this.adminBase}/login/`, {
            method: 'POST',
            headers: {
                ...this.hdr(),
                'Content-Type': 'application/x-www-form-urlencoded',
                Referer: `${this.adminBase}/login/`,
            },
            body: new URLSearchParams({
                csrfmiddlewaretoken: csrf,
                username: this.username,
                password: this.password,
                next: `${this.adminPrefix}/`,
            }).toString(),
            redirect: 'manual',
        });
        this.absorb(r2);
        this.loggedIn = true;
    }

    async setUserPasswordByQuery(query: string, password: string): Promise<boolean> {
        await this.login();
        const uSearch = await this.fetchWithTimeout(`${this.adminBase}/user/user/?q=${encodeURIComponent(query)}`, {
            headers: this.hdr(),
        });
        const uId = (await uSearch.text()).match(/\/user\/user\/([0-9a-f-]+)\/change\//i)?.[1];
        if (!uId) return false;
        const pwPage = await this.fetchWithTimeout(`${this.adminBase}/user/user/${uId}/password/`, {
            headers: this.hdr(),
        });
        if (!pwPage.ok) return false;
        const pwHtml = await pwPage.text();
        const pwCsrf =
            pwHtml.match(/name="csrfmiddlewaretoken"\s+value="([^"]+)"/)?.[1] || this.cookies.get('csrftoken') || '';
        const pwRes = await this.fetchWithTimeout(`${this.adminBase}/user/user/${uId}/password/`, {
            method: 'POST',
            headers: {
                ...this.hdr(),
                'Content-Type': 'application/x-www-form-urlencoded',
                Referer: `${this.adminBase}/user/user/${uId}/password/`,
            },
            body: new URLSearchParams({
                csrfmiddlewaretoken: pwCsrf,
                password1: password,
                password2: password,
            }).toString(),
            redirect: 'manual',
        });
        return pwRes.status === 302;
    }

    async createContractorShift(params: {
        contractorId: string;
        orderShiftId: string;
        status: string;
        dateStr: string;
        startTime: string;
        endTime: string;
    }): Promise<string | null> {
        await this.login();
        const addUrl = `${this.adminBase}/contractor/contractorshift/add/`;
        const getRes = await this.fetchWithTimeout(addUrl, { headers: this.hdr() });
        const html = await getRes.text();
        const csrf =
            html.match(/name="csrfmiddlewaretoken"\s+value="([^"]+)"/)?.[1] || this.cookies.get('csrftoken') || '';
        const form = new URLSearchParams({
            csrfmiddlewaretoken: csrf,
            contractor: params.contractorId,
            shift: params.orderShiftId,
            status: params.status,
            date_start_0: params.dateStr,
            date_start_1: params.startTime,
            date_end_0: params.dateStr,
            date_end_1: params.endTime,
            'timelogs-TOTAL_FORMS': '0',
            'timelogs-INITIAL_FORMS': '0',
            'timelogs-MIN_NUM_FORMS': '0',
            'timelogs-MAX_NUM_FORMS': '1000',
        });
        const postRes = await this.fetchWithTimeout(addUrl, {
            method: 'POST',
            headers: {
                ...this.hdr(),
                'Content-Type': 'application/x-www-form-urlencoded',
                Referer: addUrl,
            },
            body: form.toString(),
            redirect: 'manual',
        });
        if (postRes.status !== 302) {
            return null;
        }
        const listRes = await this.fetchWithTimeout(
            `${this.adminBase}/contractor/contractorshift/?q=${encodeURIComponent(params.contractorId)}`,
            { headers: this.hdr() }
        );
        const listHtml = await listRes.text();
        return listHtml.match(/\/contractor\/contractorshift\/([0-9a-f-]+)\/change\//i)?.[1] ?? null;
    }
}

async function main(): Promise<void> {
    const { env: targetEnv, confirmProd } = parseCliArgs();
    process.env.TEST_ENV = targetEnv;

    if (targetEnv === 'prod' && !confirmProd) {
        throw new Error('Blocked: seeding on TEST_ENV=prod requires explicit --confirm-prod flag.');
    }

    const env = getEnv();
    const baseUrl = (env.DSB_ADMIN_API_URL || env.ADMIN_API_URL || '').replace(/\/+$/, '');
    if (!baseUrl) {
        throw new Error(`Missing DSB_ADMIN_API_URL for TEST_ENV=${targetEnv}`);
    }
    const defaultOtp = env.DSB_FORA_HR_OTP || env.HR_OTP || '1111';

    const authApi = new ToworkAuthApi(baseUrl);
    const demoApi = new DemoTenantApi(baseUrl);
    const djangoHelper =
        env.DSB_DJANGO_ADMIN_URL && env.DSB_DJANGO_ADMIN_USER && env.DSB_DJANGO_ADMIN_PASSWORD
            ? new DjangoSeedHelper(env.DSB_DJANGO_ADMIN_URL, env.DSB_DJANGO_ADMIN_USER, env.DSB_DJANGO_ADMIN_PASSWORD)
            : null;

    console.log(`[seed-demo-tenant] Target environment: ${targetEnv} (${baseUrl})`);

    // 1. Tenant + Primary Tenant Admin (D1 + D2.1)
    const primaryAdmin = DEMO_STAFF_ACCOUNTS[0];
    let adminToken: string;
    try {
        const login = await authApi.loginWithEmail(primaryAdmin.email, primaryAdmin.password);
        adminToken = login.token;
        console.log(`[D1/D2.1] Tenant & primary admin authenticated (${primaryAdmin.email})`);
    } catch {
        console.log(
            `[D1/D2.1] Requesting OTP for ${primaryAdmin.phone} and registering "${DEMO_TENANT_PROFILE.name}"...`
        );
        await demoApi.requestTenantAdminOtp(primaryAdmin.phone);
        await demoApi.registerTenant({
            name: DEMO_TENANT_PROFILE.name,
            description: DEMO_TENANT_PROFILE.description,
            prefix_order_names: true,
            phone: primaryAdmin.phone,
            admin_name: primaryAdmin.name,
            email: primaryAdmin.email,
            password: primaryAdmin.password,
            otp: defaultOtp,
        });
        const login = await authApi.loginWithEmail(primaryAdmin.email, primaryAdmin.password);
        adminToken = login.token;
    }

    const tenantsApi = new TenantsApi(baseUrl);
    const tenantMe = await tenantsApi.getTenantMe(adminToken);
    console.log(`[D1] Active tenant: ${tenantMe.name} (${tenantMe.id})`);

    // 2. Additional Staff Accounts (D2.2, D2.3)
    for (const staff of DEMO_STAFF_ACCOUNTS.slice(1)) {
        try {
            await authApi.loginWithEmail(staff.email, staff.password);
            console.log(`[${staff.id}] Staff already exists (${staff.email})`);
        } catch {
            await demoApi.createTenantStaff(adminToken, {
                role: staff.role,
                name: staff.name,
                phone: staff.phone,
                email: staff.email,
                password: staff.password,
            });
            console.log(`[${staff.id}] Created staff ${staff.role}: ${staff.email}`);
        }
    }
    const agentLogin = await authApi.loginWithEmail(DEMO_STAFF_ACCOUNTS[2].email, DEMO_STAFF_ACCOUNTS[2].password);
    const agentToken = agentLogin.token;

    // 3. Categories & Allowlist (D4)
    const leafByName = await demoApi.getLeafCategoryIdsByName(adminToken);
    const categoryIds: string[] = [];
    for (const catName of DEMO_CATEGORY_NAMES) {
        const id = leafByName.get(catName);
        if (!id) throw new Error(`Global category "${catName}" not found on ${targetEnv}`);
        categoryIds.push(id);
    }
    await demoApi.setAllowlistCategories(adminToken, categoryIds);
    console.log(`[D4] Configured tenant allowlist (${categoryIds.length} categories)`);

    // Resolve client_type ID ("магазин")
    let clientTypeId = 'ba1860cf-3c5c-4324-8320-834a8ecb7cfd';
    if (env.DSB_FORA_ADMIN_EMAIL && env.DSB_FORA_ADMIN_PASSWORD) {
        try {
            const foraLogin = await authApi.loginWithEmail(env.DSB_FORA_ADMIN_EMAIL, env.DSB_FORA_ADMIN_PASSWORD);
            const foraCompanies = await demoApi.probeRaw('GET', '/v1/companies/company/', {
                token: foraLogin.token,
                query: { page_size: 1 },
            });
            const first = (foraCompanies.data as { results?: Array<{ client_type?: { id?: string } }> })?.results?.[0];
            if (first?.client_type?.id) clientTypeId = first.client_type.id;
        } catch (err) {
            console.warn(
                '[seed-demo-tenant] Could not resolve client_type from Fora, using default:',
                err instanceof Error ? err.message : String(err)
            );
        }
    }

    // 4. Stores + Primary HR Contacts + Category Prices (D3 + D4 + D5.1-D5.3)
    const existingCompanies = await demoApi.listCompanies(adminToken);
    const storeIdMap = new Map<string, string>();
    for (const store of DEMO_STORES) {
        const primaryHr = DEMO_CONTACTS.find((c) => c.storeId === store.id && c.role === 'hr')!;
        const existing = existingCompanies.find((c) => c.name === store.name || c.shop_number === store.shopNumber);
        let companyId: string;
        if (existing) {
            companyId = existing.id;
            console.log(`[${store.id}] Store already exists: ${store.name} (${companyId})`);
        } else {
            const created = await demoApi.createCompanyMultipart(adminToken, store, clientTypeId, {
                name: primaryHr.name,
                email: primaryHr.email,
                phone: primaryHr.phone,
            });
            companyId = created.id;
            console.log(`[${store.id}] Created store: ${store.name} (${companyId})`);
        }
        storeIdMap.set(store.id, companyId);

        const priceItems = Object.entries(store.hourlyRatesByCategoryName).map(([catName, rate]) => ({
            category: leafByName.get(catName)!,
            hourly_rate: rate,
            is_active: true,
        }));
        await demoApi.setCompanyCategoryPrices(adminToken, companyId, priceItems);
    }

    // 5. Ensure HR passwords & Supervisor (D5.1-D5.4)
    const hrTokens = new Map<string, string>();
    for (const hr of DEMO_CONTACTS.filter((c) => c.role === 'hr')) {
        try {
            const res = await demoApi.loginContactPersonWithEmail(hr.email, primaryAdmin.password);
            hrTokens.set(hr.id, res.token);
            console.log(`[${hr.id}] HR logged in via email (${hr.email})`);
        } catch {
            await demoApi.probeRaw('POST', '/v1/users/contact-person/otp/request/', { body: { phone: hr.phone } });
            if (djangoHelper) {
                const ok =
                    (await djangoHelper.setUserPasswordByQuery(hr.email, primaryAdmin.password)) ||
                    (await djangoHelper.setUserPasswordByQuery(hr.phone, primaryAdmin.password));
                if (ok) {
                    const res = await demoApi.loginContactPersonWithEmail(hr.email, primaryAdmin.password);
                    hrTokens.set(hr.id, res.token);
                    console.log(`[${hr.id}] Set HR password & logged in (${hr.email})`);
                }
            }
        }
    }

    const hr1Token = hrTokens.get('D5.1');
    const sup1 = DEMO_CONTACTS.find((c) => c.id === 'D5.4')!;
    if (hr1Token) {
        const supList = await demoApi.probeRaw('GET', '/v1/users/contact-person/supervisors/', { token: hr1Token });
        const supExists = JSON.stringify(supList.data).includes(sup1.email);
        if (supExists) {
            console.log(`[${sup1.id}] Supervisor already exists (${sup1.email})`);
        } else {
            await demoApi.createSupervisor(hr1Token, {
                name: sup1.name,
                email: sup1.email,
                phone: sup1.phone,
            });
            console.log(`[${sup1.id}] Created supervisor: ${sup1.name} (${sup1.phone})`);
        }
    }

    // 6. Contractors (D6.1 - D6.6)
    const contractorIdMap = new Map<string, string>();
    for (const c of DEMO_CONTRACTORS) {
        const check = await demoApi.probeRaw('GET', '/v1/users/crm/contractors/check-phone/', {
            token: agentToken,
            query: { phone: c.phone },
        });
        const checkData = check.data as { exists?: boolean; contractor_id?: string | null };
        if (check.ok && checkData.exists && checkData.contractor_id) {
            contractorIdMap.set(c.id, checkData.contractor_id);
            console.log(
                `[${c.id}] Contractor already exists: ${c.firstName} ${c.lastName} (${checkData.contractor_id})`
            );
            continue;
        }
        const catIds = c.categoryNames.map((name) => leafByName.get(name)!);
        const storeCity = DEMO_STORES.find((s) => s.id === c.primaryStoreId)?.city ?? 'Київ';
        const created = await demoApi.createContractorAsCrm(agentToken, {
            phone: c.phone,
            first_name: c.firstName,
            last_name: c.lastName,
            city_desired: storeCity,
            categories: catIds,
            initial_note: c.demoNote,
        });
        contractorIdMap.set(c.id, created.id);
        console.log(`[${c.id}] Created contractor: ${c.firstName} ${c.lastName} (${created.id})`);
    }

    // 7. Seed Orders, Invites & Shifts (D7.1 - D7.5)
    const ordersApi = new OrdersApi(baseUrl, undefined, {
        agent: { email: DEMO_STAFF_ACCOUNTS[2].email, password: DEMO_STAFF_ACCOUNTS[2].password },
        hr: { phone: DEMO_CONTACTS[0].phone, otp: defaultOtp },
    });
    const invitesApi = new InvitesApi(baseUrl, undefined, {
        agent: { email: DEMO_STAFF_ACCOUNTS[2].email, password: DEMO_STAFF_ACCOUNTS[2].password },
        hr: { phone: DEMO_CONTACTS[0].phone, otp: defaultOtp },
    });

    const existingOrdersRes = await demoApi.probeRaw('GET', '/v1/orders/order/', {
        token: agentToken,
        query: { page_size: 50 },
    });
    const existingOrdersList = Array.isArray(existingOrdersRes.data)
        ? existingOrdersRes.data
        : ((existingOrdersRes.data as { results?: Array<{ id: string }> })?.results ?? []);
    const seededOrders: Array<{ id: string; marker: string; state: string }> = [];

    if (existingOrdersList.length >= 5) {
        console.log(`[D7] DEMO tenant already has ${existingOrdersList.length} orders — skipping order seeding.`);
    } else {
        const todayStr = formatKyivDate(0);
        const tomorrowStr = formatKyivDate(1);

        const seedOrderAndShift = async (params: {
            marker: string;
            hrToken: string;
            storeUuid: string;
            categoryName: string;
            hourlyRate: number;
            contractorSpecId: string;
            targetStatus: 'confirmed_rate5' | 'confirmed_rate4' | 'completed' | 'refused' | 'invite_only' | 'assigned';
            dateStr: string;
            startTime: string;
            endTime: string;
        }): Promise<void> => {
            const catId = leafByName.get(params.categoryName)!;
            const createRes = await demoApi.probeRaw('POST', '/v1/orders/external/', {
                token: params.hrToken,
                body: {
                    client: params.storeUuid,
                    category: catId,
                    name: `DEMO ${params.marker}: ${params.categoryName}`,
                    short_description: `DEMO ${params.marker}: ${params.categoryName} (${params.targetStatus})`,
                    job_responsibilities: 'Демонстраційна зміна для презентації сейлзам',
                    gender: 'any',
                    hourly_rate: params.hourlyRate,
                    is_open: true,
                    addresses: [{ city: 'Київ', street: 'вул. Хрещатик', house_number: '22' }],
                    order_time: [
                        {
                            shift_period: [params.dateStr, params.dateStr],
                            shifts: [
                                {
                                    start: params.startTime.slice(0, 5),
                                    end: params.endTime.slice(0, 5),
                                    amount: 1,
                                },
                            ],
                            hourly_rate: params.hourlyRate,
                        },
                    ],
                },
            });
            if (!createRes.ok) {
                throw new Error(
                    `Create order ${params.marker} failed (${createRes.status}): ${JSON.stringify(createRes.data)}`
                );
            }
            const orderId = (createRes.data as { id: string }).id;
            await ordersApi.changeOrderStatusAsCrm(orderId, 'active');

            const cUuid = contractorIdMap.get(params.contractorSpecId)!;
            if (params.targetStatus === 'invite_only') {
                await invitesApi.createInviteAsCrm(orderId, cUuid);
                seededOrders.push({ id: orderId, marker: params.marker, state: params.targetStatus });
                console.log(`[${params.marker}] Seeded order ${orderId} (invite_only)`);
                return;
            }

            const detailRes = await demoApi.probeRaw('GET', `/v1/orders/order/${orderId}/`, { token: agentToken });
            const detailData = detailRes.data as {
                shifts?: Array<{ id: string }>;
                order_time?: Array<{ shifts?: Array<{ id: string }> }>;
            };
            const orderShiftId = detailData.shifts?.[0]?.id ?? detailData.order_time?.[0]?.shifts?.[0]?.id;
            if (orderShiftId && djangoHelper) {
                const shiftStatus =
                    params.targetStatus === 'confirmed_rate5' || params.targetStatus === 'confirmed_rate4'
                        ? 'confirmed'
                        : params.targetStatus === 'completed'
                          ? 'completed'
                          : params.targetStatus === 'refused'
                            ? 'refused'
                            : 'assigned';
                const csId = await djangoHelper.createContractorShift({
                    contractorId: cUuid,
                    orderShiftId,
                    status: shiftStatus,
                    dateStr: params.dateStr,
                    startTime: params.startTime,
                    endTime: params.endTime,
                });
                if (csId && (params.targetStatus === 'confirmed_rate5' || params.targetStatus === 'confirmed_rate4')) {
                    const rating = params.targetStatus === 'confirmed_rate5' ? 5 : 4;
                    await demoApi.probeRaw(
                        'POST',
                        `/v1/users/contact-person/shift-rating/contractor-shift/${csId}/rate/`,
                        {
                            token: params.hrToken,
                            body: { control_rating: rating, control_comment: 'Чудова робота (DEMO)' },
                        }
                    );
                }
            }
            seededOrders.push({ id: orderId, marker: params.marker, state: params.targetStatus });
            console.log(`[${params.marker}] Seeded order ${orderId} (${params.targetStatus})`);
        };

        const t1 = hrTokens.get('D5.1')!;
        const t2 = hrTokens.get('D5.2') ?? t1;
        const t3 = hrTokens.get('D5.3') ?? t1;

        await seedOrderAndShift({
            marker: 'D7.1',
            hrToken: t1,
            storeUuid: storeIdMap.get('D3.1')!,
            categoryName: 'Касир торговельного залу',
            hourlyRate: 190,
            contractorSpecId: 'D6.1',
            targetStatus: 'confirmed_rate5',
            dateStr: todayStr,
            startTime: '09:00:00',
            endTime: '13:00:00',
        });
        await seedOrderAndShift({
            marker: 'D7.1b',
            hrToken: t1,
            storeUuid: storeIdMap.get('D3.1')!,
            categoryName: 'Касир торговельного залу',
            hourlyRate: 190,
            contractorSpecId: 'D6.2',
            targetStatus: 'confirmed_rate4',
            dateStr: todayStr,
            startTime: '10:00:00',
            endTime: '14:00:00',
        });
        await seedOrderAndShift({
            marker: 'D7.2',
            hrToken: t2,
            storeUuid: storeIdMap.get('D3.2')!,
            categoryName: 'Вантажник',
            hourlyRate: 200,
            contractorSpecId: 'D6.3',
            targetStatus: 'completed',
            dateStr: todayStr,
            startTime: '09:00:00',
            endTime: '13:00:00',
        });
        await seedOrderAndShift({
            marker: 'D7.3a',
            hrToken: t3,
            storeUuid: storeIdMap.get('D3.3')!,
            categoryName: 'Комплектувальник товарів інтернет-замовлень',
            hourlyRate: 185,
            contractorSpecId: 'D6.5',
            targetStatus: 'confirmed_rate5',
            dateStr: todayStr,
            startTime: '09:00:00',
            endTime: '13:00:00',
        });
        await seedOrderAndShift({
            marker: 'D7.3b',
            hrToken: t3,
            storeUuid: storeIdMap.get('D3.3')!,
            categoryName: 'Касир торговельного залу',
            hourlyRate: 175,
            contractorSpecId: 'D6.6',
            targetStatus: 'refused',
            dateStr: tomorrowStr,
            startTime: '10:00:00',
            endTime: '18:00:00',
        });
        await seedOrderAndShift({
            marker: 'D7.4',
            hrToken: t1,
            storeUuid: storeIdMap.get('D3.1')!,
            categoryName: 'Продавець продовольчих товарів',
            hourlyRate: 180,
            contractorSpecId: 'D6.1',
            targetStatus: 'invite_only',
            dateStr: tomorrowStr,
            startTime: '09:00:00',
            endTime: '17:00:00',
        });
        await seedOrderAndShift({
            marker: 'D7.5',
            hrToken: t2,
            storeUuid: storeIdMap.get('D3.2')!,
            categoryName: 'Касир торговельного залу',
            hourlyRate: 190,
            contractorSpecId: 'D6.4',
            targetStatus: 'assigned',
            dateStr: tomorrowStr,
            startTime: '10:00:00',
            endTime: '18:00:00',
        });
    }

    const summary = {
        env: targetEnv,
        crmUrl: env.DSB_CRM_WEB_URL,
        businessUrl: env.DSB_BUSINESS_WEB_URL,
        tenant: { id: tenantMe.id, name: tenantMe.name },
        stores: Object.fromEntries(storeIdMap.entries()),
        contractors: Object.fromEntries(contractorIdMap.entries()),
        seededOrders,
        createdAt: new Date().toISOString(),
    };

    const outPath = path.resolve(process.cwd(), 'logs', `demo-tenant-${targetEnv}-summary.json`);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), 'utf8');
    console.log(`[seed-demo-tenant] DONE. Summary saved to ${outPath}`);
}

main().catch((err) => {
    console.error('[seed-demo-tenant] FAILED:', err);
    process.exit(1);
});
