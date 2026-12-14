import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { DEMO_CONTACTS, DEMO_CONTRACTORS, DEMO_STAFF_ACCOUNTS } from '@shared/helpers/dsbDemoTenantDataset.js';

export interface TwoTenantIsolationContext {
    baseUrl: string;
    demoApi: DemoTenantApi;
    demo: {
        tenantId: string;
        tenantName: string;
        adminToken: string;
        agentToken: string;
        hrToken: string;
        storeId: string;
        storeName: string;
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

export async function buildTwoTenantIsolationContext(): Promise<TwoTenantIsolationContext> {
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

    const [demoAdmin, demoAgent, demoHr, foraAdmin, foraAgent] = await Promise.all([
        authApi.loginWithEmail(DEMO_STAFF_ACCOUNTS[0].email, DEMO_STAFF_ACCOUNTS[0].password),
        authApi.loginWithEmail(DEMO_STAFF_ACCOUNTS[2].email, DEMO_STAFF_ACCOUNTS[2].password),
        demoApi.loginContactPersonWithEmail(DEMO_CONTACTS[0].email, DEMO_STAFF_ACCOUNTS[0].password),
        authApi.loginWithEmail(env.DSB_FORA_ADMIN_EMAIL, env.DSB_FORA_ADMIN_PASSWORD),
        authApi.loginWithEmail(env.DSB_FORA_AGENT_EMAIL, env.DSB_FORA_AGENT_PASSWORD),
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
            query: { phone: DEMO_CONTRACTORS[0].phone },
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

    return {
        baseUrl,
        demoApi,
        demo: {
            tenantId: demoMeRes.id,
            tenantName: demoMeRes.name,
            adminToken: demoAdmin.token,
            agentToken: demoAgent.token,
            hrToken: demoHr.token,
            storeId: demoCompanies[0].id,
            storeName: demoCompanies[0].name,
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
