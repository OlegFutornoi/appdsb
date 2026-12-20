import { getEnv } from '@config/env.js';
import { DjangoAdminApi, type DjangoProductEventRow } from '@shared/api/common/djangoAdminApi.js';
import { type ProductEventClientName } from '@shared/api/ds/schemas/analyticsCatalog.js';
import { pollUntil } from '@shared/helpers/polling.js';

export function requireApiUrl(): string {
    const env = getEnv();
    if (!env.ADMIN_API_URL) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return env.ADMIN_API_URL;
}

export function requireContractorAuthEnv(): { apiUrl: string; phone: string; otp: string } {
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

export async function pollProductEvents(
    djangoAdmin: DjangoAdminApi,
    installId: string,
    expectedEvents: readonly ProductEventClientName[]
): Promise<DjangoProductEventRow[]> {
    return pollUntil<DjangoProductEventRow[]>(
        async () => {
            const rows = await djangoAdmin.listProductEventsByInstallId(installId);
            const names = new Set(rows.map((r) => r.eventName));
            const allPresent = expectedEvents.every((name) => names.has(name));
            return allPresent ? rows : null;
        },
        {
            timeoutMs: 25_000,
            intervalMs: 1500,
            description: `analytics_productevent rows [${expectedEvents.join(', ')}] for install_id=${installId}`,
        }
    );
}
