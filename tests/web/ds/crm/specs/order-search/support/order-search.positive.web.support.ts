import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined, type CrmOrderDetail } from '@shared/api/common/schemas/order.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

export function extractClientName(client: CrmOrderDetail['client']): string {
    if (!client || typeof client === 'string') return '';
    return (client.name ?? '').trim();
}

export function extractAddressFragment(order: CrmOrderDetail): string {
    for (const addr of order.addresses ?? []) {
        const street = (addr.street ?? '').trim();
        if (street.length >= 4) return street.slice(0, 10);
        const city = (addr.city ?? '').trim();
        if (city.length >= 3) return city.slice(0, 10);
    }
    return '';
}

export function getCurrentMonthCustomRange(): {
    startIso: string;
    endIso: string;
    expectedChip: string;
} {
    const now = new Date();
    const yyyy = String(now.getFullYear());
    const yy = yyyy.slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    return {
        startIso: `${yyyy}-${mm}-10`,
        endIso: `${yyyy}-${mm}-15`,
        expectedChip: `10.${mm}.${yy} - 15.${mm}.${yy}`,
    };
}

export function getKyivTodayIso(): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
}

export function pickDatePresetsForOrderEnd(orderEndDateIso: string): {
    matchingPreset: 'Сьогодні' | 'Завтра';
    excludingPreset: 'Сьогодні' | 'Завтра';
} {
    const todayKyiv = getKyivTodayIso();
    return orderEndDateIso === todayKyiv
        ? { matchingPreset: 'Сьогодні', excludingPreset: 'Завтра' }
        : { matchingPreset: 'Завтра', excludingPreset: 'Сьогодні' };
}

export function extractCategoryId(order: CrmOrderDetail): string {
    if (typeof order.category === 'string') return order.category;
    return requireDefined(order.category?.id, `Order ${order.id} missing category id`);
}

export async function seedOrderForStatusFilter(
    ordersApi: OrdersApi,
    categoryId: string,
    uid: string,
    cleanup: CleanupRegistry,
    name: string
) {
    const { order } = await ordersApi.createVacancyAsHr({
        categoryId,
        categoryName: name,
        testId: `CRM-ORDERSEARCH-003-${uid}`,
        extraPayloadFields: { name, is_open: true },
    });
    cleanup.register(`cleanup seeded order ${order.id}`, async () => {
        await ordersApi.cleanupOrderAsCrm(order.id);
    });
    await ordersApi.changeOrderStatusAsCrm(order.id, 'active');
    return order;
}

export async function seedOrderForDateFilter(
    ordersApi: OrdersApi,
    categoryId: string,
    uid: string,
    cleanup: CleanupRegistry,
    name: string
) {
    const { order } = await ordersApi.createVacancyAsHr({
        categoryId,
        categoryName: name,
        testId: `CRM-ORDERSEARCH-006-${uid}`,
        timingOverrides: { startOffsetMinutes: 15, durationHours: 1 },
        extraPayloadFields: { name, is_open: true },
    });
    cleanup.register(`cleanup seeded order ${order.id}`, async () => {
        await ordersApi.cleanupOrderAsCrm(order.id);
    });
    await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
    return order;
}
