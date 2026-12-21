import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';

export function day(format: Intl.DateTimeFormat, today: number, offset: number): string {
    return format.format(new Date(today + offset * 86_400_000));
}

export async function resolveCampaignTestStoreName(): Promise<string> {
    const env = getEnv();
    const baseUrl = (env.DSB_ADMIN_API_URL ?? '').replace(/\/$/, '');
    const email = env.DSB_FORA_ADMIN_EMAIL ?? '';
    const password = env.DSB_FORA_ADMIN_PASSWORD ?? '';
    if (!baseUrl || !email || !password) {
        throw new Error(`Missing DSB_ADMIN_API_URL or DSB_FORA_ADMIN_EMAIL/PASSWORD for TEST_ENV=${env.TEST_ENV}`);
    }
    const { token } = await new ToworkAuthApi(baseUrl).loginWithEmail(email, password);
    const demoApi = new DemoTenantApi(baseUrl);
    const storeId = await demoApi.requireCampaignTestStore(token);
    const companies = await demoApi.listCompanies(token);
    const store = companies.find((item) => item.id === storeId);
    if (!store) {
        throw new Error(`Resolved campaign test store (${storeId}) not found in company list`);
    }
    return store.name;
}
