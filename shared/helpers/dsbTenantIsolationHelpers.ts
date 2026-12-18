import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { DEMO_CONTACTS, DEMO_CONTRACTORS, DEMO_STAFF_ACCOUNTS } from '@shared/helpers/dsbDemoTenantDataset.js';

export interface DemoActorConfig {
    isOfficialDemo: boolean;
    expectedTenantName: string;
    adminEmail: string;
    adminPassword: string;
    agentEmail: string;
    agentPassword: string;
    hrEmail: string;
    hrPassword: string;
    hrNyvaEmail?: string;
    hrNyvaPassword?: string;
    supNyvaEmail?: string;
    supNyvaPassword?: string;
    hrSadEmail?: string;
    hrSadPassword?: string;
    contractorPhone: string;
    contractorOtp?: string;
    expectedStores: string[];
}

export function resolveDemoActorConfig(): DemoActorConfig {
    const env = getEnv();
    if (env.DSB_DEMO_ADMIN_EMAIL && env.DSB_DEMO_ADMIN_PASSWORD) {
        return {
            isOfficialDemo: true,
            expectedTenantName: 'Озерний торг',
            adminEmail: env.DSB_DEMO_ADMIN_EMAIL,
            adminPassword: env.DSB_DEMO_ADMIN_PASSWORD,
            agentEmail: env.DSB_DEMO_AGENT_EMAIL || env.DSB_DEMO_ADMIN_EMAIL,
            agentPassword: env.DSB_DEMO_AGENT_PASSWORD || env.DSB_DEMO_ADMIN_PASSWORD,
            hrEmail: env.DSB_DEMO_HR_NYVA_EMAIL || env.DSB_DEMO_ADMIN_EMAIL,
            hrPassword: env.DSB_DEMO_HR_NYVA_PASSWORD || env.DSB_DEMO_ADMIN_PASSWORD,
            hrNyvaEmail: env.DSB_DEMO_HR_NYVA_EMAIL,
            hrNyvaPassword: env.DSB_DEMO_HR_NYVA_PASSWORD,
            supNyvaEmail: env.DSB_DEMO_SUPERVISOR_NYVA_EMAIL,
            supNyvaPassword: env.DSB_DEMO_SUPERVISOR_NYVA_PASSWORD,
            hrSadEmail: env.DSB_DEMO_HR_SAD_EMAIL,
            hrSadPassword: env.DSB_DEMO_HR_SAD_PASSWORD,
            contractorPhone: env.DSB_DEMO_CONTRACTOR_PHONE || DEMO_CONTRACTORS[0].phone,
            contractorOtp: env.DSB_DEMO_CONTRACTOR_OTP,
            expectedStores: [
                'Липова нива, Хрещатик',
                'Липова нива, Поділ',
                'Липова нива, Оболонь',
                'Сад і комора, Либідська',
                'Сад і комора, Соломʼянка',
                'Сад і комора, Nowy Swiat',
            ],
        };
    }

    return {
        isOfficialDemo: false,
        expectedTenantName: 'DEMO Retail Group',
        adminEmail: DEMO_STAFF_ACCOUNTS[0].email,
        adminPassword: DEMO_STAFF_ACCOUNTS[0].password,
        agentEmail: DEMO_STAFF_ACCOUNTS[2].email,
        agentPassword: DEMO_STAFF_ACCOUNTS[2].password,
        hrEmail: DEMO_CONTACTS[0].email,
        hrPassword: DEMO_STAFF_ACCOUNTS[0].password,
        contractorPhone: DEMO_CONTRACTORS[0].phone,
        contractorOtp: env.DSB_FORA_HR_OTP || env.HR_OTP || '1111',
        expectedStores: [
            'DEMO Маркет №1 — Київ, вул. Хрещатик, 22',
            'DEMO Маркет №2 — Київ, просп. Григоренка, 18',
            'DEMO Маркет №3 — Львів, просп. Свободи, 15',
        ],
    };
}

export interface TwoTenantIsolationContext {
    baseUrl: string;
    demoApi: DemoTenantApi;
    isOfficialDemo: boolean;
    demo: {
        tenantId: string;
        tenantName: string;
        isDemo: boolean;
        adminToken: string;
        agentToken: string;
        hrToken: string;
        hrNyvaToken?: string;
        supNyvaToken?: string;
        hrSadToken?: string;
        contractorToken?: string;
        contractorPhone: string;
        storeId: string;
        storeName: string;
        nyvaStoreId?: string;
        sadStoreId?: string;
        orderId: string;
        contractorId: string;
    };
    fora: {
        tenantId: string;
        tenantName: string;
        tenantLogoUrl: string | null;
        adminEmail: string;
        adminToken: string;
        agentToken: string;
        contractorToken?: string;
        contractorPhone: string;
        contractorId: string;
        storeId: string;
        storeName: string;
        orderId: string | null;
        billingSnapshotId: string | null;
        memberId: string | null;
        refuseReasonId: string | null;
        ownedSpecialization: { id: string; name: string; parentId: string } | null;
    };
    shopClientTypeId: string;
}

function asArray(data: unknown): Array<Record<string, unknown>> {
    if (Array.isArray(data)) {
        return data as Array<Record<string, unknown>>;
    }
    const results = (data as { results?: unknown } | null)?.results;
    return Array.isArray(results) ? (results as Array<Record<string, unknown>>) : [];
}

export async function resolveShopClientTypeId(demoApi: DemoTenantApi, token: string): Promise<string> {
    const res = await demoApi.probeRaw('GET', '/v1/companies/client-types/', { token });
    const rows = asArray(res.data);
    const shop =
        rows.find((r) =>
            String(r.name ?? '')
                .toLowerCase()
                .includes('магазин')
        ) ?? rows[0];
    if (!shop?.id) {
        throw new Error(`Could not resolve shop client_type from GET /v1/companies/client-types/ (${res.status})`);
    }
    return String(shop.id);
}

