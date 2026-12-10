import { getEnv } from '@config/env.js';
import { buildShiftSchedule, type ShiftTimingConfig } from '@config/shiftTestConfig.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { orderEntitySchema, requireDefined, type OrderEntity } from '@shared/api/common/schemas/order.schema.js';
import { hrShiftStatusResponseSchema, type HrShiftStatusResponse } from '@shared/api/common/schemas/shift.schema.js';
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

export interface ResetSupervisorResult {
    supervisorId: string;
    companyId: string;
    token: string;
    phone: string;
    otp: string;
}

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

export class OnboardingApi {
    private readonly client: HttpClient;
    private readonly authApi: ToworkAuthApi;
    private readonly hrAuth: AuthManager;
    private readonly agentAuth: AuthManager;
    private adminAuth: AuthManager | null = null;

    constructor(baseUrl?: string, onLog?: HttpLogHook) {
        const env = getEnv();
        const apiUrl = requireDefined(
            baseUrl || env.DSB_ADMIN_API_URL,
            `Missing DSB_ADMIN_API_URL for ${env.TEST_ENV}`
        );
        this.authApi = new ToworkAuthApi(apiUrl, onLog);
        this.client = new HttpClient(apiUrl, { onLog });
        this.hrAuth = this.authApi.createHrAuthManager({
            phone: requireDefined(env.DSB_FORA_HR_PHONE, 'Missing DSB_FORA_HR_PHONE'),
            otp: requireDefined(env.DSB_FORA_HR_OTP, 'Missing DSB_FORA_HR_OTP'),
        });
        this.agentAuth = this.authApi.createRoleAuthManager('agent', {
            email: requireDefined(env.DSB_FORA_AGENT_EMAIL, 'Missing DSB_FORA_AGENT_EMAIL'),
            password: requireDefined(env.DSB_FORA_AGENT_PASSWORD, 'Missing DSB_FORA_AGENT_PASSWORD'),
        });
    }

    private getAdminAuth(): AuthManager {
        if (!this.adminAuth) {
            const env = getEnv();
            this.adminAuth = this.authApi.createRoleAuthManager('agent', {
                email: requireDefined(env.DSB_FORA_ADMIN_EMAIL, 'Missing DSB_FORA_ADMIN_EMAIL'),
                password: requireDefined(env.DSB_FORA_ADMIN_PASSWORD, 'Missing DSB_FORA_ADMIN_PASSWORD'),
            });
        }
        return this.adminAuth;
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

    async getSupervisorMeRaw(supervisorToken: string): Promise<HttpResponse<Record<string, unknown>>> {
        return this.client.get<Record<string, unknown>>('/v1/users/supervisor/me/', {
            headers: { Authorization: `Bearer ${supervisorToken}` },
        });
    }

    async getOnboardingRaw(
        roleEndpoint: OnboardingRoleEndpoint = 'contact-person',
        options?: { actor?: OnboardingAuthActor; token?: string; query?: Record<string, string | number | boolean> }
    ): Promise<HttpResponse<unknown>> {
        const headers = options?.token
            ? { Authorization: `Bearer ${options.token}` }
            : await this.resolveHeaders(options?.actor ?? 'hr');
        return this.client.get<unknown>(`/v1/users/${roleEndpoint}/onboarding/`, {
            headers,
            query: options?.query,
        });
    }

    async getOnboarding(
        roleEndpoint: OnboardingRoleEndpoint = 'contact-person',
        query?: Record<string, string | number | boolean>,
        token?: string
    ): Promise<OnboardingResponse> {
        const res = await this.getOnboardingRaw(roleEndpoint, { actor: 'hr', token, query });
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
            token?: string;
            query?: Record<string, string | number | boolean>;
        }
    ): Promise<HttpResponse<unknown>> {
        const roleEndpoint = options?.roleEndpoint ?? 'contact-person';
        const headers = options?.token
            ? { Authorization: `Bearer ${options.token}` }
            : await this.resolveHeaders(options?.actor ?? 'hr');
        return this.client.post<unknown>(`/v1/users/${roleEndpoint}/onboarding/`, body, {
            headers,
            query: options?.query,
        });
    }

