import { getEnv } from '@config/env.js';

export function getDsbBaseAndAdmin(): { baseUrl: string; email: string; password: string } {
    const env = getEnv();
    const baseUrl = (env.DSB_ADMIN_API_URL ?? '').replace(/\/$/, '');
    const email = env.DSB_FORA_ADMIN_EMAIL ?? '';
    const password = env.DSB_FORA_ADMIN_PASSWORD ?? '';
    if (!baseUrl || !email || !password) {
        throw new Error(`Missing DSB_ADMIN_API_URL or DSB_FORA_ADMIN_EMAIL/PASSWORD for TEST_ENV=${env.TEST_ENV}`);
    }
    return { baseUrl, email, password };
}

export function extractOpenFeedItems(data: unknown): Array<{ id: string }> {
    if (Array.isArray(data)) return data as Array<{ id: string }>;
    const obj = data as { results?: Array<{ id: string }> } | null;
    return obj?.results ?? [];
}

export const suiteState: { createdId: string | null; adminToken: string } = { createdId: null, adminToken: '' };
