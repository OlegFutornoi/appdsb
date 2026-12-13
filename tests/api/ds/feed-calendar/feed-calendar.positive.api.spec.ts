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
    buildKyivNightShiftOrderTimeEntry,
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

            test('[API-FEEDCAL-009] ordering=date_start sorts by selected shift_date shift rather than earliest shift on another day', async () => {
                test.setTimeout(120_000);

                const leafCategories = await contractorsApi.getLeafCategories();
                const category = requireDefined(leafCategories[0], 'Expected at least 1 leaf category');

                const day1 = buildKyivOrderTimeEntryForDay(1, { startTime: '09:00', endTime: '13:00' });
                const day3Early = buildKyivOrderTimeEntryForDay(3, { startTime: '08:00', endTime: '12:00' });
                const day3Late = buildKyivOrderTimeEntryForDay(3, { startTime: '18:00', endTime: '22:00' });

                const orderEarly = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `FEEDCAL-009-EARLY-${Date.now()}`,
                    extraPayloadFields: { order_time: [day3Early.orderTimeEntry] },
                });
                cleanup.register(`cleanup orderEarly ${orderEarly.order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(orderEarly.order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(orderEarly.order.id, 'active');

                const orderLate = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `FEEDCAL-009-LATE-${Date.now()}`,
                    extraPayloadFields: { order_time: [day1.orderTimeEntry, day3Late.orderTimeEntry] },
                });
                cleanup.register(`cleanup orderLate ${orderLate.order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(orderLate.order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(orderLate.order.id, 'active');

                const ascPage = await feedApi.listOpenOrders({
                    shift_date: day3Early.dateStr,
                    ordering: 'date_start',
                    limit: 100,
                });
                expect(ascPage.results.length).toBeGreaterThanOrEqual(2);
                const ascEarlyIdx = ascPage.results.findIndex((o) => o.id === orderEarly.order.id);
                const ascLateIdx = ascPage.results.findIndex((o) => o.id === orderLate.order.id);
                expect(ascEarlyIdx, `orderEarly ${orderEarly.order.id} must be in asc results`).toBeGreaterThanOrEqual(
                    0
                );
                expect(ascLateIdx, `orderLate ${orderLate.order.id} must be in asc results`).toBeGreaterThanOrEqual(0);
                expect(ascEarlyIdx, 'ordering=date_start must place 08:00 before 18:00 on Day+3').toBeLessThan(
                    ascLateIdx
                );

                const descPage = await feedApi.listOpenOrders({
                    shift_date: day3Early.dateStr,
                    ordering: '-date_start',
                    limit: 100,
                });
                expect(descPage.results.length).toBeGreaterThanOrEqual(2);
                const descEarlyIdx = descPage.results.findIndex((o) => o.id === orderEarly.order.id);
                const descLateIdx = descPage.results.findIndex((o) => o.id === orderLate.order.id);
                expect(
                    descEarlyIdx,
                    `orderEarly ${orderEarly.order.id} must be in desc results`
                ).toBeGreaterThanOrEqual(0);
                expect(descLateIdx, `orderLate ${orderLate.order.id} must be in desc results`).toBeGreaterThanOrEqual(
                    0
                );
                expect(descLateIdx, 'ordering=-date_start must place 18:00 before 08:00 on Day+3').toBeLessThan(
                    descEarlyIdx
                );
            });

            test('[API-FEEDCAL-010] Europe/Kyiv night shift (23:00 -> 03:00) matches start day and excludes next day', async () => {
                test.setTimeout(120_000);

                const leafCategories = await contractorsApi.getLeafCategories();
                const category = requireDefined(leafCategories[0], 'Expected at least 1 leaf category');

                const nightDay3 = buildKyivNightShiftOrderTimeEntry(3, { startTime: '23:00', endTime: '03:00' });
                const decoyDay4 = buildKyivOrderTimeEntryForDay(4, { startTime: '10:00', endTime: '14:00' });

                const nightOrder = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `FEEDCAL-010-NIGHT-${Date.now()}`,
                    extraPayloadFields: { order_time: [nightDay3.orderTimeEntry] },
                });
                cleanup.register(`cleanup nightOrder ${nightOrder.order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(nightOrder.order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(nightOrder.order.id, 'active');

                const decoyOrder = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: `FEEDCAL-010-DECOY-${Date.now()}`,
                    extraPayloadFields: { order_time: [decoyDay4.orderTimeEntry] },
                });
                cleanup.register(`cleanup decoyOrder ${decoyOrder.order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(decoyOrder.order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(decoyOrder.order.id, 'active');

                const nightShift = requireDefined(
                    nightOrder.order.shifts?.[0],
                    `Expected shift on seeded night order ${nightOrder.order.id}`
                );
                expect(
                    toKyivCalendarDateFromIso(nightShift.date_start),
                    `Night shift date_start must be ${nightDay3.dateStr}`
                ).toBe(nightDay3.dateStr);
                expect(
                    toKyivCalendarDateFromIso(nightShift.date_end),
                    `Night shift date_end must roll over to ${decoyDay4.dateStr}`
                ).toBe(decoyDay4.dateStr);

                const day3Page = await feedApi.listOpenOrders({ shift_date: nightDay3.dateStr, limit: 100 });
                expect(day3Page.results.length).toBeGreaterThan(0);
                expect(
                    day3Page.results.some((o) => o.id === nightOrder.order.id),
                    `Night order ${nightOrder.order.id} starting 23:00 on ${nightDay3.dateStr} must appear on ${nightDay3.dateStr}`
                ).toBe(true);
                expect(
                    day3Page.results.some((o) => o.id === decoyOrder.order.id),
                    `Day+4 decoy ${decoyOrder.order.id} must NOT appear on ${nightDay3.dateStr}`
                ).toBe(false);
                assertAllOrdersMatchShiftDate(day3Page.results, nightDay3.dateStr, `shift_date=${nightDay3.dateStr}`);

                const day4Page = await feedApi.listOpenOrders({ shift_date: decoyDay4.dateStr, limit: 100 });
                expect(day4Page.results.length).toBeGreaterThan(0);
                expect(
                    day4Page.results.some((o) => o.id === decoyOrder.order.id),
                    `Day+4 decoy ${decoyOrder.order.id} must appear on ${decoyDay4.dateStr}`
                ).toBe(true);
                expect(
                    day4Page.results.some((o) => o.id === nightOrder.order.id),
                    `Night order ${nightOrder.order.id} must NOT appear on ${decoyDay4.dateStr}`
                ).toBe(false);
            });

            test('[API-FEEDCAL-011] shift_date composes via AND with geo-radius (lat/lng)', async () => {
                test.setTimeout(120_000);

                const leafCategories = await contractorsApi.getLeafCategories();
                const category = requireDefined(leafCategories[0], 'Expected at least 1 leaf category');

                const city = 'Київ';
                const kyivLat = 50.4501;
                const kyivLng = 30.5234;
                const odesaLat = 46.4825;
                const odesaLng = 30.7233;
                const day3 = buildKyivOrderTimeEntryForDay(3);
                const day4 = buildKyivOrderTimeEntryForDay(4);

                const kyivGeoOrder = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    city,
                    testId: `FEEDCAL-011-GEO-${Date.now()}`,
                    extraPayloadFields: {
                        order_time: [day3.orderTimeEntry],
                        addresses: [
                            {
                                city,
                                street: 'Хрещатик',
                                house_number: '1',
                                latitude: String(kyivLat),
                                longitude: String(kyivLng),
                            },
                        ],
                    },
                });
                cleanup.register(`cleanup kyivGeoOrder ${kyivGeoOrder.order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(kyivGeoOrder.order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(kyivGeoOrder.order.id, 'active');

                const wrongDayDecoy = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    city,
                    testId: `FEEDCAL-011-DECOY-${Date.now()}`,
                    extraPayloadFields: {
                        order_time: [day4.orderTimeEntry],
                        addresses: [
                            {
                                city,
                                street: 'Хрещатик',
                                house_number: '1',
                                latitude: String(kyivLat),
                                longitude: String(kyivLng),
                            },
                        ],
                    },
                });
                cleanup.register(`cleanup wrongDayDecoy ${wrongDayDecoy.order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(wrongDayDecoy.order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(wrongDayDecoy.order.id, 'active');

                const geoPage = await feedApi.listOpenOrders({
                    shift_date: day3.dateStr,
                    lat: kyivLat,
                    lng: kyivLng,
                    limit: 100,
                });
                expect(
                    geoPage.results.length,
                    `Expected non-empty results for shift_date=${day3.dateStr} + Kyiv lat/lng`
                ).toBeGreaterThan(0);
                expect(
                    geoPage.results.some((o) => o.id === kyivGeoOrder.order.id),
                    `Kyiv geo order ${kyivGeoOrder.order.id} must appear for shift_date=${day3.dateStr} + Kyiv lat/lng`
                ).toBe(true);
                expect(
                    geoPage.results.some((o) => o.id === wrongDayDecoy.order.id),
                    `Wrong-day decoy ${wrongDayDecoy.order.id} must NOT appear for shift_date=${day3.dateStr}`
                ).toBe(false);
                assertAllOrdersMatchShiftDate(geoPage.results, day3.dateStr, `shift_date+geo=${day3.dateStr}`);

                const farGeoPage = await feedApi.listOpenOrders({
                    shift_date: day3.dateStr,
                    lat: odesaLat,
                    lng: odesaLng,
                    limit: 100,
                });
                expect(
                    farGeoPage.results.some((o) => o.id === kyivGeoOrder.order.id),
                    `Kyiv geo order ${kyivGeoOrder.order.id} must NOT appear for Odesa lat/lng radius`
                ).toBe(false);
            });
        }
    );
});