export async function buildTwoTenantIsolationContext(options?: {
    includeAllChainContacts?: boolean;
}): Promise<TwoTenantIsolationContext> {
    const env = getEnv();
    const baseUrl = (env.DSB_ADMIN_API_URL || env.ADMIN_API_URL || '').replace(/\/+$/, '');
    if (!baseUrl) {
        throw new Error(`Missing DSB_ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    if (
        !env.DSB_FORA_ADMIN_EMAIL ||
        !env.DSB_FORA_ADMIN_PASSWORD ||
        !env.DSB_FORA_AGENT_EMAIL ||
        !env.DSB_FORA_AGENT_PASSWORD ||
        !env.DSB_CONTRACTOR_1_PHONE
    ) {
        throw new Error('Missing DSB_FORA_ADMIN_*, DSB_FORA_AGENT_*, or DSB_CONTRACTOR_1_PHONE in .env.<env>');
    }

    const authApi = new ToworkAuthApi(baseUrl);
    const demoApi = new DemoTenantApi(baseUrl);
    const tenantsApi = new TenantsApi(baseUrl);
    const demoCfg = resolveDemoActorConfig();

    const [demoAdmin, demoAgent, demoHr, foraAdmin, foraAgent] = await Promise.all([
        authApi.loginWithEmail(demoCfg.adminEmail, demoCfg.adminPassword),
        authApi.loginWithEmail(demoCfg.agentEmail, demoCfg.agentPassword),
        demoApi.loginContactPersonWithEmail(demoCfg.hrEmail, demoCfg.hrPassword),
        authApi.loginWithEmail(env.DSB_FORA_ADMIN_EMAIL, env.DSB_FORA_ADMIN_PASSWORD),
        authApi.loginWithEmail(env.DSB_FORA_AGENT_EMAIL, env.DSB_FORA_AGENT_PASSWORD),
    ]);

    const [hrNyvaLogin, supNyvaLogin, hrSadLogin, demoContractorLogin, foraContractorLogin] = await Promise.all([
        options?.includeAllChainContacts && demoCfg.hrNyvaEmail && demoCfg.hrNyvaPassword
            ? demoApi.loginContactPersonWithEmail(demoCfg.hrNyvaEmail, demoCfg.hrNyvaPassword)
            : Promise.resolve(null),
        demoCfg.supNyvaEmail && demoCfg.supNyvaPassword
            ? demoApi.loginContactPersonWithEmail(demoCfg.supNyvaEmail, demoCfg.supNyvaPassword)
            : Promise.resolve(null),
        options?.includeAllChainContacts && demoCfg.hrSadEmail && demoCfg.hrSadPassword
            ? demoApi.loginContactPersonWithEmail(demoCfg.hrSadEmail, demoCfg.hrSadPassword)
            : Promise.resolve(null),
        demoCfg.contractorOtp
            ? authApi.loginContractorWithOtp(demoCfg.contractorPhone, demoCfg.contractorOtp).catch(() => null)
            : Promise.resolve(null),
        env.DSB_CONTRACTOR_1_OTP
            ? authApi.loginContractorWithOtp(env.DSB_CONTRACTOR_1_PHONE, env.DSB_CONTRACTOR_1_OTP).catch(() => null)
            : Promise.resolve(null),
    ]);

    const [demoMeRes, foraMeRes, demoCompanies, foraCompanies, shopClientTypeId] = await Promise.all([
        tenantsApi.getTenantMe(demoAdmin.token),
        demoApi.probeRaw('GET', '/v1/tenants/me/', { token: foraAdmin.token }),
        demoApi.listCompanies(demoAdmin.token),
        demoApi.listCompanies(foraAdmin.token),
        resolveShopClientTypeId(demoApi, demoAdmin.token),
    ]);

    const foraMe = foraMeRes.data as { id: string; name: string; logo?: string | null };

    const [
        demoOrdersRes,
        foraOrdersRes,
        demoCheckRes,
        foraCheckRes,
        foraBillingRes,
        foraMembersRes,
        foraRefuseRes,
        foraSpecsRes,
    ] = await Promise.all([
        demoApi.probeRaw('GET', '/v1/orders/order/', { token: demoAgent.token, query: { page_size: 5 } }),
        demoApi.probeRaw('GET', '/v1/orders/order/', { token: foraAgent.token, query: { page_size: 5 } }),
        demoApi.probeRaw('GET', '/v1/users/crm/contractors/check-phone/', {
            token: demoAgent.token,
            query: { phone: demoCfg.contractorPhone },
        }),
        demoApi.probeRaw('GET', '/v1/users/crm/contractors/check-phone/', {
            token: foraAgent.token,
            query: { phone: env.DSB_CONTRACTOR_1_PHONE },
        }),
        demoApi.probeRaw('GET', '/v1/tenants/billing/snapshots/', { token: foraAdmin.token, query: { page_size: 5 } }),
        demoApi.probeRaw('GET', '/v1/tenants/members/', { token: foraAdmin.token, query: { page_size: 5 } }),
        demoApi.probeRaw('GET', '/v1/tenants/shift-refuse-reasons/', {
            token: foraAdmin.token,
            query: { page_size: 5 },
        }),
        demoApi.probeRaw('GET', '/v1/tenants/categories/specializations/', { token: foraAdmin.token }),
    ]);

    const demoOrders = asArray(demoOrdersRes.data);
    const foraOrders = asArray(foraOrdersRes.data);
    const foraSnapshots = asArray(foraBillingRes.data);
    const foraMembers = asArray(foraMembersRes.data);
    const foraReasons = asArray(foraRefuseRes.data);
    const foraSpecs = asArray(foraSpecsRes.data);
    const ownedSpecRow = foraSpecs.find(
        (s) => s.is_owned === true && typeof (s.parent as { id?: unknown } | null)?.id === 'string'
    );
    const nyvaStore = demoCompanies.find((c) => c.name.includes('Липова нива'));
    const sadStore = demoCompanies.find((c) => c.name.includes('Сад і комора'));

    return {
        baseUrl,
        demoApi,
        isOfficialDemo: demoCfg.isOfficialDemo,
        demo: {
            tenantId: demoMeRes.id,
            tenantName: demoMeRes.name,
            isDemo: Boolean((demoMeRes as { is_demo?: boolean }).is_demo),
            adminToken: demoAdmin.token,
            agentToken: demoAgent.token,
            hrToken: demoHr.token,
            hrNyvaToken: hrNyvaLogin?.token,
            supNyvaToken: supNyvaLogin?.token,
            hrSadToken: hrSadLogin?.token,
            contractorToken: demoContractorLogin?.token,
            contractorPhone: demoCfg.contractorPhone,
            storeId: demoCompanies[0].id,
            storeName: demoCompanies[0].name,
            nyvaStoreId: nyvaStore?.id,
            sadStoreId: sadStore?.id,
            orderId: String(demoOrders[0]?.id ?? ''),
            contractorId: String((demoCheckRes.data as { contractor_id?: string } | null)?.contractor_id ?? ''),
        },
        fora: {
            tenantId: foraMe.id,
            tenantName: foraMe.name,
            tenantLogoUrl: typeof foraMe.logo === 'string' && foraMe.logo.length > 0 ? foraMe.logo : null,
            adminEmail: env.DSB_FORA_ADMIN_EMAIL,
            adminToken: foraAdmin.token,
            agentToken: foraAgent.token,
            contractorToken: foraContractorLogin?.token,
            contractorPhone: env.DSB_CONTRACTOR_1_PHONE,
            contractorId: String((foraCheckRes.data as { contractor_id?: string } | null)?.contractor_id ?? ''),
            storeId: foraCompanies[0].id,
            storeName: foraCompanies[0].name,
            orderId: foraOrders[0]?.id ? String(foraOrders[0].id) : null,
            billingSnapshotId: foraSnapshots[0]?.id ? String(foraSnapshots[0].id) : null,
            memberId: foraMembers[0]?.id ? String(foraMembers[0].id) : null,
            refuseReasonId: foraReasons[0]?.id ? String(foraReasons[0].id) : null,
            ownedSpecialization: ownedSpecRow
                ? {
                      id: String(ownedSpecRow.id),
                      name: String(ownedSpecRow.name),
                      parentId: String((ownedSpecRow.parent as { id: string }).id),
                  }
                : null,
        },
        shopClientTypeId,
    };
}

export function findLeakedSentinels(payload: unknown, sentinels: string[]): string[] {
    const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload ?? '');
    const lower = serialized.toLowerCase();
    return sentinels.filter((s) => s.trim().length >= 4 && lower.includes(s.trim().toLowerCase()));
}

/**
 * Temporarily links a user (by phone) to a second tenant via Django Admin `UserTenant` on non-prod,
 * returning a guaranteed cleanup function that deletes that exact `UserTenant` row.
 */
export async function addTemporaryUserTenantLink(
    contractorId: string,
    tenantId: string,
    clientId?: string
): Promise<{ userTenantId: string; remove: () => Promise<void> }> {
    const env = getEnv();
    if (env.TEST_ENV === 'prod') {
        throw new Error('addTemporaryUserTenantLink is strictly forbidden on prod');
    }
    const rawUrl = env.DSB_DJANGO_ADMIN_URL || '';
    const username = env.DSB_DJANGO_ADMIN_USER || '';
    const password = env.DSB_DJANGO_ADMIN_PASSWORD || '';
    if (!rawUrl || !username || !password) {
        throw new Error('Missing DSB_DJANGO_ADMIN_URL/USER/PASSWORD for shared-contractor isolation test');
    }

    const adminBase = rawUrl.replace(/\/login\/?$/i, '').replace(/\/+$/, '');
    const adminPrefix = new URL(adminBase).pathname;
    const cookies = new Map<string, string>();

    const absorb = (res: Response): void => {
        for (const c of res.headers.getSetCookie?.() ?? []) {
            const [pair] = c.split(';');
            const idx = pair.indexOf('=');
            if (idx > 0) cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
        }
    };
    const hdr = (): Record<string, string> => ({
        Cookie: [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; '),
    });
    const fetchT = (url: string, init: RequestInit = {}): Promise<Response> =>
        fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });

    // Login
    const r1 = await fetchT(`${adminBase}/login/`, { redirect: 'manual' });
    absorb(r1);
    const csrf1 =
        (await r1.text()).match(/name="csrfmiddlewaretoken"\s+value="([^"]+)"/)?.[1] || cookies.get('csrftoken') || '';
    const r2 = await fetchT(`${adminBase}/login/`, {
        method: 'POST',
        headers: { ...hdr(), 'Content-Type': 'application/x-www-form-urlencoded', Referer: `${adminBase}/login/` },
        body: new URLSearchParams({
            csrfmiddlewaretoken: csrf1,
            username,
            password,
            next: `${adminPrefix}/`,
        }).toString(),
        redirect: 'manual',
    });
    absorb(r2);

    // Resolve underlying User UUID from Contractor's existing usertenant_set-0-user inline input
    const cPage = await fetchT(`${adminBase}/user/contractor/${contractorId}/change/`, { headers: hdr() });
    const cHtml = await cPage.text();
    const userId = cHtml.match(/name="usertenant_set-0-user"[^>]*value="([0-9a-f-]+)"/i)?.[1];
    if (!userId) {
        throw new Error(`Could not resolve usertenant_set-0-user UUID for contractor ${contractorId}`);
    }

    // Create UserTenant link with _continue so Django redirects directly to /tenant/usertenant/<id>/change/
    const addUrl = `${adminBase}/tenant/usertenant/add/`;
    const addGet = await fetchT(addUrl, { headers: hdr() });
    const addCsrf =
        (await addGet.text()).match(/name="csrfmiddlewaretoken"\s+value="([^"]+)"/)?.[1] ||
        cookies.get('csrftoken') ||
        '';
    const addPost = await fetchT(addUrl, {
        method: 'POST',
        headers: { ...hdr(), 'Content-Type': 'application/x-www-form-urlencoded', Referer: addUrl },
        body: new URLSearchParams({
            csrfmiddlewaretoken: addCsrf,
            user: userId,
            tenant: tenantId,
            is_active: 'on',
            _continue: 'Save and continue editing',
        }).toString(),
        redirect: 'manual',
    });

    let targetUtId =
        (addPost.headers.get('location') ?? '').match(/\/tenant\/usertenant\/([0-9a-f-]+)\/change\//i)?.[1] ?? '';
    if (!targetUtId) {
        const listRes = await fetchT(
            `${adminBase}/tenant/usertenant/?user__id__exact=${encodeURIComponent(userId)}&tenant__id__exact=${encodeURIComponent(tenantId)}`,
            { headers: hdr() }
        );
        const listHtml = await listRes.text();
        targetUtId = listHtml.match(/\/tenant\/usertenant\/([0-9a-f-]+)\/change\//i)?.[1] ?? '';
    }
    if (!targetUtId) {
        throw new Error(
            `Could not create or locate UserTenant row for contractor ${contractorId} in tenant ${tenantId} (HTTP ${addPost.status})`
        );
    }

    let ccrId = '';
    if (clientId) {
        const ccrAddUrl = `${adminBase}/contractor/clientcontractorrelationship/add/`;
        const ccrGet = await fetchT(ccrAddUrl, { headers: hdr() });
        const ccrCsrf =
            (await ccrGet.text()).match(/name="csrfmiddlewaretoken"\s+value="([^"]+)"/)?.[1] ||
            cookies.get('csrftoken') ||
            '';
        const ccrPost = await fetchT(ccrAddUrl, {
            method: 'POST',
            headers: { ...hdr(), 'Content-Type': 'application/x-www-form-urlencoded', Referer: ccrAddUrl },
            body: new URLSearchParams({
                csrfmiddlewaretoken: ccrCsrf,
                contractor: contractorId,
                client: clientId,
                comment: 'Temp ISO-012 test link',
                _continue: 'Save and continue editing',
            }).toString(),
            redirect: 'manual',
        });
        ccrId =
            (ccrPost.headers.get('location') ?? '').match(
                /\/contractor\/clientcontractorrelationship\/([0-9a-f-]+)\/change\//i
            )?.[1] ?? '';
    }

    return {
        userTenantId: targetUtId,
        remove: async (): Promise<void> => {
            if (ccrId) {
                const ccrDelUrl = `${adminBase}/contractor/clientcontractorrelationship/${ccrId}/delete/`;
                const ccrDelGet = await fetchT(ccrDelUrl, { headers: hdr() });
                if (ccrDelGet.ok) {
                    const ccrDelCsrf =
                        (await ccrDelGet.text()).match(/name="csrfmiddlewaretoken"\s+value="([^"]+)"/)?.[1] ||
                        cookies.get('csrftoken') ||
                        '';
                    await fetchT(ccrDelUrl, {
                        method: 'POST',
                        headers: { ...hdr(), 'Content-Type': 'application/x-www-form-urlencoded', Referer: ccrDelUrl },
                        body: new URLSearchParams({ csrfmiddlewaretoken: ccrDelCsrf, post: 'yes' }).toString(),
                        redirect: 'manual',
                    });
                }
            }
            const delUrl = `${adminBase}/tenant/usertenant/${targetUtId}/delete/`;
            const delGet = await fetchT(delUrl, { headers: hdr() });
            if (!delGet.ok) return;
            const delCsrf =
                (await delGet.text()).match(/name="csrfmiddlewaretoken"\s+value="([^"]+)"/)?.[1] ||
                cookies.get('csrftoken') ||
                '';
            await fetchT(delUrl, {
                method: 'POST',
                headers: { ...hdr(), 'Content-Type': 'application/x-www-form-urlencoded', Referer: delUrl },
                body: new URLSearchParams({ csrfmiddlewaretoken: delCsrf, post: 'yes' }).toString(),
                redirect: 'manual',
            });
        },
    };
}

export function getDemoNoteSentinels(ctx: TwoTenantIsolationContext): string[] {
    return ctx.isOfficialDemo
        ? [ctx.demo.tenantName, ctx.demo.storeName]
        : [DEMO_CONTRACTORS[0].demoNote, 'DEMO виконавець #1'];
}

export function buildNonStaffWsActors(ctx: TwoTenantIsolationContext): Array<{ name: string; token: string }> {
    const candidates: Array<{ name: string; token: string | undefined }> = [
        { name: 'DEMO Tenant Admin', token: ctx.demo.adminToken },
        { name: 'DEMO HR', token: ctx.demo.hrToken },
        { name: 'DEMO Supervisor', token: ctx.demo.supNyvaToken },
        { name: 'DEMO Contractor', token: ctx.demo.contractorToken },
    ];
    return candidates.filter((c): c is { name: string; token: string } => Boolean(c.token));
}

export async function probeMediaUrlStatusIfPresent(url: string | null): Promise<number | null> {
    if (!url) return null;
    const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(30_000) });
    return res.status;
}

export async function probeDjangoAdminDemoRbac(foraTenantId: string): Promise<{
    unauthSeedStatus: number;
    nonDemoResetStatus: number;
}> {
    const env = getEnv();
    const rawAdminUrl = env.DSB_DJANGO_ADMIN_URL;
    if (!rawAdminUrl || !env.DSB_DJANGO_ADMIN_USER || !env.DSB_DJANGO_ADMIN_PASSWORD) {
        throw new Error('Missing DSB_DJANGO_ADMIN_URL/USER/PASSWORD for admin RBAC check');
    }
    const adminBase = rawAdminUrl.replace(/\/login\/?$/i, '').replace(/\/+$/, '');
    const adminPrefix = new URL(adminBase).pathname;

    const unauthSeed = await fetch(`${adminBase}/tenant/tenant/demo/seed/`, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000),
    });

    const cookies = new Map<string, string>();
    const absorb = (res: Response): void => {
        for (const c of res.headers.getSetCookie?.() ?? []) {
            const [pair] = c.split(';');
            const idx = pair.indexOf('=');
            if (idx > 0) cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim());
        }
    };
    const hdr = (): Record<string, string> => ({
        Cookie: [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; '),
    });

    const loginPage = await fetch(`${adminBase}/login/`, {
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000),
    });
    absorb(loginPage);
    const csrf =
        (await loginPage.text()).match(/name="csrfmiddlewaretoken"\s+value="([^"]+)"/)?.[1] ||
        cookies.get('csrftoken') ||
        '';
    const loginPost = await fetch(`${adminBase}/login/`, {
        method: 'POST',
        headers: {
            ...hdr(),
            'Content-Type': 'application/x-www-form-urlencoded',
            Referer: `${adminBase}/login/`,
        },
        body: new URLSearchParams({
            csrfmiddlewaretoken: csrf,
            username: env.DSB_DJANGO_ADMIN_USER,
            password: env.DSB_DJANGO_ADMIN_PASSWORD,
            next: `${adminPrefix}/`,
        }).toString(),
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000),
    });
    absorb(loginPost);

    const nonDemoReset = await fetch(`${adminBase}/tenant/tenant/${foraTenantId}/demo/reset/`, {
        method: 'GET',
        headers: hdr(),
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000),
    });

    return {
        unauthSeedStatus: unauthSeed.status,
        nonDemoResetStatus: nonDemoReset.status,
    };
}

export async function probeCrossChainBolaResults(baseUrl: string): Promise<Array<{ label: string; status: number }>> {
    const demoCfg = resolveDemoActorConfig();
    if (
        !demoCfg.isOfficialDemo ||
        !demoCfg.hrNyvaEmail ||
        !demoCfg.hrNyvaPassword ||
        !demoCfg.supNyvaEmail ||
        !demoCfg.supNyvaPassword ||
        !demoCfg.hrSadEmail ||
        !demoCfg.hrSadPassword
    ) {
        return [];
    }

    const authApi = new ToworkAuthApi(baseUrl);
    const demoApi = new DemoTenantApi(baseUrl);

    const [adminLogin, hrNyvaLogin, supNyvaLogin, hrSadLogin] = await Promise.all([
        authApi.loginWithEmail(demoCfg.adminEmail, demoCfg.adminPassword),
        demoApi.loginContactPersonWithEmail(demoCfg.hrNyvaEmail, demoCfg.hrNyvaPassword),
        demoApi.loginContactPersonWithEmail(demoCfg.supNyvaEmail, demoCfg.supNyvaPassword),
        demoApi.loginContactPersonWithEmail(demoCfg.hrSadEmail, demoCfg.hrSadPassword),
    ]);

    const companies = await demoApi.listCompanies(adminLogin.token);
    const nyvaObolon = companies.find((c) => c.name.includes('Оболонь'));
    const sadLybidska = companies.find((c) => c.name.includes('Либідська'));
    if (!nyvaObolon || !sadLybidska) {
        throw new Error('Missing expected Липова нива (Оболонь) or Сад і комора (Либідська) store');
    }

    const [hrNyvaSadOrders, hrSadNyvaOrders, supNyvaSadOrders, supNyvaObolonOrders] = await Promise.all([
        demoApi.probeRaw('GET', `/v1/companies/company/${sadLybidska.id}/orders/`, { token: hrNyvaLogin.token }),
        demoApi.probeRaw('GET', `/v1/companies/company/${nyvaObolon.id}/orders/`, { token: hrSadLogin.token }),
        demoApi.probeRaw('GET', `/v1/companies/company/${sadLybidska.id}/orders/`, { token: supNyvaLogin.token }),
        demoApi.probeRaw('GET', `/v1/companies/company/${nyvaObolon.id}/orders/`, { token: supNyvaLogin.token }),
    ]);

    return [
        { label: 'hr-nyva must not read Сад і комора orders', status: hrNyvaSadOrders.status },
        { label: 'hr-sad must not read Липова нива orders', status: hrSadNyvaOrders.status },
        { label: 'supervisor-nyva must not read Сад і комора orders', status: supNyvaSadOrders.status },
        { label: 'supervisor-nyva (Хрещатик) must not read Оболонь orders', status: supNyvaObolonOrders.status },
    ];
}

export function getDemoBillingCheckResults(
    ctx: TwoTenantIsolationContext,
    listItems: unknown[]
): { shouldAssertZero: boolean; isDemo: boolean; count: number } {
    return {
        shouldAssertZero: ctx.isOfficialDemo,
        isDemo: ctx.demo.isDemo,
        count: listItems.length,
    };
}

export async function probeForaSpecLocationsIfPresent(ctx: TwoTenantIsolationContext): Promise<number[]> {
    const foraSpec = ctx.fora.ownedSpecialization;
    if (!foraSpec) return [];
    const res = await ctx.demoApi.probeRaw('GET', `/v1/tenants/categories/specializations/${foraSpec.id}/locations/`, {
        token: ctx.demo.adminToken,
    });
    return [res.status];
}

export async function probeDupSpecializationIfPresent(
    ctx: TwoTenantIsolationContext,
    registerCleanup: (label: string, fn: () => Promise<void>) => void
): Promise<Array<{ ok: boolean; detail: string }>> {
    const foraSpec = ctx.fora.ownedSpecialization;
    if (!foraSpec) return [];
    const dupSpecRes = await ctx.demoApi.probeRaw('POST', '/v1/tenants/categories/specializations/', {
        token: ctx.demo.adminToken,
        body: { name: foraSpec.name, parent: foraSpec.parentId },
    });
    const createdSpecId = (dupSpecRes.data as { id?: string } | null)?.id;
    if (createdSpecId) {
        registerCleanup('Delete ISO probe specialization', async () => {
            await ctx.demoApi.probeRaw('DELETE', `/v1/tenants/categories/specializations/${createdSpecId}/`, {
                token: ctx.demo.adminToken,
            });
        });
    }
    return [
        {
            ok: dupSpecRes.ok,
            detail: `#23635 Collision: DEMO cannot create private specialization "${foraSpec.name}" (${dupSpecRes.status}: ${JSON.stringify(dupSpecRes.data).slice(0, 160)})`,
        },
    ];
}

