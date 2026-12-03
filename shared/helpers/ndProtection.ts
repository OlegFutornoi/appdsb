import { getEnv } from '@config/env.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import type { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';

/**
 * Returns true if an order name or testId carries an explicit No-Delete marker (`[ND]` or `NO_DELETE`).
 */
export function hasNoDeleteMarker(text?: string | null): boolean {
    return /\[ND\]|\bNO_DELETE\b/i.test(text ?? '');
}

export interface NdProtectionResult {
    protectedIds: Set<string>;
    ndContractorId?: string;
    ndPhone?: string;
}

export function buildDsbAuthOverrides(): ApiAuthOverrides | undefined {
    const env = getEnv();
    if (!env.DSB_FORA_HR_PHONE || !env.DSB_FORA_HR_OTP || !env.DSB_FORA_AGENT_EMAIL || !env.DSB_FORA_AGENT_PASSWORD) {
        return undefined;
    }
    return {
        hr: { phone: env.DSB_FORA_HR_PHONE, otp: env.DSB_FORA_HR_OTP },
        agent: { email: env.DSB_FORA_AGENT_EMAIL, password: env.DSB_FORA_AGENT_PASSWORD },
    };
}

/**
 * Identifies orders that MUST NOT be deleted or archived during test cleanup:
 * 1. Any order whose name/testId carries `[ND]` or `NO_DELETE`.
 * 2. Any order linked (via CRM invite, mobile invite, or contractor shift) to `DSB_CONTRACTOR_ND_PHONE`.
 */
export async function findProtectedNdOrderIds(options: {
    apiUrl: string;
    ordersApi: OrdersApi;
    candidateOrderIds: string[];
    candidateNames?: Map<string, string>;
    authOverrides?: ApiAuthOverrides;
}): Promise<NdProtectionResult> {
    const protectedIds = new Set<string>();
    const env = getEnv();
    const ndPhone = env.DSB_CONTRACTOR_ND_PHONE?.trim() || undefined;
    const ndOtp = env.DSB_CONTRACTOR_ND_OTP?.trim() || undefined;

    for (const oid of options.candidateOrderIds) {
        if (hasNoDeleteMarker(options.candidateNames?.get(oid))) {
            protectedIds.add(oid);
        }
    }

    if (!ndPhone) {
        return { protectedIds };
    }

    let ndContractorId: string | undefined;
    const tenantsApi = new TenantsApi(options.apiUrl, undefined, options.authOverrides);
    const invitesApi = new InvitesApi(options.apiUrl, undefined, options.authOverrides);
    const shiftsApi = new ShiftsApi(options.apiUrl, undefined, options.authOverrides);

    try {
        const contractor = await tenantsApi.getContractorByPhoneAsAgent(ndPhone);
        ndContractorId = contractor.id;
    } catch (err) {
        console.warn(
            `[ND GUARD] Failed to resolve ND contractor "${ndPhone}":`,
            err instanceof Error ? err.message : String(err)
        );
    }

    let ndToken: string | undefined;
    if (ndOtp) {
        try {
            const authApi = new ToworkAuthApi(options.apiUrl);
            const auth = await authApi.loginContractorWithOtp(ndPhone, ndOtp);
            ndToken = auth.token;
            const mobileInvites = await invitesApi.listMobileInvites(ndToken);
            for (const inv of mobileInvites.results) {
                const detail = await invitesApi.getMobileInviteDetail(ndToken, inv.invite_id).catch(() => null);
                if (detail?.order?.id) {
                    protectedIds.add(detail.order.id);
                }
            }
        } catch (err) {
            console.warn(
                `[ND GUARD] Mobile invite lookup skipped for "${ndPhone}":`,
                err instanceof Error ? err.message : String(err)
            );
        }
    }

    const normalizedDigits = ndPhone.replace(/\D/g, '');
    for (const oid of options.candidateOrderIds) {
        if (protectedIds.has(oid)) continue;

        if (ndToken) {
            try {
                const myShifts = await shiftsApi.listMyShiftsForOrder(ndToken, oid);
                if (myShifts.length > 0) {
                    protectedIds.add(oid);
                    continue;
                }
            } catch (err) {
                console.warn(
                    `[ND GUARD] Shift lookup skipped for order ${oid}:`,
                    err instanceof Error ? err.message : String(err)
                );
            }
        }

        try {
            const detail = await options.ordersApi.getCrmOrderDetail(oid);
            if (hasNoDeleteMarker(detail.name)) {
                protectedIds.add(oid);
                continue;
            }
            const serialized = JSON.stringify(detail);
            if ((ndContractorId && serialized.includes(ndContractorId)) || serialized.includes(normalizedDigits)) {
                protectedIds.add(oid);
                continue;
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (!msg.includes('(404)')) {
                console.warn(`[ND GUARD] Order detail lookup skipped for ${oid}: ${msg}`);
            }
        }

        try {
            const crmInvites = await invitesApi.listOrderInvitesAsCrm(oid);
            const linkedToNd = crmInvites.some((inv) => {
                const serializedInv = JSON.stringify(inv);
                return (
                    (ndContractorId && serializedInv.includes(ndContractorId)) ||
                    serializedInv.includes(normalizedDigits)
                );
            });
            if (linkedToNd) {
                protectedIds.add(oid);
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (!msg.includes('(404)')) {
                console.warn(`[ND GUARD] CRM invite lookup skipped for ${oid}: ${msg}`);
            }
        }
    }

    return { protectedIds, ndContractorId, ndPhone };
}
