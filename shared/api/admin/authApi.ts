import { getEnv } from '@config/env.js';
import { AuthManager } from '../authManager.js';
import { HttpClient, type HttpLogHook } from '../httpClient.js';
import {
    assertSchema,
    contractorProfileSchema,
    crmLoginResponseSchema,
    otpVerifyResponseSchema,
} from '../schemas/core.schema.js';
import type { z } from 'zod';

export type LoginResponse = z.infer<typeof crmLoginResponseSchema>;
export type ContractorProfile = z.infer<typeof contractorProfileSchema>;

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
        const parsed = assertSchema(crmLoginResponseSchema, res.data, 'POST /v1/users/login/');
        const token = (parsed.access || parsed.token || parsed.access_token) as string;
        return { status: res.status, token, raw: parsed };
    }

    async loginContractorWithOtp(
        phone: string,
        otp: string
    ): Promise<{ status: number; token: string; raw: z.infer<typeof otpVerifyResponseSchema> }> {
        const reqRes = await this.client.post<unknown>('/v1/users/contractor/otp/request/', {
            phone,
            device_type: 'ios',
        });
        // Parallel workers sharing a test phone may hit OTP rate-limit (429) because an OTP was just requested;
        // proceed directly to /otp/verify/ in that case.
        if (!reqRes.ok && reqRes.status !== 429) {
            throw new Error(`Contractor OTP request failed (${reqRes.status}) for ${phone}`);
        }

        const verifyRes = await this.client.post<unknown>('/v1/users/contractor/otp/verify/', { phone, otp });
        if (!verifyRes.ok) {
            throw new Error(`Contractor OTP verify failed (${verifyRes.status}) for ${phone}`);
        }
        const parsed = assertSchema(otpVerifyResponseSchema, verifyRes.data, 'POST /v1/users/contractor/otp/verify/');
        const token = (parsed.access || parsed.token || parsed.access_token) as string;
        return { status: verifyRes.status, token, raw: parsed };
    }

    async getContractorProfile(token: string): Promise<ContractorProfile> {
        const res = await this.client.get<unknown>('/v1/users/contractor/me/', {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
            throw new Error(`GET /v1/users/contractor/me/ failed (${res.status})`);
        }
        return assertSchema(contractorProfileSchema, res.data, 'GET /v1/users/contractor/me/');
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
