import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';

type EnvName = 'dev' | 'staging' | 'prod';

interface CliOptions {
    env?: EnvName;
    name: string;
    city: string;
    street: string;
    house: string;
    shopNumber: string;
    teardown: boolean;
}

const DEFAULT_CLIENT_TYPE_ID = 'fa57d070-b382-4c69-b7c2-539a95034fa2'; // магазин
const DEFAULT_VACANCY_NAMES = ['Вантажник', 'Старший охоронник', 'Касир торговельного залу'];

function parseArgs(argv: string[]): CliOptions {
    const opts: CliOptions = {
        name: 'AQTEST',
        city: 'Миколаїв',
        street: 'Соборна',
        house: '199',
        shopNumber: '9999',
        teardown: false,
    };

    for (const arg of argv) {
        if (arg.startsWith('--env=')) {
            const val = arg.slice('--env='.length).toLowerCase();
            if (val === 'dev' || val === 'staging' || val === 'prod') {
                opts.env = val;
            } else {
                throw new Error(`Invalid --env="${val}". Expected dev | staging | prod.`);
            }
        } else if (arg.startsWith('--name=')) {
            opts.name = arg.slice('--name='.length).trim();
        } else if (arg.startsWith('--city=')) {
            opts.city = arg.slice('--city='.length).trim();
        } else if (arg.startsWith('--street=')) {
            opts.street = arg.slice('--street='.length).trim();
        } else if (arg.startsWith('--house=')) {
            opts.house = arg.slice('--house='.length).trim();
        } else if (arg.startsWith('--shop-number=')) {
            opts.shopNumber = arg.slice('--shop-number='.length).trim();
        } else if (arg === '--teardown' || arg === '--delete') {
            opts.teardown = true;
        }
    }

    if (!opts.env) {
        throw new Error('Missing required --env=<dev|staging|prod> flag.');
    }
    process.env.TEST_ENV = opts.env;
    return opts;
}

async function patchStoreFlags(baseUrl: string, token: string, companyId: string): Promise<void> {
    const fd = new FormData();
    fd.append('auto_publish', 'true');
    fd.append('hr_applications_access', 'true');
    fd.append('shared_orders_access', 'true');
    const res = await fetch(`${baseUrl}/v1/companies/company/${companyId}/`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
        signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
        throw new Error(`PATCH /v1/companies/company/${companyId}/ failed (${res.status}): ${await res.text()}`);
    }
}

async function linkContractorToStore(
    baseUrl: string,
    hrToken: string,
    phone: string,
    firstName: string,
    lastName: string
): Promise<string> {
    const res = await fetch(`${baseUrl}/v1/users/contact-person/contractors/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hrToken}` },
        body: JSON.stringify({ phone, first_name: firstName, last_name: lastName }),
        signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 201 || res.status === 200) {
        return 'linked';
    }
    const text = await res.text();
    if (res.status === 400 && /already|exists|вже/i.test(text)) {
        return 'already-linked';
    }
    throw new Error(`POST /v1/users/contact-person/contractors/ (${phone}) failed (${res.status}): ${text}`);
}

async function ensureContractorProfile(
    baseUrl: string,
    auth: ToworkAuthApi,
    adminToken: string,
    phone: string,
    otp: string,
    targetCategoryIds: string[],
    city: string
): Promise<{ specialties: string[]; cityDesired: string }> {
    const { token } = await auth.loginContractorWithOtp(phone, otp);
    const meRes = await fetch(`${baseUrl}/v1/users/contractor/me/`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(30_000),
    });
    if (!meRes.ok) {
        throw new Error(`GET /v1/users/contractor/me/ failed (${meRes.status})`);
    }
    const me = (await meRes.json()) as { id: string; categories?: Array<{ id: string; name: string }> };
    const merged = [...new Set([...(me.categories ?? []).map((c) => c.id), ...targetCategoryIds])];
    const patchRes = await fetch(`${baseUrl}/v1/users/contractor/me/`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ categories: merged }),
        signal: AbortSignal.timeout(30_000),
    });
    if (!patchRes.ok) {
        throw new Error(`PATCH /v1/users/contractor/me/ failed (${patchRes.status}): ${await patchRes.text()}`);
    }
    const crmListRes = await fetch(`${baseUrl}/v1/users/crm/contractors/?search=${encodeURIComponent(phone)}&limit=5`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        signal: AbortSignal.timeout(30_000),
    });
    const crmListBody = (await crmListRes.json()) as
        { results?: Array<{ id: string; phone?: string }> } | Array<{ id: string; phone?: string }>;
    const crmList = Array.isArray(crmListBody) ? crmListBody : (crmListBody.results ?? []);
    const contractorId = me.id ?? crmList.find((c) => c.phone === phone)?.id ?? crmList[0]?.id;
    if (!contractorId) {
        throw new Error(`Could not resolve CRM contractor ID for ${phone}`);
    }
    const crmPatchRes = await fetch(`${baseUrl}/v1/users/crm/contractors/${contractorId}/`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ city_desired: city, city_live: city }),
        signal: AbortSignal.timeout(30_000),
    });
    if (!crmPatchRes.ok) {
        throw new Error(
            `PATCH /v1/users/crm/contractors/${contractorId}/ failed (${crmPatchRes.status}): ${await crmPatchRes.text()}`
        );
    }
    const updated = (await patchRes.json()) as { categories?: Array<{ name: string }> };
    const crmUpdated = (await crmPatchRes.json()) as { city_desired?: string };
    return {
        specialties: (updated.categories ?? []).map((c) => c.name),
        cityDesired: crmUpdated.city_desired ?? city,
    };
}

