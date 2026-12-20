import { expect } from '@playwright/test';
import { type CrmApplyRequestGroup, type CrmApplyRequestShift } from '@shared/api/common/schemas/shift.schema.js';

export function futureDateStr(daysAhead: number): string {
    return new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);
}

export function findGroupByOrderId(groups: CrmApplyRequestGroup[], orderId: string): CrmApplyRequestGroup | undefined {
    return groups.find((g) => g.order.id === orderId);
}

export function assertWithdrawnAtKeyAbsent(shifts: CrmApplyRequestShift[], context: string): void {
    for (const shift of shifts) {
        expect(
            Object.prototype.hasOwnProperty.call(shift, 'withdrawn_at'),
            `${context}: withdrawn_at must be absent`
        ).toBe(false);
    }
}
