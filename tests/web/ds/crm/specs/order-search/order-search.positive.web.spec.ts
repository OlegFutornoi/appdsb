import { expect, test } from '@playwright/test';
import { requireDsCrmWebEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined, type CrmOrderDetail } from '@shared/api/common/schemas/order.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { ActiveOrdersPage } from '@tests/web/ds/crm/pages/ActiveOrdersPage.js';

function extractClientName(client: CrmOrderDetail['client']): string {
    if (!client || typeof client === 'string') return '';
    return (client.name ?? '').trim();
}

function extractAddressFragment(order: CrmOrderDetail): string {
    for (const addr of order.addresses ?? []) {
        const street = (addr.street ?? '').trim();
        if (street.length >= 4) return street.slice(0, 10);
        const city = (addr.city ?? '').trim();
        if (city.length >= 3) return city.slice(0, 10);
    }
    return '';
}

function getCurrentMonthCustomRange(): {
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

function getKyivTodayIso(): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
}

function pickDatePresetsForOrderEnd(orderEndDateIso: string): {
    matchingPreset: 'Сьогодні' | 'Завтра';
    excludingPreset: 'Сьогодні' | 'Завтра';
} {
    const todayKyiv = getKyivTodayIso();
    return orderEndDateIso === todayKyiv
        ? { matchingPreset: 'Сьогодні', excludingPreset: 'Завтра' }
        : { matchingPreset: 'Завтра', excludingPreset: 'Сьогодні' };
}

function extractCategoryId(order: CrmOrderDetail): string {
    if (typeof order.category === 'string') return order.category;
    return requireDefined(order.category?.id, `Order ${order.id} missing category id`);
}

