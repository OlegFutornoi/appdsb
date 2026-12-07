import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined, type CrmOrderDetail } from '@shared/api/common/schemas/order.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

function offsetIsoDate(daysOffset: number): string {
    return new Date(Date.now() + daysOffset * 86_400_000).toISOString().slice(0, 10);
}

function extractClientName(client: CrmOrderDetail['client']): string {
    if (!client || typeof client === 'string') return '';
    return (client.name ?? '').trim();
}

function buildOrderSearchHaystack(order: CrmOrderDetail): string {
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

function buildMultiWordQuery(order: CrmOrderDetail): string {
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

function extractCategoryId(order: CrmOrderDetail): string {
    if (typeof order.category === 'string') return order.category;
    return requireDefined(order.category?.id, `Order ${order.id} missing category id`);
}

function matchesOrderSearch(order: CrmOrderDetail, query: string): boolean {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return true;
    const haystack = buildOrderSearchHaystack(order);
    return tokens.every((tok) => haystack.includes(tok));
}

function assertSearchRecallAndPrecision(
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

async function verifySalesRoleSearchIfConfigured(email?: string, password?: string): Promise<void> {
    if (!email || !password) return;
    const salesOrdersApi = new OrdersApi(undefined, undefined, { agent: { email, password } });
    const salesBaseline = await salesOrdersApi.listCrmOrders({ limit: 10 });
    if (salesBaseline.length === 0) return;

    const target = salesBaseline[0];
    const query = target.name.trim().slice(0, 10);
    const salesSearch = await salesOrdersApi.listCrmOrders({ limit: 50, search: query });
    assertSearchRecallAndPrecision(salesSearch, target.id, query, 'sales title');
}

async function verifyDateEndFilterIfPresent(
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

test.describe(
    'DS CRM Order Search API (Positive — Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23536 https://redmine.eco-n-tech.co.uk/issues/23538 https://redmine.eco-n-tech.co.uk/issues/23585',
    {
        tag: [
            '@ds_crm_api', // product
            '@prod', // env
            '@prod_safe', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test(
            '[API-ORDERSEARCH-001] CRM Agent searches orders by title, address, and client company name with precision & recall',
            { tag: ['@smoke'] },
            async () => {
                const ordersApi = new OrdersApi();
                const baseline = await ordersApi.listCrmOrders({ limit: 50 });
                expect(baseline.length, 'Expected at least 1 CRM order on environment').toBeGreaterThan(0);

                const candidate = requireDefined(
                    baseline.find(
                        (o) =>
                            o.name.trim().length >= 3 &&
                            extractClientName(o.client).length >= 3 &&
                            Boolean(o.addresses?.some((a) => (a.street || a.city || '').trim().length >= 3))
                    ),
                    'Expected at least 1 CRM order with non-empty title, address (street/city), and client.name'
                );

                const addr = requireDefined(
                    candidate.addresses?.find((a) => (a.street || a.city || '').trim().length >= 3),
                    `Order ${candidate.id} missing searchable address`
                );
                const titleQuery = candidate.name.trim().slice(0, 12);
                const addrQuery = (addr.street?.trim() || addr.city?.trim() || '').slice(0, 12);
                const clientQuery = extractClientName(candidate.client).slice(0, 12);

                const [byTitle, byAddress, byClient] = await Promise.all([
                    ordersApi.listCrmOrders({ limit: 50, search: titleQuery }),
                    ordersApi.listCrmOrders({ limit: 50, search: addrQuery }),
                    ordersApi.listCrmOrders({ limit: 50, search: clientQuery }),
                ]);

                assertSearchRecallAndPrecision(byTitle, candidate.id, titleQuery, 'title');
                assertSearchRecallAndPrecision(byAddress, candidate.id, addrQuery, 'address');
                assertSearchRecallAndPrecision(byClient, candidate.id, clientQuery, 'client.name');
            }
        );

        test('[API-ORDERSEARCH-002] Non-matching search returns empty list and Sales role can search when configured', async () => {
            const env = getEnv();
            const ordersApi = new OrdersApi();

            const emptyRes = await ordersApi.listCrmOrders({
                limit: 20,
                search: '__AQA_NO_SUCH_ORDER_99999__',
            });
            expect(emptyRes, 'Non-matching search must return 0 orders').toHaveLength(0);

            await verifySalesRoleSearchIfConfigured(env.CRM_SALES_EMAIL, env.CRM_SALES_PASSWORD);
        });

        test('[API-ORDERSEARCH-004] Case-insensitive, substring, whitespace-trimmed, multi-word search and pagination/status filter', async () => {
            const ordersApi = new OrdersApi();
            const baseline = await ordersApi.listCrmOrders({ limit: 30 });
            expect(baseline.length, 'Expected at least 1 CRM order on environment').toBeGreaterThan(0);

            const target = requireDefined(
                baseline.find((o) => o.name.trim().length >= 4 && extractClientName(o.client).length >= 3) ??
                    baseline[0],
                'Expected at least 1 order with name >= 4 chars'
            );
            const rawName = target.name.trim();
            const sub = rawName.slice(1, Math.min(rawName.length, 8));
            const multiWordQuery = buildMultiWordQuery(target);

            const [lowerRes, upperRes, paddedRes, multiWordRes, page0Res, page1Res, statusFilteredRes] =
                await Promise.all([
                    ordersApi.listCrmOrders({ limit: 50, search: sub.toLowerCase() }),
                    ordersApi.listCrmOrders({ limit: 50, search: sub.toUpperCase() }),
                    ordersApi.listCrmOrders({ limit: 50, search: `  ${sub}  ` }),
                    ordersApi.listCrmOrders({ limit: 50, search: multiWordQuery }),
                    ordersApi.listCrmOrders({ limit: 2, offset: 0, search: sub }),
                    ordersApi.listCrmOrders({ limit: 2, offset: 2, search: sub }),
                    ordersApi.listCrmOrders({ limit: 50, search: sub, status: target.status }),
                ]);

            assertSearchRecallAndPrecision(lowerRes, target.id, sub.toLowerCase(), 'lowercase substring');
            assertSearchRecallAndPrecision(upperRes, target.id, sub.toUpperCase(), 'uppercase substring');
            assertSearchRecallAndPrecision(paddedRes, target.id, sub, 'whitespace-padded substring');
            assertSearchRecallAndPrecision(multiWordRes, target.id, multiWordQuery, 'multi-word query');

            expect(page0Res.length, 'Paginated search with limit=2 must return at most 2 items').toBeLessThanOrEqual(2);
            expect(
                page0Res.every((o) => matchesOrderSearch(o, sub)),
                'Every paginated page-0 order must match search query'
            ).toBe(true);
            const page0Ids = new Set(page0Res.map((o) => o.id));
            expect(
                page1Res.every((o) => !page0Ids.has(o.id) && matchesOrderSearch(o, sub)),
                'Paginated offset=2 must not duplicate offset=0 items and must preserve search filter'
            ).toBe(true);

            assertSearchRecallAndPrecision(statusFilteredRes, target.id, sub, 'search + status');
            expect(
                statusFilteredRes.every((o) => o.status === target.status),
                `Combined search + status=${target.status} must return only orders in status ${target.status}`
            ).toBe(true);
        });

        test('[API-ORDERSEARCH-007] Combined search + is_open + single/multi status and date_end filters strictly enforce AND semantics', async () => {
            const ordersApi = new OrdersApi();
            const openActive = await ordersApi.listCrmOrders({ is_open: true, status: 'active', limit: 50 });
            expect(openActive.length, 'Expected at least 1 open active order on environment').toBeGreaterThan(0);

            const target = requireDefined(
                openActive.find(
                    (o) =>
                        o.name.trim().length >= 3 &&
                        typeof (o as Record<string, unknown>).date_end === 'string' &&
                        /^\d{4}-\d{2}-\d{2}/.test(String((o as Record<string, unknown>).date_end))
                ) ?? openActive.find((o) => o.name.trim().length >= 3),
                'Expected at least 1 open active order with searchable name'
            );
            const query = target.name.trim().slice(0, 12);

            const [activeOnly, pausedOnly, activeAndPaused, archivedOnly] = await Promise.all([
                ordersApi.listCrmOrders({ limit: 50, is_open: true, status: 'active', search: query }),
                ordersApi.listCrmOrders({ limit: 50, is_open: true, status: 'paused', search: query }),
                ordersApi.listCrmOrders({
                    limit: 50,
                    is_open: true,
                    status: ['active', 'paused'],
                    search: query,
                }),
                ordersApi.listCrmOrders({ limit: 50, is_open: true, status: 'archived', search: query }),
            ]);

            assertSearchRecallAndPrecision(activeOnly, target.id, query, 'is_open=true + status=active');
            expect(
                activeOnly.every((o) => o.status === 'active' && o.is_open !== false),
                'search + is_open=true + status=active must never return non-active orders'
            ).toBe(true);

            expect(
                pausedOnly.every((o) => o.status === 'paused' && matchesOrderSearch(o, query)),
                'search + is_open=true + status=paused must return only paused matching orders'
            ).toBe(true);
            expect(
                pausedOnly.some((o) => o.id === target.id),
                `Active order ${target.id} must not appear under status=paused`
            ).toBe(false);

            assertSearchRecallAndPrecision(activeAndPaused, target.id, query, 'is_open=true + status=[active,paused]');
            expect(
                activeAndPaused.every((o) => (o.status === 'active' || o.status === 'paused') && o.is_open !== false),
                'Multi-status search must return only active/paused orders and exclude cancelled/archived'
            ).toBe(true);

            expect(
                archivedOnly.every((o) => o.status === 'archived' && matchesOrderSearch(o, query)),
                'search + is_open=true + status=archived must return only archived matching orders'
            ).toBe(true);
            expect(
                archivedOnly.some((o) => o.id === target.id),
                `Active order ${target.id} must not appear under status=archived`
            ).toBe(false);

            await verifyDateEndFilterIfPresent(ordersApi, target, query);
        });
    }
);

test.describe(
    'DS CRM Order Search API (Positive — Deterministic Field & Status Isolation) — https://redmine.eco-n-tech.co.uk/issues/23536 https://redmine.eco-n-tech.co.uk/issues/23585',
    {
        tag: [
            '@ds_crm_api', // product
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-ORDERSEARCH-005] Seeded order with disjoint tokens is independently searchable by title, street, city, and client company', async () => {
            test.setTimeout(60_000);
            const ordersApi = new OrdersApi();
            const cleanup = new CleanupRegistry();

            const uid = Date.now().toString(36).toUpperCase();
            const uniqueTitle = `AqaTitle${uid}`;
            const uniqueStreet = `AqaStreet${uid}`;
            const uniqueCity = `AqaCity${uid}`;

            const baseline = await ordersApi.listCrmOrders({ limit: 20 });
            const catSource = requireDefined(
                baseline.find((o) => typeof o.category === 'string' || Boolean(o.category?.id)),
                'Need at least 1 existing CRM order with a valid category to seed isolated order'
            );
            const categoryId = extractCategoryId(catSource);
            const hrProfile = await ordersApi.getHrProfile();

            try {
                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId,
                    categoryName: uniqueTitle,
                    testId: `ORDERSEARCH-005-${uid}`,
                    city: uniqueCity,
                    street: uniqueStreet,
                    houseNumber: '77',
                    extraPayloadFields: { name: uniqueTitle },
                });
                cleanup.register(`cleanup order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });

                const [byTitle, byStreet, byCity, byCompany] = await Promise.all([
                    ordersApi.listCrmOrders({ limit: 20, search: uniqueTitle }),
                    ordersApi.listCrmOrders({ limit: 20, search: uniqueStreet }),
                    ordersApi.listCrmOrders({ limit: 20, search: uniqueCity }),
                    ordersApi.listCrmOrders({ limit: 50, search: hrProfile.company.name }),
                ]);

                expect(byTitle, `Unique title "${uniqueTitle}" must match exactly 1 order`).toHaveLength(1);
                expect(byTitle[0].id).toBe(order.id);

                expect(byStreet, `Unique street "${uniqueStreet}" must match exactly 1 order`).toHaveLength(1);
                expect(byStreet[0].id).toBe(order.id);

                expect(byCity, `Unique city "${uniqueCity}" must match exactly 1 order`).toHaveLength(1);
                expect(byCity[0].id).toBe(order.id);

                assertSearchRecallAndPrecision(byCompany, order.id, hrProfile.company.name, 'seeded client.name');
            } finally {
                await cleanup.runAll();
            }
        });

        test('[API-ORDERSEARCH-008] Deterministic #23585 guard: status filter strictly isolates active/paused/cancelled orders sharing one token with is_open=true', async () => {
            test.setTimeout(90_000);
            const ordersApi = new OrdersApi();
            const cleanup = new CleanupRegistry();

            const uid = Date.now().toString(36).toUpperCase();
            const sharedToken = `AqaStatusIso${uid}`;

            const baseline = await ordersApi.listCrmOrders({ limit: 20 });
            const catSource = requireDefined(
                baseline.find((o) => typeof o.category === 'string' || Boolean(o.category?.id)),
                'Need at least 1 existing CRM order with a valid category to seed status-isolation orders'
            );
            const categoryId = extractCategoryId(catSource);

            try {
                const seedOrder = async (suffix: string) => {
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
                };

                const [activeOrder, pausedOrder, cancelledOrder] = await Promise.all([
                    seedOrder('ACT'),
                    seedOrder('PAU'),
                    seedOrder('CAN'),
                ]);
                await Promise.all([
                    ordersApi.changeOrderStatusAsCrm(pausedOrder.id, 'paused'),
                    ordersApi.changeOrderStatusAsCrm(cancelledOrder.id, 'cancelled'),
                ]);

                const [onlyActive, onlyPaused, onlyCancelled, activeAndPaused, openNoStatus, futureDateEmpty] =
                    await Promise.all([
                        ordersApi.listCrmOrders({ limit: 20, is_open: true, status: 'active', search: sharedToken }),
                        ordersApi.listCrmOrders({ limit: 20, is_open: true, status: 'paused', search: sharedToken }),
                        ordersApi.listCrmOrders({
                            limit: 20,
                            is_open: true,
                            status: 'cancelled',
                            search: sharedToken,
                        }),
                        ordersApi.listCrmOrders({
                            limit: 20,
                            is_open: true,
                            status: ['active', 'paused'],
                            search: sharedToken,
                        }),
                        ordersApi.listCrmOrders({ limit: 20, is_open: true, search: sharedToken }),
                        ordersApi.listCrmOrders({
                            limit: 20,
                            is_open: true,
                            status: 'active',
                            search: sharedToken,
                            date_end_from: offsetIsoDate(3650),
                            date_end_to: offsetIsoDate(3650),
                        }),
                    ]);

                expect(onlyActive.map((o) => o.id)).toEqual([activeOrder.id]);
                expect(onlyPaused.map((o) => o.id)).toEqual([pausedOrder.id]);
                expect(onlyCancelled.map((o) => o.id)).toEqual([cancelledOrder.id]);
                expect(new Set(activeAndPaused.map((o) => o.id))).toEqual(new Set([activeOrder.id, pausedOrder.id]));
                expect(
                    openNoStatus.length,
                    'Baseline proof (#23585): is_open=true without status returns non-active orders too'
                ).toBeGreaterThanOrEqual(2);
                expect(futureDateEmpty, 'Future date_end window must return 0 orders').toHaveLength(0);
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
