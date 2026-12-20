import { requireDsbShiftApiEnv } from '@config/env.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';

export function computeFutureKyivDate(daysAhead: number): string {
    const target = new Date(Date.now() + daysAhead * 86_400_000);
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(target);
    const year = parts.find((p) => p.type === 'year')?.value ?? '';
    const month = parts.find((p) => p.type === 'month')?.value ?? '';
    const day = parts.find((p) => p.type === 'day')?.value ?? '';
    return `${year}-${month}-${day}`;
}

export async function initDsbInviteContext(slot: 1 | 2 = 1) {
    const dsbEnv = requireDsbShiftApiEnv(slot);
    const authOverrides: ApiAuthOverrides = {
        hr: { phone: dsbEnv.hrPhone, otp: dsbEnv.hrOtp },
        agent: { email: dsbEnv.agentEmail, password: dsbEnv.agentPassword },
    };
    const authApi = new ToworkAuthApi(dsbEnv.apiUrl);
    const tenantsApi = new TenantsApi(dsbEnv.apiUrl, undefined, authOverrides);
    const ordersApi = new OrdersApi(dsbEnv.apiUrl, undefined, authOverrides);
    const invitesApi = new InvitesApi(dsbEnv.apiUrl, undefined, authOverrides);

    const [contractorAuth, hrProfile, contractorCrm] = await Promise.all([
        authApi.loginContractorWithOtp(dsbEnv.contractorPhone, dsbEnv.contractorOtp),
        ordersApi.getHrProfile(),
        tenantsApi.getContractorByPhoneAsAgent(dsbEnv.contractorPhone),
    ]);
    const matchedCategories = await tenantsApi.resolveStoreMatchingCategories(
        contractorCrm.categories,
        hrProfile.company.id
    );
    const pickedCategory = matchedCategories[0];
    if (!pickedCategory) {
        throw new Error('No matching store category found for DSB contractor');
    }

    return {
        dsbEnv,
        ordersApi,
        invitesApi,
        contractorToken: contractorAuth.token,
        contractorId: contractorCrm.id,
        pickedCategory,
    };
}
