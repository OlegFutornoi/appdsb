import fs from 'node:fs';
import path from 'node:path';
import { getEnv } from '@config/env.js';
import { AuthManager } from '@shared/api/authManager.js';
import { HttpClient, type HttpLogHook } from '@shared/api/httpClient.js';
import {
    assertSchema,
    contractorProfileSchema,
    crmLoginResponseSchema,
    hrOtpRequestResponseSchema,
    otpVerifyResponseSchema,
} from '@shared/api/common/schemas/core.schema.js';
import { pollUntil } from '@shared/helpers/polling.js';
import type { z } from 'zod';

const hrAuthManagers = new Map<string, AuthManager>();
const HR_TOKEN_CACHE_PATH = path.resolve(process.cwd(), 'logs', '.hr-token-cache.json');
const HR_TOKEN_TTL_MS = 10 * 60 * 1000;

function readCachedHrToken(cacheKey: string): string | null {
    if (!fs.existsSync(HR_TOKEN_CACHE_PATH)) return null;
    try {
        const parsed = JSON.parse(fs.readFileSync(HR_TOKEN_CACHE_PATH, 'utf8')) as Record<
            string,
            { token: string; expiresAt: number }
        >;
        const entry = parsed[cacheKey];
        if (entry && entry.expiresAt > Date.now() && entry.token) {
            return entry.token;
        }
    } catch (err) {
        console.warn('[authApi] Ignoring corrupted HR token cache:', err instanceof Error ? err.message : String(err));
    }
    return null;
}

function writeCachedHrToken(cacheKey: string, token: string): void {
    try {
        fs.mkdirSync(path.dirname(HR_TOKEN_CACHE_PATH), { recursive: true });
        let data: Record<string, { token: string; expiresAt: number }> = {};
        if (fs.existsSync(HR_TOKEN_CACHE_PATH)) {
            try {
                data = JSON.parse(fs.readFileSync(HR_TOKEN_CACHE_PATH, 'utf8')) as typeof data;
            } catch {
                data = {};
            }
        }
        data[cacheKey] = { token, expiresAt: Date.now() + HR_TOKEN_TTL_MS };
        const tmp = `${HR_TOKEN_CACHE_PATH}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(data), { encoding: 'utf8', mode: 0o600 });
        fs.renameSync(tmp, HR_TOKEN_CACHE_PATH);
    } catch (err) {
        console.warn(
            '[authApi] Non-fatal HR token cache write failure:',
            err instanceof Error ? err.message : String(err)
        );
    }
}

export type LoginResponse = z.infer<typeof crmLoginResponseSchema>;
export type ContractorProfile = z.infer<typeof contractorProfileSchema>;

export interface HrAuthCredentials {
    phone: string;
    otp: string;
}

export interface EmailAuthCredentials {
    email: string;
    password: string;
}

export interface ApiAuthOverrides {
    hr?: HrAuthCredentials;
    agent?: EmailAuthCredentials;
}

export class ToworkAuthApi {
    private readonly apiUrl: string;
    private readonly client: HttpClient;

    constructor(baseUrl?: string, onLog?: HttpLogHook) {
        const apiUrl = baseUrl || getEnv().ADMIN_API_URL;
        if (!apiUrl) {
            throw new Error('Missing ADMIN_API_URL in .env.<env>');
        }
        this.apiUrl = apiUrl;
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

    async loginHrWithOtp(
        phone: string,
        otp: string
    ): Promise<{ status: number; token: string; companyId: string; raw: z.infer<typeof otpVerifyResponseSchema> }> {
        return pollUntil(
            async () => {
                const reqRes = await this.client.post<Record<string, unknown>>(
                    '/v1/users/contact-person/otp/request/',
                    { phone, device_type: 'ios' }
                );
                if (reqRes.status === 429) {
                    return null;
                }
                if (!reqRes.ok) {
                    throw new Error(`HR OTP request failed (${reqRes.status}) for ${phone}`);
                }
                const parsedReq = assertSchema(
                    hrOtpRequestResponseSchema,
                    reqRes.data,
                    'POST /v1/users/contact-person/otp/request/'
                );
                const companyId = parsedReq.company_id;

                const verifyRes = await this.client.post<unknown>('/v1/users/contact-person/otp/verify/', {
                    phone,
                    otp,
                    company_id: companyId,
                });
                if (verifyRes.status === 400) {
                    return null;
                }
                if (!verifyRes.ok) {
                    throw new Error(`HR OTP verify failed (${verifyRes.status}) for ${phone}`);
                }
                const parsed = assertSchema(
                    otpVerifyResponseSchema,
                    verifyRes.data,
                    'POST /v1/users/contact-person/otp/verify/'
                );
                const token = (parsed.access || parsed.token || parsed.access_token) as string;
                return { status: verifyRes.status, token, companyId, raw: parsed };
            },
            {
                timeoutMs: 25000,
                intervalMs: 2000,
                description: `HR OTP login for ${phone}`,
            }
        );
    }

    createHrAuthManager(credentials?: HrAuthCredentials): AuthManager {
        const env = getEnv();
        const phone = credentials?.phone ?? env.HR_PHONE;
        const otp = credentials?.otp ?? env.HR_OTP;
        if (!phone || !otp) {
            throw new Error(`Missing HR_PHONE or HR_OTP in .env.${env.TEST_ENV}`);
        }
        const cacheKey = `${this.apiUrl}:${phone}`;

        const existing = hrAuthManagers.get(cacheKey);
        if (existing) {
            return existing;
        }

        const initialToken = readCachedHrToken(cacheKey) ?? undefined;
        const manager = new AuthManager(async () => {
            const { token } = await this.loginHrWithOtp(phone, otp);
            writeCachedHrToken(cacheKey, token);
            return token;
        }, initialToken);
        hrAuthManagers.set(cacheKey, manager);
        return manager;
    }

    createRoleAuthManager(role: 'agent' | 'supervisor' | 'sales', credentials?: EmailAuthCredentials): AuthManager {
        const env = getEnv();
        const creds =
            credentials ??
            {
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