export async function verifyDemoAccountsAuthHelper(baseUrl: string): Promise<Array<{ label: string; ok: boolean }>> {
    const demoCfg = resolveDemoActorConfig();
    const authApi = new ToworkAuthApi(baseUrl);
    const tenantsApi = new TenantsApi(baseUrl);
    const demoApi = new DemoTenantApi(baseUrl);
    const results: Array<{ label: string; ok: boolean }> = [];

    if (demoCfg.isOfficialDemo) {
        const adminLogin = await authApi.loginWithEmail(demoCfg.adminEmail, demoCfg.adminPassword);
        const tenants = await tenantsApi.listTenantsForToken(adminLogin.token);
        const current = tenants.find((t) => t.is_current);
        results.push({ label: 'admin token', ok: adminLogin.token.length > 10 });
        results.push({ label: 'admin active tenant', ok: current?.name === demoCfg.expectedTenantName });

        const contactLogins = [
            { label: 'hr-nyva', email: demoCfg.hrNyvaEmail, password: demoCfg.hrNyvaPassword },
            { label: 'supervisor-nyva', email: demoCfg.supNyvaEmail, password: demoCfg.supNyvaPassword },
            { label: 'hr-sad', email: demoCfg.hrSadEmail, password: demoCfg.hrSadPassword },
        ];
        for (const c of contactLogins) {
            if (!c.email || !c.password) continue;
            const res = await demoApi.loginContactPersonWithEmail(c.email, c.password);
            results.push({ label: `${c.label} token`, ok: res.token.length > 10 });
        }
        return results;
    }

    for (const staff of DEMO_STAFF_ACCOUNTS) {
        const login = await authApi.loginWithEmail(staff.email, staff.password);
        const tenants = await tenantsApi.listTenantsForToken(login.token);
        const current = tenants.find((t) => t.is_current);
        results.push({ label: `${staff.email} token`, ok: login.token.length > 10 });
        results.push({ label: `${staff.email} active tenant`, ok: current?.name === demoCfg.expectedTenantName });
    }
    return results;
}

