import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

export function serializeBody(data: unknown): string {
    return typeof data === 'string' ? data : JSON.stringify(data);
}

export async function verifyCrossContractorBolaIfConfigured(
    contractorsApi: ContractorsApi,
    shiftsApi: ShiftsApi,
    cleanup: CleanupRegistry,
    contractorShiftId: string,
    phone?: string,
    otp?: string
): Promise<void> {
    if (!phone || !otp) return;
    const { token } = await contractorsApi.ensureContractorSession(phone, otp, cleanup);
    const bolaRes = await shiftsApi.withdrawShiftRaw(token, contractorShiftId, { reason_id: 'BOLA attempt' });
    if (![403, 404].includes(bolaRes.status)) {
        throw new Error(`Cross-contractor withdraw must be denied with 403/404, got ${bolaRes.status}`);
    }
    assertNoServerInfoLeak(serializeBody(bolaRes.data));
}
