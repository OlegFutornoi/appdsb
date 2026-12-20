import { getEnv } from '@config/env.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';

export function getRequiredApiUrl(): string {
    const apiUrl = getEnv().ADMIN_API_URL;
    if (!apiUrl) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${getEnv().TEST_ENV}`);
    }
    return apiUrl;
}

export function getContractor1Creds(): { phone: string; otp: string } {
    const env = getEnv();
    if (!env.DS_CONTRACTOR_PHONE || !env.DS_CONTRACTOR_OTP) {
        throw new Error(`Missing DS_CONTRACTOR_PHONE or DS_CONTRACTOR_OTP in .env.${env.TEST_ENV}`);
    }
    return { phone: env.DS_CONTRACTOR_PHONE, otp: env.DS_CONTRACTOR_OTP };
}

export async function cleanupBypassedContractor(
    contractorsApi: ContractorsApi,
    wasCreated: boolean,
    phone: string
): Promise<void> {
    if (wasCreated) {
        await contractorsApi.deleteByPhoneIfExists(phone).catch(() => undefined);
    }
}