export async function verifyDemoContactsAndSupHelper(
    baseUrl: string,
    demoApi: DemoTenantApi
): Promise<{ supListOk: boolean; supListText: string; expectedSupEmail: string; contactTokensOk: boolean[] }> {
    const demoCfg = resolveDemoActorConfig();
    if (demoCfg.isOfficialDemo) {
        const hrNyvaLogin = await demoApi.loginContactPersonWithEmail(demoCfg.hrNyvaEmail!, demoCfg.hrNyvaPassword!);
        const supListRes = await demoApi.probeRaw('GET', '/v1/users/contact-person/supervisors/', {
            token: hrNyvaLogin.token,
        });
        return {
            supListOk: supListRes.ok,
            supListText: JSON.stringify(supListRes.data),
            expectedSupEmail: demoCfg.supNyvaEmail!,
            contactTokensOk: [hrNyvaLogin.token.length > 10],
        };
    }

    const admin = DEMO_STAFF_ACCOUNTS[0];
    const contactTokensOk: boolean[] = [];
    for (const contact of DEMO_CONTACTS.filter((c) => c.role === 'hr')) {
        const hrLogin = await demoApi.loginContactPersonWithEmail(contact.email, admin.password);
        contactTokensOk.push(hrLogin.token.length > 10);
    }
    const sup1 = DEMO_CONTACTS.find((c) => c.id === 'D5.4')!;
    const hr1Login = await demoApi.loginContactPersonWithEmail(DEMO_CONTACTS[0].email, admin.password);
    const supListRes = await demoApi.probeRaw('GET', '/v1/users/contact-person/supervisors/', {
        token: hr1Login.token,
    });
    return {
        supListOk: supListRes.ok,
        supListText: JSON.stringify(supListRes.data),
        expectedSupEmail: sup1.email,
        contactTokensOk,
    };
}

