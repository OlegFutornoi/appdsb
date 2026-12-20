import { getEnv } from '@config/env.js';

export function requireApplyAnalyticsEnv(): { apiUrl: string; phone: string; otp: string } {
    const env = getEnv();
    if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_2_PHONE || !env.DS_CONTRACTOR_2_OTP) {
        throw new Error(`Missing ADMIN_API_URL, DS_CONTRACTOR_2_PHONE, or DS_CONTRACTOR_2_OTP for ${env.TEST_ENV}`);
    }
    return {
        apiUrl: env.ADMIN_API_URL,
        phone: env.DS_CONTRACTOR_2_PHONE,
        otp: env.DS_CONTRACTOR_2_OTP,
    };
}

export function getFutureDateStr(daysAhead: number): string {
    const dt = new Date(Date.now() + daysAhead * 86_400_000);
    return dt.toISOString().slice(0, 10);
}
