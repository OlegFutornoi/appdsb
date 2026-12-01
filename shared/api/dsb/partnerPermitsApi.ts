import { faker } from '@faker-js/faker';
import { HttpClient, maskSensitive, type HttpLogHook } from '@shared/api/httpClient.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import {
    partnerPermitListResponseSchema,
    partnerPermitSchema,
    partnerShiftEventResponseSchema,
    type PartnerPermit,
    type PartnerShiftEventResponse,
} from '@shared/api/dsb/schemas/partnerPermit.schema.js';
import { pollUntil } from '@shared/helpers/polling.js';

function safeErrorBody(data: unknown): string {
    return JSON.stringify(maskSensitive(data)).slice(0, 500);
}

export interface PartnerShiftBreakPayload {
    external_break_id: string;
    started_at: string;
    ended_at: string | null;
}

export interface PartnerShiftEventPayload {
    permit_id: string;
    external_shift_id: string;
    status: 'in_progress' | 'on_break' | 'completed' | 'deleted';
    started_at: string;
    ended_at: string | null;
    breaks: PartnerShiftBreakPayload[];
    worked_hours: string | null;
    updated_at: string;
}

/**
 * Partner ECC API client (`Authorization: ApiKey <prefix>.<secret>`)
 * for Location Work Permits and external barcode shift events.
 */
export class PartnerPermitsApi {
    private readonly client: HttpClient;
    private readonly authHeaders: Record<string, string>;

    constructor(apiUrl: string, apiKey: string, onLog?: HttpLogHook) {
        if (!apiUrl) {
            throw new Error('PartnerPermitsApi requires apiUrl');
        }
        if (!apiKey) {
            throw new Error('PartnerPermitsApi requires apiKey');
        }
        this.client = new HttpClient(apiUrl, { onLog });
        this.authHeaders = { Authorization: `ApiKey ${apiKey}` };
    }

    async listPermits(query?: {
        status?: string;
        destination_external_id?: string;
        limit?: number;
    }): Promise<PartnerPermit[]> {
        const res = await this.client.get<unknown>('/v1/partner/location-work-permits/', {
            headers: this.authHeaders,
            query,
        });
        if (!res.ok) {
            throw new Error(
                `GET /v1/partner/location-work-permits/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        const parsed = assertSchema(
            partnerPermitListResponseSchema,
            res.data,
            'GET /v1/partner/location-work-permits/'
        );
        return Array.isArray(parsed) ? parsed : parsed.results;
    }

    async getPermit(permitId: string): Promise<PartnerPermit> {
        const res = await this.client.get<unknown>(`/v1/partner/location-work-permits/${permitId}/`, {
            headers: this.authHeaders,
        });
        if (!res.ok) {
            throw new Error(
                `GET /v1/partner/location-work-permits/${permitId}/ failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(partnerPermitSchema, res.data, `GET /v1/partner/location-work-permits/${permitId}/`);
    }

    /**
     * Polls open permits until a permit matching the contractor/order/shift appears.
     */
    async waitForPermit(criteria: {
        contractorId?: string;
        contractorPhone?: string;
        orderId?: string;
        contractorShiftId?: string;
        destinationClientId?: string;
        timeoutMs?: number;
    }): Promise<PartnerPermit> {
        const normalizePhone = (p?: string) => (p ? p.replace(/\D/g, '') : '');
        const targetPhone = normalizePhone(criteria.contractorPhone);

        return pollUntil(
            async () => {
                const permits = await this.listPermits({ status: 'new', limit: 100 });
                const matched = permits.find((p) => {
                    if (p.status !== 'new') return false;
                    if (criteria.contractorShiftId) {
                        const hasShift = (p.shifts ?? []).some(
                            (s) =>
                                s.contractor_shift_id === criteria.contractorShiftId ||
                                s.id === criteria.contractorShiftId
                        );
                        if (hasShift) return true;
                    }
                    if (criteria.orderId && p.order_id === criteria.orderId) return true;
                    // Fallback to contractor+destination ONLY when orderId/contractorShiftId were not supplied
                    if (!criteria.orderId && !criteria.contractorShiftId) {
                        const permitContractorId =
                            p.contractor_id ?? (typeof p.contractor === 'string' ? p.contractor : p.contractor?.id);
                        const permitPhone =
                            typeof p.contractor === 'object' && p.contractor?.phone
                                ? normalizePhone(p.contractor.phone)
                                : '';
                        const matchesContractor =
                            (criteria.contractorId && permitContractorId === criteria.contractorId) ||
                            (targetPhone && permitPhone === targetPhone);
                        if (
                            matchesContractor &&
                            (!criteria.destinationClientId || p.destination_client_id === criteria.destinationClientId)
                        ) {
                            return true;
                        }
                    }
                    return false;
                });
                return matched ?? null;
            },
            {
                timeoutMs: criteria.timeoutMs ?? 20_000,
                intervalMs: 1500,
                description: `Partner permit (status=new) for order=${criteria.orderId ?? 'any'} shift=${criteria.contractorShiftId ?? 'any'}`,
            }
        );
    }

    async claimPermit(permitId: string): Promise<PartnerPermit> {
        const res = await this.client.patch<unknown>(
            `/v1/partner/location-work-permits/${permitId}/`,
            { status: 'pending' },
            { headers: this.authHeaders }
        );
        if (!res.ok) {
            throw new Error(
                `PATCH /v1/partner/location-work-permits/${permitId}/ (pending) failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            partnerPermitSchema,
            res.data,
            `PATCH /v1/partner/location-work-permits/${permitId}/ (pending)`
        );
    }

    async confirmPermit(permitId: string, transferCode?: string): Promise<PartnerPermit> {
        const code = transferCode || faker.string.numeric(13);
        const res = await this.client.patch<unknown>(
            `/v1/partner/location-work-permits/${permitId}/`,
            { status: 'confirmed', transfer_code: code },
            { headers: this.authHeaders }
        );
        if (!res.ok) {
            throw new Error(
                `PATCH /v1/partner/location-work-permits/${permitId}/ (confirmed) failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            partnerPermitSchema,
            res.data,
            `PATCH /v1/partner/location-work-permits/${permitId}/ (confirmed)`
        );
    }

    async sendShiftEvent(payload: PartnerShiftEventPayload): Promise<PartnerShiftEventResponse> {
        const res = await this.client.post<unknown>('/v1/partner/shift-events/', payload, {
            headers: this.authHeaders,
        });
        if (!res.ok) {
            throw new Error(
                `POST /v1/partner/shift-events/ (${payload.status}) failed (${res.status}): ${safeErrorBody(res.data)}`
            );
        }
        return assertSchema(
            partnerShiftEventResponseSchema,
            res.data,
            `POST /v1/partner/shift-events/ (${payload.status})`
        );
    }
}
