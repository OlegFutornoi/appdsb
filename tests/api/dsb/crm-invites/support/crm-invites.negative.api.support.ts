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

export async function initDualContractorInviteContext() {
    const slot1Env = requireDsbShiftApiEnv(1);
    const slot2Env = requireDsbShiftApiEnv(2);
    const authOverrides: ApiAuthOverrides = {
        hr: { phone: slot1Env.hrPhone, otp: slot1Env.hrOtp },
        agent: { email: slot1Env.agentEmail, password: slot1Env.agentPassword },
    };
    const authApi = new ToworkAuthApi(slot1Env.apiUrl);
    const tenantsApi = new TenantsApi(slot1Env.apiUrl, undefined, authOverrides);
    const ordersApi = new OrdersApi(slot1Env.apiUrl, undefined, authOverrides);
    const invitesApi = new InvitesApi(slot1Env.apiUrl, undefined, authOverrides);

    const [contractor1Auth, contractor2Auth, hrProfile, contractor1Crm] = await Promise.all([
        authApi.loginContractorWithOtp(slot1Env.contractorPhone, slot1Env.contractorOtp),
        authApi.loginContractorWithOtp(slot2Env.contractorPhone, slot2Env.contractorOtp),
        ordersApi.getHrProfile(),
        tenantsApi.getContractorByPhoneAsAgent(slot1Env.contractorPhone),
    ]);

    const matchedCategories = await tenantsApi.resolveStoreMatchingCategories(
        contractor1Crm.categories,
        hrProfile.company.id
    );
    const pickedCategory = matchedCategories[0];
    if (!pickedCategory) {
        throw new Error('No matching store category found for DSB contractor slot 1');
    }

    return {
        ordersApi,
        invitesApi,
        contractor1Token: contractor1Auth.token,
        contractor2Token: contractor2Auth.token,
        contractor1Id: contractor1Crm.id,
        pickedCategory,
    };
}