export async function verifyDemoContractorsHelper(baseUrl: string): Promise<Array<{ label: string; ok: boolean }>> {
    const demoCfg = resolveDemoActorConfig();
    const demoApi = new DemoTenantApi(baseUrl);
    const authApi = new ToworkAuthApi(baseUrl);
    const results: Array<{ label: string; ok: boolean }> = [];

    if (demoCfg.isOfficialDemo) {
        const adminLogin = await authApi.loginWithEmail(demoCfg.adminEmail, demoCfg.adminPassword);
        const [listRes, checkRes] = await Promise.all([
            demoApi.probeRaw('GET', '/v1/users/crm/contractors/', {
                token: adminLogin.token,
                query: { page_size: 30 },
            }),
            demoApi.probeRaw('GET', '/v1/users/crm/contractors/check-phone/', {
                token: adminLogin.token,
                query: { phone: demoCfg.contractorPhone },
            }),
        ]);
        const rows = asArray(listRes.data);
        const count = (listRes.data as { count?: number }).count ?? rows.length;
        results.push({ label: 'contractors list ok', ok: listRes.ok });
        results.push({ label: 'contractors count >= 25', ok: count >= 25 });
        results.push({ label: 'check-phone ok', ok: checkRes.ok });
        results.push({
            label: 'contractor phone exists',
            ok: (checkRes.data as { exists?: boolean }).exists === true,
        });
        return results;
    }

    const env = getEnv();
    const agent = DEMO_STAFF_ACCOUNTS[2];
    const tenantsApi = new TenantsApi(baseUrl, undefined, {
        agent: { email: agent.email, password: agent.password },
        hr: { phone: DEMO_CONTACTS[0].phone, otp: env.DSB_FORA_HR_OTP || env.HR_OTP || '1111' },
    });
    for (const c of DEMO_CONTRACTORS) {
        const detail = await tenantsApi.getContractorByPhoneAsAgent(c.phone);
        const otpReq = await demoApi.probeRaw('POST', '/v1/users/contractor/otp/request/', {
            body: { phone: c.phone },
        });
        results.push({ label: `${c.id} categories`, ok: detail.categories.length > 0 });
        results.push({ label: `${c.id} otp 201`, ok: otpReq.status === 201 });
    }
    return results;
}