async function findCompanyByName(
    baseUrl: string,
    token: string,
    name: string
): Promise<{ id: string; name: string } | undefined> {
    const res = await fetch(`${baseUrl}/v1/companies/company/?search=${encodeURIComponent(name)}&limit=100`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
        throw new Error(`GET /v1/companies/company/ failed (${res.status}): ${await res.text()}`);
    }
    const body = (await res.json()) as
        { results?: Array<{ id: string; name: string }> } | Array<{ id: string; name: string }>;
    const list = Array.isArray(body) ? body : (body.results ?? []);
    return list.find((c) => c.name === name);
}

async function teardownStore(baseUrl: string, token: string, name: string): Promise<void> {
    const target = await findCompanyByName(baseUrl, token, name);
    if (!target) {
        console.log(`[demo:mag] Store "${name}" not found — nothing to teardown.`);
        return;
    }

    const detailRes = await fetch(`${baseUrl}/v1/companies/company/${target.id}/`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(30_000),
    });
    if (detailRes.ok) {
        const detail = (await detailRes.json()) as {
            contacts?: Array<{ id: string; supervisors?: Array<{ id: string }> }>;
        };
        for (const contact of detail.contacts ?? []) {
            for (const sup of contact.supervisors ?? []) {
                const delSup = await fetch(`${baseUrl}/v1/companies/company/${target.id}/contacts/${sup.id}/`, {
                    method: 'DELETE',
                    headers: { Authorization: `Bearer ${token}` },
                    signal: AbortSignal.timeout(30_000),
                });
                console.log(`[demo:mag] DELETE supervisor ${sup.id} -> ${delSup.status}`);
            }
            const delHr = await fetch(`${baseUrl}/v1/companies/company/${target.id}/contacts/${contact.id}/`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` },
                signal: AbortSignal.timeout(30_000),
            });
            console.log(`[demo:mag] DELETE contact ${contact.id} -> ${delHr.status}`);
        }
    }

    const delStore = await fetch(`${baseUrl}/v1/companies/company/${target.id}/`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(30_000),
    });
    console.log(`[demo:mag] Soft-deleted store "${name}" (${target.id}) -> ${delStore.status}`);
}

async function main(): Promise<void> {
    const opts = parseArgs(process.argv.slice(2));
    const env = getEnv();
    const baseUrl = (env.DSB_ADMIN_API_URL ?? '').replace(/\/$/, '');
    if (!baseUrl || !env.DSB_FORA_ADMIN_EMAIL || !env.DSB_FORA_ADMIN_PASSWORD) {
        throw new Error(`Missing DSB_ADMIN_API_URL or DSB_FORA_ADMIN_EMAIL/PASSWORD for TEST_ENV=${opts.env}`);
    }

    const auth = new ToworkAuthApi(baseUrl);
    const { token: adminToken } = await auth.loginWithEmail(env.DSB_FORA_ADMIN_EMAIL, env.DSB_FORA_ADMIN_PASSWORD);
    const api = new DemoTenantApi(baseUrl);

    if (opts.teardown) {
        await teardownStore(baseUrl, adminToken, opts.name);
        return;
    }

    const hrPhone = env.DSB_FORA_HR_PHONE ?? env.HR_PHONE ?? '+380770000000';
    const hrOtp = env.DSB_FORA_HR_OTP ?? env.HR_OTP ?? '1111';
    const supPhone = env.DSB_FORA_SUPERVISOR_PHONE ?? env.HR_SUPERVISOR_PHONE ?? '+380770000003';
    const supName = env.DSB_FORA_SUPERVISOR_NAME ?? `${opts.name} Замісник`;
    const supEmail = env.DSB_FORA_SUPERVISOR_EMAIL ?? `${opts.name.toLowerCase()}_sup@dospravy.com`;

    const existing = await findCompanyByName(baseUrl, adminToken, opts.name);
    let companyId = existing?.id;
    if (!companyId) {
        const created = await api.createCompanyMultipart(
            adminToken,
            {
                id: opts.name.toLowerCase(),
                name: opts.name,
                shopNumber: opts.shopNumber,
                city: opts.city,
                region: '',
                street: opts.street,
                houseNumber: opts.house,
                isActive: true,
                hrModeration: false,
                openTime: '06:00',
                closeTime: '23:00',
                hourlyRatesByCategoryName: {},
            },
            DEFAULT_CLIENT_TYPE_ID,
            {
                name: `${opts.name} Керуючий`,
                email: `${opts.name.toLowerCase()}_hr@dospravy.com`,
                phone: hrPhone,
            }
        );
        companyId = created.id;
        console.log(
            `[demo:mag] Created store "${opts.name}" (${companyId}) at ${opts.city}, ${opts.street}, ${opts.house}`
        );
    } else {
        console.log(`[demo:mag] Reusing existing store "${opts.name}" (${companyId})`);
    }

    await patchStoreFlags(baseUrl, adminToken, companyId);

    const leafCats = await api.getLeafCategoryIdsByName(adminToken);
    const allPrices = [...leafCats.values()].map((category) => ({
        category,
        hourly_rate: '1',
        is_active: true,
    }));
    await api.setCompanyCategoryPrices(adminToken, companyId, allPrices);
    console.log(`[demo:mag] Configured category-prices for ${allPrices.length} leaf categories`);

    const { token: hrToken } = await auth.loginHrWithOtp(hrPhone, hrOtp);
    try {
        const sup = await api.createSupervisor(hrToken, {
            name: supName,
            email: supEmail,
            phone: supPhone,
        });
        console.log(`[demo:mag] Created supervisor ${supPhone} (${sup.id})`);
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/already|exists|вже/i.test(msg)) {
            console.log(`[demo:mag] Supervisor ${supPhone} already exists`);
        } else {
            throw err;
        }
    }

    const preferredVacancies = (env.DSB_ALLOWED_VACANCIES ?? DEFAULT_VACANCY_NAMES.join(','))
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    const targetCategoryIds = preferredVacancies
        .map((name) => leafCats.get(name))
        .filter((id): id is string => Boolean(id));

    const contractorSlots: Array<[string, string, string]> = [
        [env.DSB_CONTRACTOR_1_PHONE ?? '+380770000001', env.DSB_CONTRACTOR_1_OTP ?? '1111', `${opts.name} Виконавець1`],
        [env.DSB_CONTRACTOR_2_PHONE ?? '+380770000002', env.DSB_CONTRACTOR_2_OTP ?? '1111', `${opts.name} Виконавець2`],
    ];

    for (const [idx, [phone, otp, fullName]] of contractorSlots.entries()) {
        const [firstName, lastName] = fullName.split(' ');
        const linkStatus = await linkContractorToStore(baseUrl, hrToken, phone, firstName, lastName);
        const profile = await ensureContractorProfile(
            baseUrl,
            auth,
            adminToken,
            phone,
            otp,
            targetCategoryIds,
            opts.city
        );
        console.log(
            `[demo:mag] Contractor ${idx + 1} (${phone}): ${linkStatus}, city=${profile.cityDesired}, specialties=[${profile.specialties.join(', ')}]`
        );
    }

    console.log(
        `[demo:mag] Done on ${opts.env}: store=${opts.name} (${companyId}), HR=${hrPhone}, Supervisor=${supPhone}`
    );
}

main().catch((err) => {
    console.error('[demo:mag] Fatal error:', err instanceof Error ? err.message : String(err));
    process.exit(1);
});
