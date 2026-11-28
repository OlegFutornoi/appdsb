import { getEnv } from '@config/env.js';
import { AuthManager } from '@shared/api/authManager.js';
import { HttpClient, type HttpLogHook } from '@shared/api/httpClient.js';
import {
    assertSchema,
    contractorProfileSchema,
    crmLoginResponseSchema,
    otpVerifyResponseSchema,
} from '@shared/api/schemas/core.schema.js';
import { pollUntil } from '@shared/helpers/polling.js';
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
        // Wrap request + verify together in pollUntil so parallel workers sharing a test phone
        // recover cleanly from both OTP rate-limit (429) and single-use OTP consumption races (400).
        return pollUntil(
            async () => {
                const reqRes = await this.client.post<unknown>('/v1/users/contractor/otp/request/', {
                    phone,
                    device_type: 'ios',
                });
                if (reqRes.status === 429) {
                    return null;
                }
                if (!reqRes.ok) {
                    throw new Error(`Contractor OTP request failed (${reqRes.status}) for ${phone}`);
                }

                const verifyRes = await this.client.post<unknown>('/v1/users/contractor/otp/verify/', { phone, otp });
                if (verifyRes.status === 400) {
                    return null;
                }
                if (!verifyRes.ok) {
                    throw new Error(`Contractor OTP verify failed (${verifyRes.status}) for ${phone}`);
                }
                const parsed = assertSchema(
                    otpVerifyResponseSchema,
                    verifyRes.data,
                    'POST /v1/users/contractor/otp/verify/'
                );
                const token = (parsed.access || parsed.token || parsed.access_token) as string;
                return { status: verifyRes.status, token, raw: parsed };
            },
            {
                timeoutMs: 25000,
                intervalMs: 2000,
                description: `Contractor OTP login for ${phone}`,
            }
        );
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