export async function collectOfficialDemoStructureHelper(baseUrl: string): Promise<{
    ran: boolean;
    isDemo: boolean;
    totalStores: number;
    nyvaCount: number;
    sadCount: number;
    nyvaAllModerated: boolean;
    sadAllNotModerated: boolean;
    billingCount: number;
}> {
    const demoCfg = resolveDemoActorConfig();
    if (!demoCfg.isOfficialDemo) {
        return {
            ran: false,
            isDemo: false,
            totalStores: 0,
            nyvaCount: 0,
            sadCount: 0,
            nyvaAllModerated: false,
            sadAllNotModerated: false,
            billingCount: 0,
        };
    }
    const authApi = new ToworkAuthApi(baseUrl);
    const demoApi = new DemoTenantApi(baseUrl);
    const login = await authApi.loginWithEmail(demoCfg.adminEmail, demoCfg.adminPassword);

    const [meRes, companiesRes, billingRes] = await Promise.all([
        demoApi.probeRaw('GET', '/v1/tenants/me/', { token: login.token }),
        demoApi.listCompanies(login.token),
        demoApi.probeRaw('GET', '/v1/tenants/billing/snapshots/', { token: login.token }),
    ]);

    const nyvaStores = companiesRes.filter((c) => c.name.startsWith('Липова нива'));
    const sadStores = companiesRes.filter((c) => c.name.startsWith('Сад і комора'));
    return {
        ran: true,
        isDemo: Boolean((meRes.data as { is_demo?: boolean }).is_demo),
        totalStores: companiesRes.length,
        nyvaCount: nyvaStores.length,
        sadCount: sadStores.length,
        nyvaAllModerated: nyvaStores.every((s) => (s as { hr_moderation?: boolean }).hr_moderation === true),
        sadAllNotModerated: sadStores.every((s) => (s as { hr_moderation?: boolean }).hr_moderation === false),
        billingCount: asArray(billingRes.data).length,
    };
}

