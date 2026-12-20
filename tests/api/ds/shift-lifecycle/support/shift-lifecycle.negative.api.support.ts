import { getEnv } from '@config/env.js';

export function requireEnvVars(): { apiUrl: string; phone: string; otp: string; envName: string } {
    const env = getEnv();
    // Dedicated Contractor 3 phone avoids parallel worker collision with [API-SHIFT-001] (Contractor 2)
    if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_1_PHONE || !env.DS_CONTRACTOR_1_OTP) {
        throw new Error(`Missing ADMIN_API_URL, DS_CONTRACTOR_1_PHONE, or DS_CONTRACTOR_1_OTP for ${env.TEST_ENV}`);
    }
    return {
        apiUrl: env.ADMIN_API_URL,
        phone: env.DS_CONTRACTOR_1_PHONE,
        otp: env.DS_CONTRACTOR_1_OTP,
        envName: env.TEST_ENV,
    };
}
