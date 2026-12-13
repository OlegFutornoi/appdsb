import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { FeedFiltersApi } from '@shared/api/ds/feedFiltersApi.js';
import type { FeedOpenOrderItem } from '@shared/api/ds/schemas/feedFilters.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    buildKyivOrderTimeEntryForDay,
    getKyivCalendarDate,
    getKyivDateOffset,
    toKyivCalendarDateFromIso,
} from '@shared/helpers/feedCalendarCases.js';

function requireContractorCredentials(): { phone: string; otp: string } {
    const env = getEnv();
    const phone = env.DS_CONTRACTOR_1_PHONE ?? env.DS_CONTRACTOR_PHONE;
    const otp = env.DS_CONTRACTOR_1_OTP ?? env.DS_CONTRACTOR_OTP;
    return {
        phone: requireDefined(
            phone,
            `Missing DS_CONTRACTOR_1_PHONE / DS_CONTRACTOR_PHONE for TEST_ENV=${env.TEST_ENV}`
        ),
        otp: requireDefined(otp, `Missing DS_CONTRACTOR_1_OTP / DS_CONTRACTOR_OTP for TEST_ENV=${env.TEST_ENV}`),
    };
}

function assertAllOrdersMatchShiftDate(
    results: readonly FeedOpenOrderItem[],
    expectedKyivDate: string,
    label: string
): void {
    for (const order of results) {
        if (typeof order.date_start !== 'string') {
            throw new Error(`${label}: order ${order.id} missing string date_start`);
        }
        expect(
            toKyivCalendarDateFromIso(order.date_start),
            `${label}: order ${order.id} date_start "${order.date_start}" must land on Kyiv date ${expectedKyivDate}`
        ).toBe(expectedKyivDate);
    }
}

function assertCombinedFilterPrecision(
    results: readonly FeedOpenOrderItem[],
    expected: {
        orderId: string;
        excludedOrderIds: readonly string[];
        shiftDate: string;
        tagCode: string;
        brandName: string;
        categoryId: string;
        city: string;
        queryWord: string;
    },
    context: string
): void {
    expect(results.length, `[Recall] ${context}: expected at least 1 matching order`).toBeGreaterThan(0);
    expect(
        results.some((o) => o.id === expected.orderId),
        `[Recall] ${context}: expected seeded order ${expected.orderId}`
    ).toBe(true);

    for (const excludedId of expected.excludedOrderIds) {
        expect(
            results.some((o) => o.id === excludedId),
            `[Exclusion] ${context}: non-matching order ${excludedId} must not be returned`
        ).toBe(false);
    }

    const normalizedQuery = expected.queryWord.toLowerCase();
    const allMatch = results.every((order) => {
        const matchesDate =
            typeof order.date_start === 'string' && toKyivCalendarDateFromIso(order.date_start) === expected.shiftDate;
        const matchesTag = order.feed_tags.some((t) => t.code === expected.tagCode);
        const matchesBrand = order.client.name === expected.brandName;
        const matchesCategory = Boolean(order.categories?.some((c) => c.id === expected.categoryId));
        const matchesCity = order.address_dict?.city === expected.city;
        const matchesQuery =
            order.name.toLowerCase().includes(normalizedQuery) ||
            Boolean(order.categories?.some((c) => c.name.toLowerCase().includes(normalizedQuery)));
        return matchesDate && matchesTag && matchesBrand && matchesCategory && matchesCity && matchesQuery;
    });

    expect(allMatch, `[Precision] ${context}: every returned row must satisfy all AND filter criteria`).toBe(true);
}

