import { getEnv } from '@config/env.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

export interface DualContractorContext {
    ordersApi: OrdersApi;
    invitesApi: InvitesApi;
    contractor1Token: string;
    contractor1Id: string;
    contractor2Token: string;
    contractor2Id: string;
    categoryId: string;
    categoryName: string;
}

export async function initDualDsInviteContext(cleanup: CleanupRegistry): Promise<DualContractorContext> {
    const env = getEnv();
    const apiUrl = env.ADMIN_API_URL;
    const phone1 = env.DS_CONTRACTOR_1_PHONE || env.DS_CONTRACTOR_PHONE;
    const otp1 = env.DS_CONTRACTOR_1_OTP || env.DS_CONTRACTOR_OTP || '0000';
    const phone2 = env.DS_CONTRACTOR_2_PHONE;
    const otp2 = env.DS_CONTRACTOR_2_OTP || '0000';
    if (!apiUrl || !phone1 || !phone2) {
        throw new Error(`Missing ADMIN_API_URL or DS_CONTRACTOR_{1,2}_PHONE for TEST_ENV=${env.TEST_ENV}`);
    }

    const contractorsApi = new ContractorsApi(apiUrl);
    const ordersApi = new OrdersApi(apiUrl);
    const invitesApi = new InvitesApi(apiUrl);

    const [session1, session2, categories] = await Promise.all([
        contractorsApi.ensureContractorSession(phone1, otp1, cleanup),
        contractorsApi.ensureContractorSession(phone2, otp2, cleanup),
        contractorsApi.getLeafCategories(),
    ]);
    const firstCategory = categories[0];
    if (!firstCategory) {
        throw new Error('No leaf categories returned from GET /v1/categories/categories/');
    }

    return {
        ordersApi,
        invitesApi,
        contractor1Token: session1.token,
        contractor1Id: session1.contractorId,
        contractor2Token: session2.token,
        contractor2Id: session2.contractorId,
        categoryId: firstCategory.id,
        categoryName: firstCategory.name,
    };
}
