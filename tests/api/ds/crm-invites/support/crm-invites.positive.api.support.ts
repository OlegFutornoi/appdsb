import { getEnv } from '@config/env.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

export interface DsInviteApiContext {
    ordersApi: OrdersApi;
    invitesApi: InvitesApi;
    shiftsApi: ShiftsApi;
    contractorToken: string;
    contractorId: string;
    categoryId: string;
    categoryName: string;
}

export async function initDsInviteContext(cleanup: CleanupRegistry): Promise<DsInviteApiContext> {
    const env = getEnv();
    const apiUrl = env.ADMIN_API_URL;
    const phone = env.DS_CONTRACTOR_1_PHONE || env.DS_CONTRACTOR_PHONE;
    const otp = env.DS_CONTRACTOR_1_OTP || env.DS_CONTRACTOR_OTP || '0000';
    if (!apiUrl || !phone) {
        throw new Error(`Missing ADMIN_API_URL or DS_CONTRACTOR_1_PHONE for TEST_ENV=${env.TEST_ENV}`);
    }

    const contractorsApi = new ContractorsApi(apiUrl);
    const ordersApi = new OrdersApi(apiUrl);
    const invitesApi = new InvitesApi(apiUrl);
    const shiftsApi = new ShiftsApi(apiUrl);

    const session = await contractorsApi.ensureContractorSession(phone, otp, cleanup);
    const categories = await contractorsApi.getLeafCategories();
    const firstCategory = categories[0];
    if (!firstCategory) {
        throw new Error('No leaf categories returned from GET /v1/categories/categories/');
    }

    return {
        ordersApi,
        invitesApi,
        shiftsApi,
        contractorToken: session.token,
        contractorId: session.contractorId,
        categoryId: firstCategory.id,
        categoryName: firstCategory.name,
    };
}
