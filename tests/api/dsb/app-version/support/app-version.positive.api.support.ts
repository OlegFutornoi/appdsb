import { getEnv } from '@config/env.js';

export function requireContractorAuth(): { baseUrl: string; phone: string; otp: string } {
    const env = getEnv();
    const baseUrl = (env.DSB_ADMIN_API_URL ?? '').replace(/\/$/, '');
    const phone = env.DSB_CONTRACTOR_1_PHONE ?? '';
    const otp = env.DSB_CONTRACTOR_1_OTP ?? '';
    if (!baseUrl || !phone || !otp) {
        throw new Error(`Missing DSB_ADMIN_API_URL or DSB_CONTRACTOR_1_PHONE/OTP for TEST_ENV=${env.TEST_ENV}`);
    }
    return { baseUrl, phone, otp };
}

export const suiteState: { createdUidId: string | null; contractorToken: string; baseUrl: string } = {
    createdUidId: null,
    contractorToken: '',
    baseUrl: '',
};
