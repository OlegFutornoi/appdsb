import { getEnv } from '@config/env.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';

export function getContractor1Phone(): string {
    const env = getEnv();
    if (!env.DS_CONTRACTOR_PHONE) {
        throw new Error(`Missing DS_CONTRACTOR_PHONE in .env.${env.TEST_ENV}`);
    }
    return env.DS_CONTRACTOR_PHONE;
}

export async function cleanupIfAccidentallyCreated(
    contractorsApi: ContractorsApi,
    resOk: boolean,
    body: Record<string, unknown>
): Promise<void> {
    if (!resOk || typeof body.phone !== 'string') {
        return;
    }
    const digits = body.phone.replace(/\D/g, '');
    const reservedDigits = getEnv().DS_CONTRACTOR_PHONE?.replace(/\D/g, '');
    if (reservedDigits && digits === reservedDigits) {
        return;
    }
    try {
        await contractorsApi.deleteByPhoneIfExists(body.phone);
    } catch (error) {
        console.warn(`[API-REG] Failed cleanup for accidental contractor ***${digits.slice(-4)}:`, error);
    }
}
