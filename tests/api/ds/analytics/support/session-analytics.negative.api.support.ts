import crypto from 'node:crypto';
import { getEnv } from '@config/env.js';
import { AnalyticsApi } from '@shared/api/ds/analyticsApi.js';

export function requireApiUrl(): string {
    const env = getEnv();
    if (!env.ADMIN_API_URL) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return env.ADMIN_API_URL;
}

export async function sendOne(
    analyticsApi: AnalyticsApi,
    throttledInstallId: `${string}-${string}-${string}-${string}-${string}`,
    sessionId: `${string}-${string}-${string}-${string}-${string}`,
    now: string
): Promise<{ status: number; data: unknown }> {
    const res = await analyticsApi.probeRaw(
        {
            'X-Install-ID': throttledInstallId,
            'X-Session-ID': sessionId,
            'X-OS-Type': 'ios',
            'X-App-Version': '1.7.8',
        },
        {
            events: [
                {
                    table: 'session_action',
                    session_id: sessionId,
                    action_id: crypto.randomUUID(),
                    date: now,
                    type: 'click_search_tab',
                    flags: 2,
                },
            ],
        }
    );
    return { status: res.status, data: res.data };
}
