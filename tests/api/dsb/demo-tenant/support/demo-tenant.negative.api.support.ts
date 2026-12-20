import { getEnv } from '@config/env.js';

export function getDsbBaseUrl(): string {
    const env = getEnv();
    const baseUrl = env.DSB_ADMIN_API_URL || env.ADMIN_API_URL;
    if (!baseUrl) {
        throw new Error(`Missing DSB_ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return baseUrl.replace(/\/+$/, '');
}

export function requireForaCredentials(): {
    adminEmail: string;
    adminPassword: string;
    agentEmail: string;
    agentPassword: string;
    contractorPhone: string;
    contractorOtp: string;
} {
    const env = getEnv();
    if (
        !env.DSB_FORA_ADMIN_EMAIL ||
        !env.DSB_FORA_ADMIN_PASSWORD ||
        !env.DSB_FORA_AGENT_EMAIL ||
        !env.DSB_FORA_AGENT_PASSWORD ||
        !env.DSB_CONTRACTOR_1_PHONE ||
        !env.DSB_CONTRACTOR_1_OTP
    ) {
        throw new Error(
            'Missing DSB_FORA_ADMIN_*, DSB_FORA_AGENT_*, or DSB_CONTRACTOR_1_* in .env.<env> for cross-tenant isolation tests'
        );
    }
    return {
        adminEmail: env.DSB_FORA_ADMIN_EMAIL,
        adminPassword: env.DSB_FORA_ADMIN_PASSWORD,
        agentEmail: env.DSB_FORA_AGENT_EMAIL,
        agentPassword: env.DSB_FORA_AGENT_PASSWORD,
        contractorPhone: env.DSB_CONTRACTOR_1_PHONE,
        contractorOtp: env.DSB_CONTRACTOR_1_OTP,
    };
}

export function extractOrdersClientIds(data: unknown): string[] {
    const rows = Array.isArray(data)
        ? data
        : ((data as { results?: Array<{ client?: { id?: string } }> } | null)?.results ?? []);
    return rows.map((r) => (r as { client?: { id?: string } }).client?.id).filter((id): id is string => Boolean(id));
}
