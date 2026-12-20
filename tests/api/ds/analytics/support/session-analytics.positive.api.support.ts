import { getEnv } from '@config/env.js';

export function requireAnalyticsApiEnv(): { apiUrl: string; phone: string; otp: string } {
    const env = getEnv();
    if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_PHONE || !env.DS_CONTRACTOR_OTP) {
        throw new Error(`Missing ADMIN_API_URL or DS_CONTRACTOR_PHONE/OTP for TEST_ENV=${env.TEST_ENV}`);
    }
    return {
        apiUrl: env.ADMIN_API_URL,
        phone: env.DS_CONTRACTOR_PHONE,
        otp: env.DS_CONTRACTOR_OTP,
    };
}

export function requireApiUrl(): string {
    const env = getEnv();
    if (!env.ADMIN_API_URL) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return env.ADMIN_API_URL;
}
