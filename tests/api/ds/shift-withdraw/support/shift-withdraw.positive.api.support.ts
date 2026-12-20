import { ShiftsApi } from '@shared/api/common/shiftsApi.js';

export function applyRequestContainsShift(requests: unknown[], contractorShiftId: string): boolean {
    const serialized = JSON.stringify(requests);
    return serialized.includes(contractorShiftId);
}

export async function executeBatchOrSingleWithdraw(
    shiftsApi: ShiftsApi,
    contractorToken: string,
    firstShiftId: string,
    secondShiftId: string
): Promise<{ firstStatus: string; secondStatus: string }> {
    const secondDetail = await shiftsApi.getContractorShiftDetail(contractorToken, secondShiftId);
    const applyRequestId = typeof secondDetail.apply_request === 'string' ? secondDetail.apply_request : undefined;

    if (applyRequestId) {
        const batchRes = await shiftsApi.withdrawApplyRequestRaw(contractorToken, {
            apply_request: applyRequestId,
            reason_id: 'Пакетна відмова AQA #23335',
        });
        if (!batchRes.ok) {
            throw new Error(`Batch withdraw failed (${batchRes.status})`);
        }
    } else {
        await shiftsApi.withdrawShiftAsContractor(contractorToken, secondShiftId, 'Відмова AQA #23335');
    }

    const firstAfter = await shiftsApi.getContractorShiftDetail(contractorToken, firstShiftId);
    const secondAfter = await shiftsApi.getContractorShiftDetail(contractorToken, secondShiftId);
    return { firstStatus: firstAfter.status, secondStatus: secondAfter.status };
}
