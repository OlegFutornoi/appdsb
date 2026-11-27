import { z } from 'zod';
import { getEnv } from '../../../config/env.js';
import { AuthManager } from '../authManager.js';
import { HttpClient, type HttpLogHook } from '../httpClient.js';

const loginResponseSchema = z
    .looseObject({
        access: z.string().min(1).optional(),
        token: z.string().min(1).optional(),
        access_token: z.string().min(1).optional(),
        refresh: z.string().optional(),
    })
    .refine((d) => Boolean(d.access || d.token || d.access_token), {
        message: 'Login response did not contain access / token / access_token',
    });

export type LoginResponse = z.infer<typeof loginResponseSchema>;

export class ToworkAuthApi {
    private readonly client: HttpClient;

    constructor(baseUrl?: string, onLog?: HttpLogHook) {
        const apiUrl = baseUrl || getEnv().ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error('Missing ADMIN_API_URL in .env.<env>');
        }
        this.client = new HttpClient(apiUrl, { onLog });
    }

    async loginWithEmail(
        email: string,
        password: string
    ): Promise<{ status: number; token: string; raw: LoginResponse }> {
        const res = await this.client.post<unknown>('/v1/users/login/', { email, password });
        if (!res.ok) {
            throw new Error(`CRM login failed (${res.status}) for ${email}`);
        }
        const parsed = loginResponseSchema.parse(res.data);
        const token = (parsed.access || parsed.token || parsed.access_token) as string;
        return { status: res.status, token, raw: parsed };
    }

    createRoleAuthManager(role: 'agent' | 'supervisor' | 'sales'): AuthManager {
        const env = getEnv();
        const creds = {
            agent: { email: env.CRM_AGENT_EMAIL, password: env.CRM_AGENT_PASSWORD },
            supervisor: { email: env.CRM_SUPERVISOR_EMAIL, password: env.CRM_SUPERVISOR_PASSWORD },
            sales: { email: env.CRM_SALES_EMAIL, password: env.CRM_SALES_PASSWORD },
        }[role];

        if (!creds.email || !creds.password) {
            throw new Error(`Missing credentials for role "${role}" in .env.${env.TEST_ENV}`);
        }

        const email = creds.email;
        const password = creds.password;
        return new AuthManager(async () => {
            const { token } = await this.loginWithEmail(email, password);
            return token;
        });
    }
}
