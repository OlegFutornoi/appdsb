import { getEnv } from '@config/env.js';

export function getRequiredApiUrl(): string {
    const apiUrl = getEnv().ADMIN_API_URL;
    if (!apiUrl) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${getEnv().TEST_ENV}`);
    }
    return apiUrl;
}

export function getRequiredContractorCreds(): { phone: string; otp: string } {
    const env = getEnv();
    if (!env.DS_CONTRACTOR_PHONE || !env.DS_CONTRACTOR_OTP) {
        throw new Error(`Missing DS_CONTRACTOR_PHONE or DS_CONTRACTOR_OTP in .env.${env.TEST_ENV}`);
    }
    return { phone: env.DS_CONTRACTOR_PHONE, otp: env.DS_CONTRACTOR_OTP };
}
