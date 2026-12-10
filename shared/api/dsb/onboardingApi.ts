import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import type { AuthManager } from '@shared/api/authManager.js';
import { HttpClient, maskSensitive, type HttpLogHook, type HttpResponse } from '@shared/api/httpClient.js';
import {
    onboardingResponseSchema,
    portalFeaturesResponseSchema,
    type OnboardingResponse,
    type PortalFeaturesResponse,
} from '@shared/api/dsb/schemas/onboarding.schema.js';

export type OnboardingRoleEndpoint = 'contact-person' | 'supervisor';
export type OnboardingAuthActor = 'hr' | 'agent' | 'none' | 'invalid';

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

export class OnboardingApi {
    private readonly client: HttpClient;
    private readonly hrAuth: AuthManager;
    private readonly agentAuth: AuthManager;

    constructor(baseUrl?: string, onLog?: HttpLogHook) {
        const env = getEnv();
        const apiUrl = requireDefined(
            baseUrl || env.DSB_ADMIN_API_URL,
            `Missing DSB_ADMIN_API_URL for ${env.TEST_ENV}`
        );
        const authApi = new ToworkAuthApi(apiUrl, onLog);
        this.client = new HttpClient(apiUrl, { onLog });
        this.hrAuth = authApi.createHrAuthManager({
            phone: requireDefined(env.DSB_FORA_HR_PHONE, 'Missing DSB_FORA_HR_PHONE'),
            otp: requireDefined(env.DSB_FORA_HR_OTP, 'Missing DSB_FORA_HR_OTP'),
        });
        this.agentAuth = authApi.createRoleAuthManager('agent', {
            email: requireDefined(env.DSB_FORA_AGENT_EMAIL, 'Missing DSB_FORA_AGENT_EMAIL'),
            password: requireDefined(env.DSB_FORA_AGENT_PASSWORD, 'Missing DSB_FORA_AGENT_PASSWORD'),
        });
    }

    private async resolveHeaders(actor: OnboardingAuthActor): Promise<Record<string, string> | undefined> {
        if (actor === 'hr') return this.hrAuth.getAuthHeader();
        if (actor === 'agent') return this.agentAuth.getAuthHeader();
        if (actor === 'invalid') return { Authorization: 'Bearer invalid.jwt.token' };
        return undefined;
    }

    async getPortalFeatures(actor: OnboardingAuthActor = 'hr'): Promise<PortalFeaturesResponse> {
        const headers = await this.resolveHeaders(actor);
        const res = await this.client.get<unknown>('/v1/users/portal-features/', { headers });
        if (!res.ok) {
            throw new Error(`GET /v1/users/portal-features/ failed (${res.status}): ${safeErrorBody(res.data)}`);
        }
        return assertSchema(portalFeaturesResponseSchema, res.data, 'GET /v1/users/portal-features/');
    }

    async getContactPersonMeRaw(actor: OnboardingAuthActor = 'hr'): Promise<HttpResponse<Record<string, unknown>>> {
        const headers = await this.resolveHeaders(actor);
        return this.client.get<Record<string, unknown>>('/v1/users/contact-person/me/', { headers });
    }

    async getOnboardingRaw(
        roleEndpoint: OnboardingRoleEndpoint = 'contact-person',
        options?: { actor?: OnboardingAuthActor; query?: Record<string, string | number | boolean> }
    ): Promise<HttpResponse<unknown>> {
        const headers = await this.resolveHeaders(options?.actor ?? 'hr');
        return this.client.get<unknown>(`/v1/users/${roleEndpoint}/onboarding/`, {
            headers,
            query: options?.query,
        });
    }

    async getOnboarding(
        roleEndpoint: OnboardingRoleEndpoint = 'contact-person',
        query?: Record<string, string | number | boolean>
    ): Promise<OnboardingResponse> {
        const res = await this.getOnboardingRaw(roleEndpoint, { actor: 'hr', query });
        if (!res.ok) {
            throw new Error(
                `GET /v1/users/${roleEndpoint}/onboarding/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(onboardingResponseSchema, res.data, `GET /v1/users/${roleEndpoint}/onboarding/`);
    }

    async postOnboardingRaw(
        body: Record<string, unknown>,
        options?: {
            roleEndpoint?: OnboardingRoleEndpoint;
            actor?: OnboardingAuthActor;
            query?: Record<string, string | number | boolean>;
        }
    ): Promise<HttpResponse<unknown>> {
        const roleEndpoint = options?.roleEndpoint ?? 'contact-person';
        const headers = await this.resolveHeaders(options?.actor ?? 'hr');
        return this.client.post<unknown>(`/v1/users/${roleEndpoint}/onboarding/`, body, {
            headers,
            query: options?.query,
        });
    }

    async postOnboardingAction(
        action: 'start' | 'celebration_seen',
        extraBody?: Record<string, unknown>
    ): Promise<OnboardingResponse> {
        const res = await this.postOnboardingRaw(
            { action, ...extraBody },
            { roleEndpoint: 'contact-person', actor: 'hr' }
        );
        if (!res.ok) {
            throw new Error(
                `POST /v1/users/contact-person/onboarding/ (${action}) failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            onboardingResponseSchema,
            res.data,
            `POST /v1/users/contact-person/onboarding/ (${action})`
        );
    }
}