test.describe('DS Feed Header Calendar API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23555 & https://redmine.eco-n-tech.co.uk/issues/23573', () => {
    const feedApi = new FeedFiltersApi();
    const authApi = new ToworkAuthApi();

    test.describe(
        'Smoke read-only feed calendar access',
        {
            tag: [
                '@ds_api', // product
                '@prod_safe', // safety
                '@smoke', // level
                '@regression', // level
                '@positive', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-FEEDCAL-001] Guest and contractor open feed work with shift_date omitted or valid Kyiv date', async () => {
                const { phone, otp } = requireContractorCredentials();
                const { token: contractorToken } = await authApi.loginContractorWithOtp(phone, otp);
                const todayKyiv = getKyivCalendarDate();

                const [guestDefault, contractorDefault, guestByDate, contractorByDate] = await Promise.all([
                    feedApi.listOpenOrders({ limit: 50 }),
                    feedApi.listOpenOrders({ limit: 50 }, contractorToken),
                    feedApi.listOpenOrders({ shift_date: todayKyiv, limit: 50 }),
                    feedApi.listOpenOrders({ shift_date: todayKyiv, limit: 50 }, contractorToken),
                ]);

                expect(guestDefault.count).toBeGreaterThanOrEqual(guestDefault.results.length);
                expect(contractorDefault.count).toBeGreaterThanOrEqual(contractorDefault.results.length);
                expect(guestByDate.count).toBeGreaterThanOrEqual(guestByDate.results.length);
                expect(contractorByDate.count).toBeGreaterThanOrEqual(contractorByDate.results.length);
                assertAllOrdersMatchShiftDate(guestByDate.results, todayKyiv, 'guest shift_date=today');
                assertAllOrdersMatchShiftDate(contractorByDate.results, todayKyiv, 'contractor shift_date=today');
            });
        }
    );

    test.describe(
        'Regression read-only empty state handling',
        {
            tag: [
                '@ds_api', // product
                '@prod_safe', // safety
                '@regression', // level
                '@positive', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-FEEDCAL-004] Empty result for non-matching date + city/q returns 200 empty list without fallback', async () => {
                const targetDate = getKyivDateOffset(88);
                const [byQuery, byCity] = await Promise.all([
                    feedApi.listOpenOrders({
                        shift_date: targetDate,
                        q: '__NO_SUCH_FEEDCAL_ORDER_23555__',
                        limit: 20,
                    }),
                    feedApi.listOpenOrders({
                        shift_date: targetDate,
                        city: '__NO_SUCH_FEEDCAL_CITY_23555__',
                        limit: 20,
                    }),
                ]);

                expect(byQuery.count).toBe(0);
                expect(byQuery.results).toEqual([]);
                expect(byCity.count).toBe(0);
                expect(byCity.results).toEqual([]);
            });
        }
    );

    test.describe(
        'Smoke mutating multi-shift date_start parity',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@smoke', // level
                '@regression', // level
                '@positive', // type
                '@orders', // feature
            ],
        },
        () => {
            const ordersApi = new OrdersApi();
            const contractorsApi = new ContractorsApi();
            let cleanup: CleanupRegistry;

            test.beforeEach(() => {
                cleanup = new CleanupRegistry();
            });

            test.afterEach(async () => {
                await cleanup.runAll();
            });

            test('[API-FEEDCAL-002] Multi-shift Day+2/Day+5 filtering returns exact matching orders with Day date_start parity', async () => {
                test.setTimeout(120_000);

                const leafCategories = await contractorsApi.getLeafCategories();
                const category = requireDefined(leafCategories[0], 'Expected at least 1 leaf category');
                const day2 = buildKyivOrderTimeEntryForDay(2);
                const day5 = buildKyivOrderTimeEntryForDay(5);

                const multiShiftOrder = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `FEEDCAL-002-MULTI-${Date.now()}`,
                    extraPayloadFields: {
                        order_time: [day2.orderTimeEntry, day5.orderTimeEntry],
                    },
                });
                cleanup.register(`cleanup multiShiftOrder ${multiShiftOrder.order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(multiShiftOrder.order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(multiShiftOrder.order.id, 'active');

                const singleDay2Order = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `FEEDCAL-002-DAY2-${Date.now()}`,
                    extraPayloadFields: {
                        order_time: [day2.orderTimeEntry],
                    },
                });
                cleanup.register(`cleanup singleDay2Order ${singleDay2Order.order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(singleDay2Order.order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(singleDay2Order.order.id, 'active');

                const day5Page = await feedApi.listOpenOrders({ shift_date: day5.dateStr, limit: 100 });
                expect(
                    day5Page.results.length,
                    `Expected non-empty results for shift_date=${day5.dateStr}`
                ).toBeGreaterThan(0);
                const multiOnDay5 = day5Page.results.find((o) => o.id === multiShiftOrder.order.id);
                expect(multiOnDay5, `Multi-shift order ${multiShiftOrder.order.id} must appear on Day+5`).toBeDefined();
                expect(
                    day5Page.results.some((o) => o.id === singleDay2Order.order.id),
                    `Day+2-only order ${singleDay2Order.order.id} must NOT appear on Day+5`
                ).toBe(false);
                assertAllOrdersMatchShiftDate(day5Page.results, day5.dateStr, `shift_date=${day5.dateStr}`);

                const day2Page = await feedApi.listOpenOrders({ shift_date: day2.dateStr, limit: 100 });
                expect(
                    day2Page.results.length,
                    `Expected >=2 results for shift_date=${day2.dateStr}`
                ).toBeGreaterThanOrEqual(2);
                expect(
                    day2Page.results.some((o) => o.id === multiShiftOrder.order.id),
                    `Multi-shift order ${multiShiftOrder.order.id} must appear on Day+2`
                ).toBe(true);
                expect(
                    day2Page.results.some((o) => o.id === singleDay2Order.order.id),
                    `Single-shift order ${singleDay2Order.order.id} must appear on Day+2`
                ).toBe(true);
                assertAllOrdersMatchShiftDate(day2Page.results, day2.dateStr, `shift_date=${day2.dateStr}`);
            });
        }
    );

    test.describe(
        'Regression mutating shift_date filter composition',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@regression', // level
                '@positive', // type
                '@orders', // feature
            ],
        },
        () => {
            const ordersApi = new OrdersApi();
            const contractorsApi = new ContractorsApi();
            let cleanup: CleanupRegistry;

            test.beforeEach(() => {
                cleanup = new CleanupRegistry();
            });

            test.afterEach(async () => {
                await cleanup.runAll();
            });

            test('[API-FEEDCAL-003] shift_date composes via AND with tags, brand, category, city, q, and search', async () => {
                test.setTimeout(120_000);

                const [advantages, leafCategories, hrProfile] = await Promise.all([
                    feedApi.listOrderAdvantages('crm'),
                    contractorsApi.getLeafCategories(),
                    ordersApi.getHrProfile(),
                ]);
                const category = requireDefined(leafCategories[0], 'Expected at least 1 leaf category');
                const nightShiftId = requireDefined(
                    advantages.find((a) => a.title === 'Нічні зміни')?.id,
                    'Missing "Нічні зміни" advantage UUID'
                );
                const hrCompanyName = requireDefined(hrProfile.company.name, 'HR company name must be present');

                const city = 'Київ';
                const day3 = buildKyivOrderTimeEntryForDay(3);
                const day4 = buildKyivOrderTimeEntryForDay(4);

                const matchingOrder = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    city,
                    testId: `FEEDCAL-003-MATCH-${Date.now()}`,
                    extraPayloadFields: {
                        order_advantages: [nightShiftId],
                        order_time: [day3.orderTimeEntry],
                    },
                });
                cleanup.register(`cleanup matchingOrder ${matchingOrder.order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(matchingOrder.order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(matchingOrder.order.id, 'active');

                const wrongDayOrder = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    city,
                    testId: `FEEDCAL-003-WRONGDAY-${Date.now()}`,
                    extraPayloadFields: {
                        order_advantages: [nightShiftId],
                        order_time: [day4.orderTimeEntry],
                    },
                });
                cleanup.register(`cleanup wrongDayOrder ${wrongDayOrder.order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(wrongDayOrder.order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(wrongDayOrder.order.id, 'active');

                const wrongTagOrder = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    city,
                    testId: `FEEDCAL-003-WRONGTAG-${Date.now()}`,
                    extraPayloadFields: {
                        order_advantages: [],
                        order_time: [day3.orderTimeEntry],
                    },
                });
                cleanup.register(`cleanup wrongTagOrder ${wrongTagOrder.order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(wrongTagOrder.order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(wrongTagOrder.order.id, 'active');

                const queryWord = category.name.trim().split(/\s+/)[0];
                const excludedOrderIds = [wrongDayOrder.order.id, wrongTagOrder.order.id];

                const qPage = await feedApi.listOpenOrders({
                    shift_date: day3.dateStr,
                    tags: ['night_shift'],
                    brands: [hrCompanyName],
                    category: category.id,
                    city,
                    q: queryWord,
                    limit: 100,
                });
                expect(qPage.results.length).toBeGreaterThan(0);
                assertCombinedFilterPrecision(
                    qPage.results,
                    {
                        orderId: matchingOrder.order.id,
                        excludedOrderIds,
                        shiftDate: day3.dateStr,
                        tagCode: 'night_shift',
                        brandName: hrCompanyName,
                        categoryId: category.id,
                        city,
                        queryWord,
                    },
                    'shift_date+tags+brand+category+city+q'
                );

                const searchPage = await feedApi.listOpenOrders({
                    shift_date: day3.dateStr,
                    tags: ['night_shift'],
                    brands: [hrCompanyName],
                    category: category.id,
                    city,
                    search: queryWord,
                    limit: 100,
                });
                expect(searchPage.results.length).toBeGreaterThan(0);
                assertCombinedFilterPrecision(
                    searchPage.results,
                    {
                        orderId: matchingOrder.order.id,
                        excludedOrderIds,
                        shiftDate: day3.dateStr,
                        tagCode: 'night_shift',
                        brandName: hrCompanyName,
                        categoryId: category.id,
                        city,
                        queryWord,
                    },
                    'shift_date+tags+brand+category+city+search'
                );
            });
        }
    );
});
