import { expect } from '@playwright/test';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined, type CrmOrderDetail } from '@shared/api/common/schemas/order.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

export function offsetIsoDate(daysOffset: number): string {
    return new Date(Date.now() + daysOffset * 86_400_000).toISOString().slice(0, 10);
}

export function extractClientName(client: CrmOrderDetail['client']): string {
    if (!client || typeof client === 'string') return '';
    return (client.name ?? '').trim();
}

export function buildOrderSearchHaystack(order: CrmOrderDetail): string {
    const parts: string[] = [order.name, order.form_number, extractClientName(order.client)];
    const displayCompany = (order as Record<string, unknown>).order_display_company_name;
    if (typeof displayCompany === 'string') {
        parts.push(displayCompany);
    }
    for (const addr of order.addresses ?? []) {
        if (addr.city) parts.push(addr.city);
        if (addr.street) parts.push(addr.street);
        if (addr.house_number) parts.push(addr.house_number);
    }
    return parts.join(' ').toLowerCase();
}

export function buildMultiWordQuery(order: CrmOrderDetail): string {
    const nameWords = order.name.trim().split(/\s+/).filter(Boolean);
    if (nameWords.length >= 2) {
        return `${nameWords[0]} ${nameWords[1]}`;
    }
    const clientWords = extractClientName(order.client).split(/\s+/).filter(Boolean);
    if (clientWords.length >= 2) {
        return `${clientWords[0]} ${clientWords[1]}`;
    }
    return order.name.trim();
}

export function extractCategoryId(order: CrmOrderDetail): string {
    if (typeof order.category === 'string') return order.category;
    return requireDefined(order.category?.id, `Order ${order.id} missing category id`);
}

export function matchesOrderSearch(order: CrmOrderDetail, query: string): boolean {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return true;
    const haystack = buildOrderSearchHaystack(order);
    return tokens.every((tok) => haystack.includes(tok));
}

export function assertSearchRecallAndPrecision(
    results: CrmOrderDetail[],
    expectedOrderId: string,
    query: string,
    label: string
): void {
    expect(
        results.some((o) => o.id === expectedOrderId),
        `[Recall] Searching by ${label} ("${query}") must include order ${expectedOrderId}`
    ).toBe(true);

    const mismatches = results.filter((o) => !matchesOrderSearch(o, query));
    expect(
        mismatches.map((o) => `${o.id} (${o.name})`),
        `[Precision] Every order returned for ${label} ("${query}") must match the query`
    ).toEqual([]);
}

export async function verifySalesRoleSearchIfConfigured(email?: string, password?: string): Promise<void> {
    if (!email || !password) return;
    const salesOrdersApi = new OrdersApi(undefined, undefined, { agent: { email, password } });
    const salesBaseline = await salesOrdersApi.listCrmOrders({ limit: 10 });
    if (salesBaseline.length === 0) return;

    const target = salesBaseline[0];
    const query = target.name.trim().slice(0, 10);
    const salesSearch = await salesOrdersApi.listCrmOrders({ limit: 50, search: query });
    assertSearchRecallAndPrecision(salesSearch, target.id, query, 'sales title');
}

export async function verifyDateEndFilterIfPresent(
    ordersApi: OrdersApi,
    target: CrmOrderDetail,
    query: string
): Promise<void> {
    const rawDateEnd = (target as Record<string, unknown>).date_end;
    const targetEndDate = typeof rawDateEnd === 'string' ? rawDateEnd.slice(0, 10) : undefined;
    if (!targetEndDate || !/^\d{4}-\d{2}-\d{2}$/.test(targetEndDate)) return;

    const byDate = await ordersApi.listCrmOrders({
        limit: 50,
        is_open: true,
        status: 'active',
        search: query,
        date_end_from: targetEndDate,
        date_end_to: targetEndDate,
    });
    assertSearchRecallAndPrecision(byDate, target.id, query, 'search + status=active + date_end');
    expect(
        byDate.every((o) => o.status === 'active'),
        'Combined search + status=active + date_end must return only active orders'
    ).toBe(true);
}

export async function seedOrder(
    ordersApi: OrdersApi,
    categoryId: string,
    sharedToken: string,
    uid: string,
    cleanup: CleanupRegistry,
    suffix: string
) {
    const { order } = await ordersApi.createVacancyAsHr({
        categoryId,
        categoryName: `${sharedToken}-${suffix}`,
        testId: `ORDERSEARCH-008-${suffix}-${uid}`,
        extraPayloadFields: { name: `${sharedToken}-${suffix}`, is_open: true },
    });
    cleanup.register(`cleanup ${suffix} order ${order.id}`, async () => {
        await ordersApi.cleanupOrderAsCrm(order.id);
    });
    await ordersApi.changeOrderStatusAsCrm(order.id, 'active');
    return order;
}