test.describe(
    'DS CRM Order Search & Filters Web UI (Positive — Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23585 https://redmine.eco-n-tech.co.uk/issues/23536',
    {
        tag: [
            '@ds_crm', // product
            '@prod', // env
            '@prod_safe', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test(
            '[CRM-ORDERSEARCH-001] Default Активні filter + search by title/company/address sends status=active with search and renders only active orders',
            { tag: ['@smoke'] },
            async ({ page }) => {
                test.setTimeout(60_000);
                const env = requireDsCrmWebEnv();
                const ordersApi = new OrdersApi(env.apiUrl);
                const openActive = await ordersApi.listCrmOrders({ is_open: true, status: 'active', limit: 50 });
                const candidate = requireDefined(
                    openActive.find(
                        (o) =>
                            o.name.trim().length >= 3 &&
                            extractClientName(o.client).length >= 3 &&
                            extractAddressFragment(o).length >= 3
                    ),
                    'Expected at least 1 open active order with non-empty title, company name, and address'
                );

                const titleQuery = candidate.name.trim().slice(0, 10);
                const companyQuery = extractClientName(candidate.client).slice(0, 10);
                const addressQuery = extractAddressFragment(candidate);
                const visibleNameFragment = candidate.name.trim().slice(0, 15);

                const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);
                activeOrdersPage.startRuntimeGuard();
                try {
                    await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);

                    const initialLoad = await activeOrdersPage.gotoActiveOrdersTabAndCapture();
                    activeOrdersPage.assertListResponseMatchesFilter(initialLoad, {
                        statuses: ['active'],
                        isOpen: 'true',
                    });
                    expect(await activeOrdersPage.getActiveFilterChipLabels()).toContain('Активні');

                    const byTitle = await activeOrdersPage.searchOrdersAndCapture(titleQuery);
                    activeOrdersPage.assertListResponseMatchesFilter(byTitle, {
                        statuses: ['active'],
                        isOpen: 'true',
                        search: titleQuery,
                    });
                    expect(
                        byTitle.items.some((i) => i.id === candidate.id),
                        `Searching by title "${titleQuery}" must return active order ${candidate.id}`
                    ).toBe(true);
                    await activeOrdersPage.assertOrderVisibleInList(candidate.name.trim().slice(0, 15));

                    const byCompany = await activeOrdersPage.searchOrdersAndCapture(companyQuery);
                    activeOrdersPage.assertListResponseMatchesFilter(byCompany, {
                        statuses: ['active'],
                        isOpen: 'true',
                        search: companyQuery,
                    });
                    expect(
                        byCompany.items.some((i) => i.id === candidate.id),
                        `Searching by company "${companyQuery}" must return active order ${candidate.id}`
                    ).toBe(true);
                    await activeOrdersPage.assertOrderVisibleInList(visibleNameFragment);

                    const byAddress = await activeOrdersPage.searchOrdersAndCapture(addressQuery);
                    activeOrdersPage.assertListResponseMatchesFilter(byAddress, {
                        statuses: ['active'],
                        isOpen: 'true',
                        search: addressQuery,
                    });
                    expect(
                        byAddress.items.some((i) => i.id === candidate.id),
                        `Searching by address "${addressQuery}" must return active order ${candidate.id}`
                    ).toBe(true);
                    await activeOrdersPage.assertOrderVisibleInList(visibleNameFragment);

                    activeOrdersPage.assertZeroRuntimeErrors();
                } finally {
                    activeOrdersPage.stopRuntimeGuard();
                }
            }
        );

        test('[CRM-ORDERSEARCH-002] Switching status/date filters, multi-status, chip removal, clear-all, and clear-search always preserve exact status query params', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsCrmWebEnv();
            const ordersApi = new OrdersApi(env.apiUrl);
            const openActive = await ordersApi.listCrmOrders({ is_open: true, status: 'active', limit: 20 });
            const candidate = requireDefined(
                openActive.find((o) => o.name.trim().length >= 3),
                'Expected at least 1 open active order on environment'
            );
            const searchQuery = candidate.name.trim().slice(0, 6);

            const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);
            activeOrdersPage.startRuntimeGuard();
            try {
                await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);
                await activeOrdersPage.gotoActiveOrdersTabAndCapture();

                const activeSearch = await activeOrdersPage.searchOrdersAndCapture(searchQuery);
                activeOrdersPage.assertListResponseMatchesFilter(activeSearch, {
                    statuses: ['active'],
                    isOpen: 'true',
                    search: searchQuery,
                });

                const pausedSearch = await activeOrdersPage.applyFiltersAndCapture({ statuses: ['На паузі'] });
                activeOrdersPage.assertListResponseMatchesFilter(pausedSearch, {
                    statuses: ['paused'],
                    isOpen: 'true',
                    search: searchQuery,
                });
                const pausedChips = await activeOrdersPage.getActiveFilterChipLabels();
                expect(pausedChips).toContain('На паузі');
                expect(pausedChips).not.toContain('Активні');

                const archivedSearch = await activeOrdersPage.applyFiltersAndCapture({ statuses: ['Архівні'] });
                activeOrdersPage.assertListResponseMatchesFilter(archivedSearch, {
                    statuses: ['archived'],
                    isOpen: 'true',
                    search: searchQuery,
                });

                const multiStatusSearch = await activeOrdersPage.applyFiltersAndCapture({
                    statuses: ['Активні', 'На паузі'],
                });
                activeOrdersPage.assertListResponseMatchesFilter(multiStatusSearch, {
                    statuses: ['active', 'paused'],
                    isOpen: 'true',
                    search: searchQuery,
                });
                const multiChips = await activeOrdersPage.getActiveFilterChipLabels();
                expect(multiChips).toContain('Активні');
                expect(multiChips).toContain('На паузі');

                const todaySearch = await activeOrdersPage.applyFiltersAndCapture({
                    statuses: ['Активні'],
                    datePreset: 'Сьогодні',
                });
                activeOrdersPage.assertListResponseMatchesFilter(todaySearch, {
                    statuses: ['active'],
                    isOpen: 'true',
                    search: searchQuery,
                    requireDateEnd: true,
                });

                const afterChipRemoved = await activeOrdersPage.removeFilterChipAndCapture('Активні');
                activeOrdersPage.assertListResponseMatchesFilter(afterChipRemoved, {
                    statuses: ['active', 'paused', 'archived'],
                    isOpen: 'true',
                    search: searchQuery,
                    requireDateEnd: true,
                });
                expect(await activeOrdersPage.getActiveFilterChipLabels()).not.toContain('Активні');

                const afterClearAll = await activeOrdersPage.clearAllFiltersAndCapture();
                activeOrdersPage.assertListResponseMatchesFilter(afterClearAll, {
                    statuses: ['active', 'paused', 'archived'],
                    isOpen: 'true',
                    search: searchQuery,
                });
                expect(await activeOrdersPage.getActiveFilterChipLabels()).toEqual([]);

                const afterReapplyActive = await activeOrdersPage.applyFiltersAndCapture({ statuses: ['Активні'] });
                activeOrdersPage.assertListResponseMatchesFilter(afterReapplyActive, {
                    statuses: ['active'],
                    isOpen: 'true',
                    search: searchQuery,
                });

                const afterClearSearch = await activeOrdersPage.clearSearchAndCapture();
                activeOrdersPage.assertListResponseMatchesFilter(afterClearSearch, {
                    statuses: ['active'],
                    isOpen: 'true',
                });
                expect(afterClearSearch.statuses).toEqual(['active']);
                expect(page.url()).toContain('/activeOrders');

                activeOrdersPage.assertZeroRuntimeErrors();
            } finally {
                activeOrdersPage.stopRuntimeGuard();
            }
        });

        test('[CRM-ORDERSEARCH-005] Unapplied filter draft dismissal, Завтра & Свій період date picker, tab-switch persistence, and Показати більше pagination preserve exact filter state', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsCrmWebEnv();
            const ordersApi = new OrdersApi(env.apiUrl);
            const openActive = await ordersApi.listCrmOrders({ is_open: true, status: 'active', limit: 20 });
            const candidate = requireDefined(
                openActive.find((o) => o.name.trim().length >= 3),
                'Expected at least 1 open active order on environment'
            );
            const searchQuery = candidate.name.trim().slice(0, 6);
            const customRange = getCurrentMonthCustomRange();

            const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);
            activeOrdersPage.startRuntimeGuard();
            try {
                await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);
                await activeOrdersPage.gotoActiveOrdersTabAndCapture();

                // 1. Unapplied draft filter guard: toggle Архівні, dismiss without Застосувати -> 0 requests & Активні intact
                await activeOrdersPage.toggleFilterDraftAndDismissWithoutApplying('Архівні');
                await activeOrdersPage.assertActiveFilterChips(['Активні']);

                const afterDismissSearch = await activeOrdersPage.searchOrdersAndCapture(searchQuery);
                activeOrdersPage.assertListResponseMatchesFilter(afterDismissSearch, {
                    statuses: ['active'],
                    isOpen: 'true',
                    search: searchQuery,
                });

                // 2. Завтра date preset + Активні + search
                const tomorrowRes = await activeOrdersPage.applyFiltersAndCapture({
                    statuses: ['Активні'],
                    datePreset: 'Завтра',
                });
                activeOrdersPage.assertListResponseMatchesFilter(tomorrowRes, {
                    statuses: ['active'],
                    isOpen: 'true',
                    search: searchQuery,
                    requireDateEnd: true,
                });
                await activeOrdersPage.assertActiveFilterChips(['Активні', 'Завтра']);

                // 3. Свій період custom calendar range picker + Активні + search
                const customRes = await activeOrdersPage.applyCustomDateRangeAndCapture({
                    statuses: ['Активні'],
                    startDateIso: customRange.startIso,
                    endDateIso: customRange.endIso,
                });
                activeOrdersPage.assertListResponseMatchesFilter(customRes, {
                    statuses: ['active'],
                    isOpen: 'true',
                    search: searchQuery,
                    requireDateEnd: true,
                });
                expect(customRes.dateEndFrom).toBe(customRange.startIso);
                expect(customRes.dateEndTo).toBe(customRange.endIso);
                await activeOrdersPage.assertActiveFilterChips(['Активні', customRange.expectedChip]);

                // 4. Tab switch persistence: Ордери -> Відгуки -> Ордери preserves chips and search value
                await activeOrdersPage.switchToApplyRequestsAndBackToOrders();
                await activeOrdersPage.assertActiveFilterChips(['Активні', customRange.expectedChip]);
                await activeOrdersPage.assertSearchInputValue(searchQuery);

                // 5. Показати більше pagination under Архівні (clear date & search so archived pool > 20 items)
                await activeOrdersPage.clearAllFiltersAndCapture();
                await activeOrdersPage.clearSearchAndCapture();
                const archivedPage0 = await activeOrdersPage.applyFiltersAndCapture({ statuses: ['Архівні'] });
                activeOrdersPage.assertListResponseMatchesFilter(archivedPage0, {
                    statuses: ['archived'],
                    isOpen: 'true',
                });
                await activeOrdersPage.clickLoadMoreAndVerify(archivedPage0, {
                    statuses: ['archived'],
                    isOpen: 'true',
                });

                activeOrdersPage.assertZeroRuntimeErrors();
            } finally {
                activeOrdersPage.stopRuntimeGuard();
            }
        });
    }
);

