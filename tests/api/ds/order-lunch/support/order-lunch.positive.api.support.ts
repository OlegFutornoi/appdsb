import { type ExplicitShiftSchedule } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { getKyivDateOffset } from '@shared/helpers/feedCalendarCases.js';

export async function resolveTestCategory(contractorsApi: ContractorsApi): Promise<{ id: string; name: string }> {
    const categories = await contractorsApi.getLeafCategories();
    const first = requireDefined(categories[0], 'Expected at least 1 leaf category for order-lunch tests');
    return { id: first.id, name: first.name };
}

export function buildPinnedSchedule(dayOffset: number): ExplicitShiftSchedule {
    return {
        dateStr: getKyivDateOffset(dayOffset),
        startTime: '10:00',
        endTime: '14:00',
    };
}