export async function runOfficialDemoChainWorkflowsHelper(
    baseUrl: string,
    registerCleanup: (label: string, fn: () => Promise<void>) => void,
    cleanupOrderFn: (orderId: string) => Promise<unknown>
): Promise<Array<{ label: string; actual: unknown; expected: unknown }>> {
    const demoCfg = resolveDemoActorConfig();
    if (
        !demoCfg.isOfficialDemo ||
        !demoCfg.hrNyvaEmail ||
        !demoCfg.hrNyvaPassword ||
        !demoCfg.supNyvaEmail ||
        !demoCfg.supNyvaPassword ||
        !demoCfg.hrSadEmail ||
        !demoCfg.hrSadPassword
    ) {
        return [];
    }

    const authApi = new ToworkAuthApi(baseUrl);
    const demoApi = new DemoTenantApi(baseUrl);
    const [adminLogin, hrNyvaLogin, supNyvaLogin, hrSadLogin] = await Promise.all([
        authApi.loginWithEmail(demoCfg.adminEmail, demoCfg.adminPassword),
        demoApi.loginContactPersonWithEmail(demoCfg.hrNyvaEmail, demoCfg.hrNyvaPassword),
        demoApi.loginContactPersonWithEmail(demoCfg.supNyvaEmail, demoCfg.supNyvaPassword),
        demoApi.loginContactPersonWithEmail(demoCfg.hrSadEmail, demoCfg.hrSadPassword),
    ]);

    const companies = await demoApi.listCompanies(adminLogin.token);
    const nyvaKhreshchatyk = companies.find((c) => c.name.includes('Хрещатик'))!;
    const sadLybidska = companies.find((c) => c.name.includes('Либідська'))!;
    const [nyvaPricesRes, sadPricesRes, leafMap] = await Promise.all([
        demoApi.probeRaw('GET', `/v1/companies/company/${nyvaKhreshchatyk.id}/category-prices/`, {
            token: adminLogin.token,
        }),
        demoApi.probeRaw('GET', `/v1/companies/company/${sadLybidska.id}/category-prices/`, {
            token: adminLogin.token,
        }),
        demoApi.getLeafCategoryIdsByName(adminLogin.token),
    ]);
    const pickCategoryAndRate = (pricesData: unknown): { catId: string; rate: number } => {
        const rows = asArray(pricesData);
        const first = rows[0] as { category?: { id?: string } | string; hourly_rate?: string | number } | undefined;
        const catId =
            (typeof first?.category === 'string' ? first.category : first?.category?.id) ?? [...leafMap.values()][0];
        const rate = Number(first?.hourly_rate ?? 180);
        return { catId, rate };
    };
    const nyvaCat = pickCategoryAndRate(nyvaPricesRes.data);
    const sadCat = pickCategoryAndRate(sadPricesRes.data);

    const now = new Date();
    const start = new Date(now.getTime() + 3_600_000);
    const end = new Date(start.getTime() + 2 * 3_600_000);
    const dateStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(start);
    const fmtHm = (d: Date): string =>
        new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Europe/Kyiv',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        }).format(d);

    const createOrder = async (token: string, clientId: string, cat: { catId: string; rate: number }, name: string) => {
        const res = await demoApi.probeRaw('POST', '/v1/orders/external/', {
            token,
            body: {
                client: clientId,
                category: cat.catId,
                name,
                short_description: name,
                job_responsibilities: 'DEMO workflow check',
                gender: 'any',
                hourly_rate: cat.rate,
                is_open: true,
                order_time: [
                    {
                        shift_period: [dateStr, dateStr],
                        shifts: [{ start: fmtHm(start), end: fmtHm(end), amount: 1 }],
                        hourly_rate: cat.rate,
                    },
                ],
            },
        });
        if (!res.ok) {
            throw new Error(
                `${name} POST /v1/orders/external/ failed (${res.status}): ${JSON.stringify(res.data).slice(0, 200)}`
            );
        }
        const id = (res.data as { id: string }).id;
        registerCleanup(`Cleanup ${name} (${id})`, async () => {
            await cleanupOrderFn(id);
        });
        return res.data as { id: string; status?: string };
    };

    const [hrNyvaOrder, supNyvaOrder, hrSadOrder] = await Promise.all([
        createOrder(hrNyvaLogin.token, nyvaKhreshchatyk.id, nyvaCat, 'DEMO Chain1 HR Auto'),
        createOrder(supNyvaLogin.token, nyvaKhreshchatyk.id, nyvaCat, 'DEMO Chain1 Sup PreMod'),
        createOrder(hrSadLogin.token, sadLybidska.id, sadCat, 'DEMO Chain2 HR Mod'),
    ]);

    return [
        { label: 'hr-nyva order status', actual: hrNyvaOrder.status, expected: 'active' },
        { label: 'supervisor-nyva order status', actual: supNyvaOrder.status, expected: 'pre_moderation' },
        { label: 'hr-sad order status', actual: hrSadOrder.status, expected: 'moderation' },
    ];
}

