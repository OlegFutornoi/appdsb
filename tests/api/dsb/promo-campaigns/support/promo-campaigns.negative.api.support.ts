import { getEnv } from '@config/env.js';

export function getBaseUrl(): string {
    const env = getEnv();
    const baseUrl = (env.DSB_ADMIN_API_URL ?? '').replace(/\/$/, '');
    if (!baseUrl) {
        throw new Error(`Missing DSB_ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return baseUrl;
}

export function getAdminCreds(): { email: string; password: string } {
    const env = getEnv();
    if (!env.DSB_FORA_ADMIN_EMAIL || !env.DSB_FORA_ADMIN_PASSWORD) {
        throw new Error(`Missing DSB_FORA_ADMIN_EMAIL/PASSWORD for TEST_ENV=${env.TEST_ENV}`);
    }
    return { email: env.DSB_FORA_ADMIN_EMAIL, password: env.DSB_FORA_ADMIN_PASSWORD };
}

import type { HttpResponse } from '@shared/api/httpClient.js';

export function trackUnexpectedCreatedId(res: HttpResponse<unknown>, createdIds?: string[]): void {
    if (!createdIds || (res.status !== 200 && res.status !== 201)) return;
    const data = res.data as { id?: unknown } | null;
    if (data && typeof data.id === 'string' && data.id.length > 0) {
        createdIds.push(data.id);
    }
}

export function getContractorCreds(): { phone: string; otp: string } {
    const env = getEnv();
    if (!env.DSB_CONTRACTOR_1_PHONE || !env.DSB_CONTRACTOR_1_OTP) {
        throw new Error(`Missing DSB_CONTRACTOR_1_PHONE/OTP for TEST_ENV=${env.TEST_ENV}`);
    }
    return { phone: env.DSB_CONTRACTOR_1_PHONE, otp: env.DSB_CONTRACTOR_1_OTP };
}