    async postOnboardingAction(
        action: 'start' | 'celebration_seen',
        extraBody?: Record<string, unknown>,
        options?: { roleEndpoint?: OnboardingRoleEndpoint; token?: string }
    ): Promise<OnboardingResponse> {
        const roleEndpoint = options?.roleEndpoint ?? 'contact-person';
        const res = await this.postOnboardingRaw(
            { action, ...extraBody },
            { roleEndpoint, actor: 'hr', token: options?.token }
        );
        if (!res.ok) {
            throw new Error(
                `POST /v1/users/${roleEndpoint}/onboarding/ (${action}) failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            onboardingResponseSchema,
            res.data,
            `POST /v1/users/${roleEndpoint}/onboarding/ (${action})`
        );
    }

    /**
     * Deletes and recreates the dedicated test supervisor (DSB_FORA_SUPERVISOR_PHONE) without OTP login.
     * Useful for teardown cleanup so onboarding resets to 0% without an unnecessary OTP request.
     */
    async resetSupervisor(): Promise<{ supervisorId: string; companyId: string; phone: string; otp: string }> {
        const env = getEnv();
        const phone = requireDefined(env.DSB_FORA_SUPERVISOR_PHONE, 'Missing DSB_FORA_SUPERVISOR_PHONE');
        const otp = env.DSB_FORA_SUPERVISOR_OTP || requireDefined(env.DSB_FORA_HR_OTP, 'Missing DSB_FORA_HR_OTP');
        const name = env.DSB_FORA_SUPERVISOR_NAME || 'AQA Supervisor';
        const email = env.DSB_FORA_SUPERVISOR_EMAIL || 'aqa_supervisor@example.com';

        const hrMe = await this.getContactPersonMeRaw('hr');
        if (!hrMe.ok) {
            throw new Error(`GET /v1/users/contact-person/me/ failed (${hrMe.status}): ${safeErrorBody(hrMe.data)}`);
        }
        const companyRaw = hrMe.data?.company;
        const companyId =
            typeof companyRaw === 'string'
                ? companyRaw
                : requireDefined(
                      (companyRaw as { id?: string } | undefined)?.id,
                      'Missing company.id on contact-person/me'
                  );

        const adminHeaders = await this.getAdminAuth().getAuthHeader();
        const listRes = await this.client.get<unknown>(`/v1/companies/company/${companyId}/contacts/`, {
            headers: adminHeaders,
            query: { limit: 100 },
        });
        if (!listRes.ok) {
            throw new Error(`GET company contacts failed (${listRes.status}): ${safeErrorBody(listRes.data)}`);
        }
        const contacts = Array.isArray(listRes.data)
            ? (listRes.data as Array<{ id?: string; phone?: string }>)
            : ((listRes.data as { results?: Array<{ id?: string; phone?: string }> })?.results ?? []);
        const targetDigits = phone.replace(/\D/g, '');
        for (const contact of contacts) {
            const contactDigits = (contact.phone ?? '').replace(/\D/g, '');
            if (contactDigits === targetDigits && contact.id) {
                const delRes = await this.client.delete<unknown>(
                    `/v1/companies/company/${companyId}/contacts/${contact.id}/`,
                    { headers: adminHeaders }
                );
                if (!delRes.ok && delRes.status !== 404) {
                    throw new Error(
                        `DELETE supervisor ${contact.id} failed (${delRes.status}): ${safeErrorBody(delRes.data)}`
                    );
                }
            }
        }

        const hrHeaders = await this.hrAuth.getAuthHeader();
        const createRes = await this.client.post<{ id?: string }>(
            '/v1/users/contact-person/supervisors/',
            { name, email, phone },
            { headers: hrHeaders }
        );
        if (!createRes.ok || !createRes.data?.id) {
            throw new Error(
                `POST /v1/users/contact-person/supervisors/ failed (${createRes.status}): ${safeErrorBody(createRes.data)}`
            );
        }

        return { supervisorId: createRes.data.id, companyId, phone, otp };
    }

    /**
     * Deletes, recreates, and logs in the dedicated test supervisor (DSB_FORA_SUPERVISOR_PHONE) so onboarding
     * state starts at a guaranteed 0% (started=false, celebration_seen=false, zero own orders).
     */
    async resetSupervisorAndLogin(): Promise<ResetSupervisorResult> {
        const sup = await this.resetSupervisor();
        const login = await this.authApi.loginHrWithOtp(sup.phone, sup.otp);
        return {
            ...sup,
            token: login.token,
        };
    }

    async confirmShiftAsSupervisor(
        supervisorToken: string,
        contractorShiftId: string,
        status: 'agreed' | 'compliance' = 'agreed',
        newTime?: string
    ): Promise<HrShiftStatusResponse> {
        const body: Record<string, unknown> = { status };
        if (newTime) body.new_time = newTime;
        const res = await this.client.post<unknown>(
            `/v1/users/supervisor/orders/contractor-shift/${contractorShiftId}/status/`,
            body,
            { headers: { Authorization: `Bearer ${supervisorToken}` } }
        );
        if (!res.ok) {
            throw new Error(
                `POST /v1/users/supervisor/orders/contractor-shift/${contractorShiftId}/status/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            hrShiftStatusResponseSchema,
            res.data,
            `POST /v1/users/supervisor/orders/contractor-shift/${contractorShiftId}/status/`
        );
    }

    async rateShiftAsSupervisorRaw(
        supervisorToken: string,
        contractorShiftId: string,
        controlRating: number,
        controlComment = ''
    ): Promise<HttpResponse<unknown>> {
        return this.client.post<unknown>(
            `/v1/users/supervisor/orders/contractor-shift/${contractorShiftId}/rate/`,
            { control_rating: controlRating, control_comment: controlComment },
            { headers: { Authorization: `Bearer ${supervisorToken}` } }
        );
    }

    async createOrderAsSupervisor(
        supervisorToken: string,
        companyId: string,
        options: {
            categoryId: string;
            categoryName: string;
            testId: string;
            hourlyRate?: string;
            timingOverrides?: Partial<ShiftTimingConfig>;
            extraOrderTime?: Array<{
                shift_period: [string, string];
                shifts: Array<{ start: string; end: string; amount: number }>;
                hourly_rate: string;
            }>;
        }
    ): Promise<{ order: OrderEntity; shiftId: string; schedule: ReturnType<typeof buildShiftSchedule> }> {
        const schedule = buildShiftSchedule(options.timingOverrides);
        const hourlyRate = options.hourlyRate ?? '200';
        const payload = {
            client: companyId,
            category: options.categoryId,
            name: options.categoryName,
            short_description: `AQATEST ${options.testId}`,
            job_responsibilities: 'AQATEST onboarding supervisor lifecycle verification',
            gender: 'any',
            age_from: 18,
            age_to: 60,
            hourly_rate: hourlyRate,
            is_open: true,
            order_time: [
                {
                    shift_period: schedule.shiftPeriod,
                    shifts: [{ start: schedule.startTime, end: schedule.endTime, amount: 1 }],
                    hourly_rate: hourlyRate,
                },
                ...(options.extraOrderTime ?? []),
            ],
        };
        const res = await this.client.post<unknown>('/v1/orders/external/', payload, {
            headers: { Authorization: `Bearer ${supervisorToken}` },
        });
        if (!res.ok) {
            throw new Error(
                `POST /v1/orders/external/ (supervisor) failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        const order = assertSchema(orderEntitySchema, res.data, 'POST /v1/orders/external/ (supervisor)');
        const shiftId = requireDefined(order.shifts?.[0]?.id, `Created supervisor order ${order.id} has no shifts`);
        return { order, shiftId, schedule };
    }

    async patchOpenShiftAsSupervisor(
        supervisorToken: string,
        contractorId: string,
        body: Record<string, unknown>
    ): Promise<HttpResponse<unknown>> {
        return this.client.patch<unknown>(`/v1/orders/open-shift/${contractorId}/open/`, body, {
            headers: { Authorization: `Bearer ${supervisorToken}` },
        });
    }
}