test.describe(
    'DS CRM Order Search & Filters Web UI (Positive — Deterministic #23585 Guard) — https://redmine.eco-n-tech.co.uk/issues/23585',
    {
        tag: [
            '@ds_crm', // product
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[CRM-ORDERSEARCH-003] Seeded active/paused/cancelled orders with is_open=true and shared token are strictly isolated by CRM UI status filters', async ({
            page,
        }) => {
            test.setTimeout(120_000);
            const env = requireDsCrmWebEnv();
            const ordersApi = new OrdersApi(env.apiUrl);
            const cleanup = new CleanupRegistry();

            const uid = Date.now().toString(36).toUpperCase();
            const sharedToken = `AqaUiIso${uid}`;
            const activeName = `${sharedToken}-ACTIVE`;
            const pausedName = `${sharedToken}-PAUSED`;
            const cancelledName = `${sharedToken}-CANCEL`;

            const baseline = await ordersApi.listCrmOrders({ limit: 20 });
            const catSource = requireDefined(
                baseline.find((o) => typeof o.category === 'string' || Boolean(o.category?.id)),
                'Need at least 1 existing CRM order with valid category'
            );
            const categoryId = extractCategoryId(catSource);

            const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);
            activeOrdersPage.startRuntimeGuard();
            try {
                const seedOrder = async (name: string) => {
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
                };

                const [activeOrder, pausedOrder, cancelledOrder] = await Promise.all([
                    seedOrder(activeName),
                    seedOrder(pausedName),
                    seedOrder(cancelledName),
                ]);
                await Promise.all([
                    ordersApi.changeOrderStatusAsCrm(pausedOrder.id, 'paused'),
                    ordersApi.changeOrderStatusAsCrm(cancelledOrder.id, 'cancelled'),
                ]);

                await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);
                await activeOrdersPage.gotoActiveOrdersTabAndCapture();

                // 1. Default Активні filter: ONLY activeOrder visible; paused & cancelled MUST NOT leak
                const activeRes = await activeOrdersPage.searchOrdersAndCapture(sharedToken);
                activeOrdersPage.assertListResponseMatchesFilter(activeRes, {
                    statuses: ['active'],
                    isOpen: 'true',
                    search: sharedToken,
                });
                expect(activeRes.items.map((i) => i.id)).toEqual([activeOrder.id]);
                await activeOrdersPage.assertOrderVisibleInList(activeName);
                await activeOrdersPage.assertOrderHiddenInList(pausedName);
                await activeOrdersPage.assertOrderHiddenInList(cancelledName);

                // 2. Switch to На паузі: ONLY pausedOrder visible
                const pausedRes = await activeOrdersPage.applyFiltersAndCapture({ statuses: ['На паузі'] });
                activeOrdersPage.assertListResponseMatchesFilter(pausedRes, {
                    statuses: ['paused'],
                    isOpen: 'true',
                    search: sharedToken,
                });
                expect(pausedRes.items.map((i) => i.id)).toEqual([pausedOrder.id]);
                await activeOrdersPage.assertOrderVisibleInList(pausedName);
                await activeOrdersPage.assertOrderHiddenInList(activeName);
                await activeOrdersPage.assertOrderHiddenInList(cancelledName);

                // 3. Multi-status Активні + На паузі: both active & paused visible; cancelled NEVER visible
                const multiRes = await activeOrdersPage.applyFiltersAndCapture({ statuses: ['Активні', 'На паузі'] });
                activeOrdersPage.assertListResponseMatchesFilter(multiRes, {
                    statuses: ['active', 'paused'],
                    isOpen: 'true',
                    search: sharedToken,
                });
                expect(new Set(multiRes.items.map((i) => i.id))).toEqual(new Set([activeOrder.id, pausedOrder.id]));
                await activeOrdersPage.assertOrderVisibleInList(activeName);
                await activeOrdersPage.assertOrderVisibleInList(pausedName);
                await activeOrdersPage.assertOrderHiddenInList(cancelledName);

                // 4. Clear all filters: sends status=active&paused&archived -> cancelled STILL excluded
                const clearedRes = await activeOrdersPage.clearAllFiltersAndCapture();
                activeOrdersPage.assertListResponseMatchesFilter(clearedRes, {
                    statuses: ['active', 'paused', 'archived'],
                    isOpen: 'true',
                    search: sharedToken,
                });
                expect(clearedRes.items.some((i) => i.id === cancelledOrder.id)).toBe(false);
                await activeOrdersPage.assertOrderHiddenInList(cancelledName);

                activeOrdersPage.assertZeroRuntimeErrors();
            } finally {
                activeOrdersPage.stopRuntimeGuard();
                await cleanup.runAll();
            }
        });

        test('[CRM-ORDERSEARCH-006] Seeded archived order isolates under Архівні and date-end filter Завтра cuts off active orders ending today', async ({
            page,
        }) => {
            test.setTimeout(120_000);
            const env = requireDsCrmWebEnv();
            const ordersApi = new OrdersApi(env.apiUrl);
            const cleanup = new CleanupRegistry();

            const uid = Date.now().toString(36).toUpperCase();
            const sharedToken = `AqaArcDate${uid}`;
            const activeTodayName = `${sharedToken}-ACT-TODAY`;
            const archivedName = `${sharedToken}-ARCHIVED`;
            const cancelledName = `${sharedToken}-CANCELLED`;

            const baseline = await ordersApi.listCrmOrders({ limit: 20 });
            const catSource = requireDefined(
                baseline.find((o) => typeof o.category === 'string' || Boolean(o.category?.id)),
                'Need at least 1 existing CRM order with valid category'
            );
            const categoryId = extractCategoryId(catSource);

            const activeOrdersPage = new ActiveOrdersPage(page, env.crmWebUrl);
            activeOrdersPage.startRuntimeGuard();
            try {
                const seedOrder = async (name: string) => {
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
                };

                const [activeOrder, archivedOrder, cancelledOrder] = await Promise.all([
                    seedOrder(activeTodayName),
                    seedOrder(archivedName),
                    seedOrder(cancelledName),
                ]);
                await Promise.all([
                    ordersApi.changeOrderStatusAsCrm(archivedOrder.id, 'archived', true),
                    ordersApi.changeOrderStatusAsCrm(cancelledOrder.id, 'cancelled', true),
                ]);

                await activeOrdersPage.loginAs(env.agentEmail, env.agentPassword);
                await activeOrdersPage.gotoActiveOrdersTabAndCapture();

                // 1. Under Активні + search: ONLY activeTodayName visible
                const activeRes = await activeOrdersPage.searchOrdersAndCapture(sharedToken);
                activeOrdersPage.assertListResponseMatchesFilter(activeRes, {
                    statuses: ['active'],
                    isOpen: 'true',
                    search: sharedToken,
                });
                expect(activeRes.items.map((i) => i.id)).toEqual([activeOrder.id]);
                await activeOrdersPage.assertOrderVisibleInList(activeTodayName);
                await activeOrdersPage.assertOrderHiddenInList(archivedName);
                await activeOrdersPage.assertOrderHiddenInList(cancelledName);

                // 2. Under Архівні + search: ONLY archivedName visible
                const archivedRes = await activeOrdersPage.applyFiltersAndCapture({ statuses: ['Архівні'] });
                activeOrdersPage.assertListResponseMatchesFilter(archivedRes, {
                    statuses: ['archived'],
                    isOpen: 'true',
                    search: sharedToken,
                });
                expect(archivedRes.items.map((i) => i.id)).toEqual([archivedOrder.id]);
                await activeOrdersPage.assertOrderVisibleInList(archivedName);
                await activeOrdersPage.assertOrderHiddenInList(activeTodayName);
                await activeOrdersPage.assertOrderHiddenInList(cancelledName);

                // 3. Date-end inclusion & exclusion (rollover-safe via validated date_end):
                const activeDetail = await ordersApi.getCrmOrderDetail(activeOrder.id);
                const rawEnd = requireDefined(
                    activeDetail.date_end ?? undefined,
                    `Seeded active order ${activeOrder.id} must have date_end`
                ).slice(0, 10);
                expect(rawEnd, 'Seeded active order date_end must be YYYY-MM-DD').toMatch(/^\d{4}-\d{2}-\d{2}$/);
                const { matchingPreset, excludingPreset } = pickDatePresetsForOrderEnd(rawEnd);

                const matchedDateRes = await activeOrdersPage.applyFiltersAndCapture({
                    statuses: ['Активні'],
                    datePreset: matchingPreset,
                });
                activeOrdersPage.assertListResponseMatchesFilter(matchedDateRes, {
                    statuses: ['active'],
                    isOpen: 'true',
                    search: sharedToken,
                    requireDateEnd: true,
                });
                expect(matchedDateRes.items.map((i) => i.id)).toEqual([activeOrder.id]);
                await activeOrdersPage.assertOrderVisibleInList(activeTodayName);

                const excludedDateRes = await activeOrdersPage.applyFiltersAndCapture({
                    statuses: ['Активні'],
                    datePreset: excludingPreset,
                });
                activeOrdersPage.assertListResponseMatchesFilter(excludedDateRes, {
                    statuses: ['active'],
                    isOpen: 'true',
                    search: sharedToken,
                    requireDateEnd: true,
                });
                expect(excludedDateRes.dateEndFrom).not.toBe(rawEnd);
                expect(excludedDateRes.items).toHaveLength(0);
                await activeOrdersPage.assertEmptyListState();

                activeOrdersPage.assertZeroRuntimeErrors();
            } finally {
                activeOrdersPage.stopRuntimeGuard();
                await cleanup.runAll();
            }
        });
    }
);