export async function resolveStoreCategoryAndRateHelper(
    demoApi: DemoTenantApi,
    adminToken: string,
    storeId: string,
    fallbackCategoryName: string,
    contractorCategoryIds: string[] = []
): Promise<{ catId: string; hourlyRate: number }> {
    const [pricesRes, leafMap] = await Promise.all([
        demoApi.probeRaw('GET', `/v1/companies/company/${storeId}/category-prices/`, { token: adminToken }),
        demoApi.getLeafCategoryIdsByName(adminToken),
    ]);
    const rows = asArray(pricesRes.data) as Array<{
        category?: { id?: string } | string;
        hourly_rate?: string | number;
    }>;
    const contractorSet = new Set(contractorCategoryIds);
    const extractId = (r: { category?: { id?: string } | string } | undefined): string | undefined =>
        typeof r?.category === 'string' ? r.category : r?.category?.id;
    const matchedPrice =
        rows.find((r) => {
            const id = extractId(r);
            return Boolean(id && contractorSet.has(id));
        }) ?? rows[0];
    const catId = extractId(matchedPrice) ?? leafMap.get(fallbackCategoryName) ?? [...leafMap.values()][0];
    const hourlyRate = Number(matchedPrice?.hourly_rate ?? 190);
    return { catId, hourlyRate };
}

export function buildDemoExternalOrderBody(params: {
    isOfficialDemo: boolean;
    clientId: string;
    catId: string;
    hourlyRate: number;
    dateStr: string;
    startHm: string;
    endHm: string;
}): Record<string, unknown> {
    const base: Record<string, unknown> = {
        client: params.clientId,
        category: params.catId,
        name: 'DEMO E2E Verification Order',
        short_description: 'DEMO E2E Verification Order',
        job_responsibilities: 'DEMO E2E verification',
        gender: 'any',
        hourly_rate: params.hourlyRate,
        is_open: true,
        order_time: [
            {
                shift_period: [params.dateStr, params.dateStr],
                shifts: [{ start: params.startHm, end: params.endHm, amount: 1 }],
                hourly_rate: params.hourlyRate,
            },
        ],
    };
    if (!params.isOfficialDemo) {
        base.addresses = [{ city: 'Київ', street: 'вул. Хрещатик', house_number: '22' }];
    }
    return base;
}

export async function resolveRealForaContractorShiftId(ctx: TwoTenantIsolationContext): Promise<string | null> {
    const openShiftRes = await ctx.demoApi.probeRaw('GET', `/v1/orders/open-shift/${ctx.fora.contractorId}/open/`, {
        token: ctx.fora.agentToken,
    });
    const rows = asArray(openShiftRes.data);
    for (const row of rows) {
        const csId =
            (row as { contractor_shift_id?: string; id?: string }).contractor_shift_id ?? (row as { id?: string }).id;
        if (csId) return String(csId);
    }
    if (ctx.fora.orderId) {
        const shiftsRes = await ctx.demoApi.probeRaw('GET', `/v1/orders/order/${ctx.fora.orderId}/shifts/`, {
            token: ctx.fora.agentToken,
        });
        const shiftRows = asArray(shiftsRes.data);
        for (const s of shiftRows) {
            const csList = (s as { contractor_shifts?: Array<{ id?: string }> }).contractor_shifts;
            if (Array.isArray(csList) && csList[0]?.id) {
                return String(csList[0].id);
            }
        }
    }
    return null;
}

export async function activateDemoOrderIfNeededHelper(
    changeStatusFn: (orderId: string, status: 'active') => Promise<unknown>,
    orderId: string,
    currentStatus: string | undefined
): Promise<void> {
    if (currentStatus === 'active') {
        return;
    }
    await changeStatusFn(orderId, 'active');
}

export async function resolveMatchedContractorIdHelper(
    demoApi: DemoTenantApi,
    adminToken: string,
    orderId: string,
    fallbackContractorId: string
): Promise<string> {
    const res = await demoApi.probeRaw('GET', `/v1/orders/order/${orderId}/matched-contractors/`, {
        token: adminToken,
        query: { page_size: 10 },
    });
    const rows = asArray(res.data);
    const first = rows[0] as { id?: string; contractor_id?: string } | undefined;
    return first?.id || first?.contractor_id || fallbackContractorId;
}

export async function triggerDemoEventAndCheckForaWsLeak(
    ctx: TwoTenantIsolationContext,
    registerCleanup: (label: string, fn: () => Promise<void>) => void
): Promise<{ leakedInAgentWs: string[]; leakedInAdminWs: string[] }> {
    const marker = `ISO-WS-MARKER-${Date.now()}`;
    const targetStoreId = ctx.demo.nyvaStoreId ?? ctx.demo.storeId;
    const { catId, hourlyRate } = await resolveStoreCategoryAndRateHelper(
        ctx.demoApi,
        ctx.demo.adminToken,
        targetStoreId,
        'Касир торговельного залу'
    );
    const now = new Date();
    const start = new Date(now.getTime() + 3_600_000);
    const end = new Date(start.getTime() + 2 * 3_600_000);
    const dateStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(start);
    const fmtHm = (d: Date): string =>
        new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Europe/Kyiv',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        }).format(d);

    const createRes = await ctx.demoApi.probeRaw('POST', '/v1/orders/external/', {
        token: ctx.demo.hrToken,
        body: {
            ...buildDemoExternalOrderBody({
                isOfficialDemo: ctx.isOfficialDemo,
                clientId: targetStoreId,
                catId,
                hourlyRate,
                dateStr,
                startHm: fmtHm(start),
                endHm: fmtHm(end),
            }),
            name: marker,
            short_description: marker,
        },
    });
    const orderId = (createRes.data as { id?: string } | null)?.id;
    if (orderId) {
        registerCleanup(`Delete WS marker order ${orderId}`, async () => {
            await ctx.demoApi.probeRaw('DELETE', `/v1/orders/external/${orderId}/`, {
                token: ctx.demo.adminToken,
            });
        });
    }

    const [foraAgentWs, foraAdminWs] = await Promise.all([
        ctx.demoApi.probeRaw('GET', '/v1/ws/notifications/', { token: ctx.fora.agentToken }),
        ctx.demoApi.probeRaw('GET', '/v1/ws/notifications/', { token: ctx.fora.adminToken }),
    ]);

    const sentinels = [marker, ...(orderId ? [orderId] : []), ctx.demo.tenantName];
    return {
        leakedInAgentWs: findLeakedSentinels(foraAgentWs.data, sentinels),
        leakedInAdminWs: findLeakedSentinels(foraAdminWs.data, sentinels),
    };
}
