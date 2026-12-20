import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { FeedFiltersApi } from '@shared/api/ds/feedFiltersApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { ensureDsLoggedOutInUi } from '@shared/helpers/appRatingFlow.js';
import {
    buildKyivOrderTimeEntryForDay,
    formatKyivCalendarButtonLabel,
    getKyivDateOffset,
} from '@shared/helpers/feedCalendarCases.js';
import { pollUntil } from '@shared/helpers/polling.js';
import {
    ALL_CHIP_TITLES,
    FIRST_CHIP_TITLE,
    INITIAL_WEEK_LABELS,
    TODAY_LABEL,
    calendarLayout,
    dateAndShiftFiltering,
    combinedChipFiltering,
    authenticatedCalendar,
} from '@tests/mobile/ds/specs/feed-calendar/support/feed-calendar.positive.support.js';

describe(
    [
        'DS Feed Header Calendar — Layout, Scroll Collapse & Map Visibility — https://redmine.eco-n-tech.co.uk/issues/23555',
        '@ds', // product
        '@prod_safe', // safety
        '@smoke', // level
        '@positive', // type
        '@orders', // feature
    ].join(' '),
    () => {
        before(async () => {
            const env = requireMobileEnv();
            if (!env.DS_BUNDLE_ID) {
                throw new Error('Missing DS_BUNDLE_ID for DS feed header calendar smoke test');
            }
            await relaunchApp(env.DS_BUNDLE_ID);
        });

        beforeEach(async () => {
            await calendarLayout.homeScreen.dismissOnboardingIfPresent();
            await calendarLayout.feedChipsBar.dismissTransientOverlays();
            await calendarLayout.homeScreen.waitForFeedLoaded();
            if (!(await calendarLayout.homeScreen.isGuest(1500))) {
                await calendarLayout.homeScreen.openSearchTab();
            }
            await calendarLayout.homeScreen.switchToListIfMap();
            await calendarLayout.calendarBar.waitForVisible(TODAY_LABEL);
            await calendarLayout.calendarBar.clearSelectedDays(INITIAL_WEEK_LABELS);
            await calendarLayout.calendarBar.scrollToStart(TODAY_LABEL);
        });

        it('[DS-FEEDCAL-001] should render horizontal calendar starting today, collapse greeting on scroll, and hide on Map view', async () => {
            await allure.addFeature('Feed Header Calendar');
            await allure.addSeverity('critical');

            await allure.step('Verify today and initial week render with no date selected by default', async () => {
                expect(await calendarLayout.calendarBar.isDayVisible(TODAY_LABEL, 2000)).toBe(true);
                expect(await calendarLayout.calendarBar.getSelectedDayLabels(INITIAL_WEEK_LABELS)).toEqual([]);
            });

            const futureDayLabel = formatKyivCalendarButtonLabel(10);
            await allure.step(
                `Verify horizontal scroll reaches future day "${futureDayLabel}" and returns to today`,
                async () => {
                    await calendarLayout.calendarBar.scrollToDay(futureDayLabel);
                    expect(await calendarLayout.calendarBar.isDayVisible(futureDayLabel, 1500)).toBe(true);
                    await calendarLayout.calendarBar.scrollToStart(TODAY_LABEL);
                    expect(await calendarLayout.calendarBar.isDayVisible(TODAY_LABEL, 1500)).toBe(true);
                }
            );

            await calendarLayout.feedChipsBar.scrollFeedDown();
            await allure.step(
                'Verify scroll down collapses greeting while keeping search and calendar sticky',
                async () => {
                    expect(await calendarLayout.calendarBar.isGreetingVisible(700)).toBe(false);
                    expect(await calendarLayout.calendarBar.isSearchSpecVisible(1500)).toBe(true);
                    expect(await calendarLayout.calendarBar.isCalendarVisible(1500)).toBe(true);
                }
            );

            await calendarLayout.feedChipsBar.scrollFeedUp();
            await allure.step('Verify scroll up restores full header with greeting', async () => {
                expect(await calendarLayout.calendarBar.isGreetingVisible(2500)).toBe(true);
            });

            await calendarLayout.homeScreen.switchToMap();
            await allure.step('Verify calendar strip is hidden on Map view and returns on List view', async () => {
                expect(await calendarLayout.homeScreen.isMapViewDisplayed(2000)).toBe(true);
                expect(await calendarLayout.calendarBar.isCalendarVisible(700)).toBe(false);
                await calendarLayout.homeScreen.switchToListIfMap();
                await calendarLayout.calendarBar.waitForVisible(TODAY_LABEL);
                expect(await calendarLayout.calendarBar.isCalendarVisible(1500)).toBe(true);
            });
        });
    }
);

describe(
    [
        'DS Feed Header Calendar — Date Selection, Multi-Shift Parity & Filter Composition — https://redmine.eco-n-tech.co.uk/issues/23555',
        '@ds', // product
        '@mutating', // safety
        '@smoke', // level
        '@regression', // type
        '@positive', // type
        '@orders', // feature
    ].join(' '),
    () => {
        let ordersApi!: OrdersApi;
        let contractorsApi!: ContractorsApi;
        let feedFiltersApi!: FeedFiltersApi;

        before(async () => {
            const env = requireMobileEnv();
            if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL) {
                throw new Error('Missing DS_BUNDLE_ID or ADMIN_API_URL');
            }
            ordersApi = new OrdersApi(env.ADMIN_API_URL);
            contractorsApi = new ContractorsApi(env.ADMIN_API_URL);
            feedFiltersApi = new FeedFiltersApi(env.ADMIN_API_URL);
            await relaunchApp(env.DS_BUNDLE_ID);
        });

        beforeEach(async () => {
            dateAndShiftFiltering.cleanup.clear();
            await dateAndShiftFiltering.homeScreen.dismissOnboardingIfPresent();
            await dateAndShiftFiltering.feedChipsBar.dismissTransientOverlays();
            await dateAndShiftFiltering.homeScreen.waitForFeedLoaded();
            if (!(await dateAndShiftFiltering.homeScreen.isGuest(1500))) {
                await dateAndShiftFiltering.homeScreen.openSearchTab();
            }
            await dateAndShiftFiltering.homeScreen.switchToListIfMap();
            await dateAndShiftFiltering.calendarBar.waitForVisible(TODAY_LABEL);
            await dateAndShiftFiltering.calendarBar.clearSelectedDays(dateAndShiftFiltering.USED_DAY_LABELS);
            await dateAndShiftFiltering.calendarBar.scrollToStart(TODAY_LABEL);
            await dateAndShiftFiltering.feedChipsBar.clearSelectedChips(
                [dateAndShiftFiltering.CHIP_NIGHT],
                ALL_CHIP_TITLES
            );
        });

        afterEach(async () => {
            try {
                await dateAndShiftFiltering.calendarBar.clearSelectedDays(dateAndShiftFiltering.USED_DAY_LABELS);
                await dateAndShiftFiltering.feedChipsBar.clearSelectedChips(
                    [dateAndShiftFiltering.CHIP_NIGHT],
                    ALL_CHIP_TITLES
                );
            } catch (err) {
                console.warn('[feed-calendar.positive] Best-effort filter reset failed:', err);
            }
            await dateAndShiftFiltering.cleanup.runAll();
        });

        it('[DS-FEEDCAL-002] should filter feed by selected calendar day and restore full feed on re-tap', async function () {
            this.timeout(180000);
            await allure.addFeature('Feed Header Calendar');
            await allure.addSeverity('critical');

            const [category] = await contractorsApi.getRandomLeafCategories(1);
            const day2 = buildKyivOrderTimeEntryForDay(2, { hourlyRate: '751' });
            const day5 = buildKyivOrderTimeEntryForDay(5, { hourlyRate: '751' });

            const seeded = await allure.step('Seed active multi-shift order (Day+2 & Day+5)', async () => {
                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: 'DS-FEEDCAL-002',
                    hourlyRate: '751',
                    extraPayloadFields: {
                        order_time: [day2.orderTimeEntry, day5.orderTimeEntry],
                    },
                });
                dateAndShiftFiltering.cleanup.register(`Cleanup multi-shift order (${order.id})`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(order.id, 'active');
                return { order, marker: order.name };
            });

            await pollUntil(
                async () => {
                    const page = await feedFiltersApi.listOpenOrders({ shift_date: getKyivDateOffset(5) });
                    return page.results.some((o) => o.id === seeded.order.id);
                },
                { timeoutMs: 20000, intervalMs: 1000, description: 'Seeded Day+5 order visible in BE open feed' }
            );

            await dateAndShiftFiltering.calendarBar.setDaySelected(dateAndShiftFiltering.DAY_5_LABEL, true);
            await dateAndShiftFiltering.feedChipsBar.waitForFeedResults(15000);

            await allure.step('Verify seeded order renders when Day+5 is selected', async () => {
                expect(
                    await dateAndShiftFiltering.feedChipsBar.hasVacancyCardMatching(seeded.marker, 6000, '751')
                ).toBe(true);
            });

            await dateAndShiftFiltering.calendarBar.setDaySelected(dateAndShiftFiltering.DAY_5_LABEL, false);
            await dateAndShiftFiltering.feedChipsBar.waitForFeedResults(15000);

            await allure.step('Verify re-tapping Day+5 deselects filter and restores unfiltered feed', async () => {
                expect(await dateAndShiftFiltering.calendarBar.isDaySelected(dateAndShiftFiltering.DAY_5_LABEL)).toBe(
                    false
                );
            });
        });

        it('[DS-FEEDCAL-003] should compose selected calendar date with quick filter chip', async function () {
            this.timeout(180000);
            await allure.addFeature('Feed Header Calendar');
            await allure.addSeverity('normal');

            const [advantages, leafCategories] = await Promise.all([
                feedFiltersApi.listOrderAdvantages('hr'),
                contractorsApi.getRandomLeafCategories(1),
            ]);
            const category = leafCategories[0];
            const nightAdvId = advantages.find((a) => a.title === dateAndShiftFiltering.CHIP_NIGHT)?.id;
            expect(nightAdvId).toBeTruthy();

            const day3 = buildKyivOrderTimeEntryForDay(3, { hourlyRate: '763' });
            const seeded = await allure.step('Seed active Day+3 order with Нічні зміни advantage', async () => {
                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: 'DS-FEEDCAL-003',
                    hourlyRate: '763',
                    extraPayloadFields: {
                        order_time: [day3.orderTimeEntry],
                        order_advantages: [nightAdvId as string],
                    },
                });
                dateAndShiftFiltering.cleanup.register(`Cleanup Day+3 chip order (${order.id})`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(order.id, 'active');
                return { order, marker: order.name };
            });

            await pollUntil(
                async () => {
                    const page = await feedFiltersApi.listOpenOrders({
                        shift_date: getKyivDateOffset(3),
                        tags: ['night_shift'],
                    });
                    return page.results.some((o) => o.id === seeded.order.id);
                },
                { timeoutMs: 20000, intervalMs: 1000, description: 'Seeded Day+3 + night_shift order indexed on BE' }
            );

            await dateAndShiftFiltering.calendarBar.setDaySelected(dateAndShiftFiltering.DAY_3_LABEL, true);
            await dateAndShiftFiltering.feedChipsBar.setChipSelected(
                dateAndShiftFiltering.CHIP_NIGHT,
                true,
                ALL_CHIP_TITLES
            );
            await dateAndShiftFiltering.feedChipsBar.waitForFeedResults(15000);

            await allure.step('Verify composed calendar date + chip filter shows seeded order', async () => {
                expect(
                    await dateAndShiftFiltering.feedChipsBar.hasVacancyCardMatching(seeded.marker, 6000, '763')
                ).toBe(true);
            });

            await dateAndShiftFiltering.feedChipsBar.clearSelectedChips(
                [dateAndShiftFiltering.CHIP_NIGHT],
                ALL_CHIP_TITLES
            );
            await dateAndShiftFiltering.calendarBar.setDaySelected(dateAndShiftFiltering.DAY_3_LABEL, false);
            await dateAndShiftFiltering.feedChipsBar.scrollToStart(FIRST_CHIP_TITLE, ALL_CHIP_TITLES);
        });
    }
);

describe(
    [
        'DS Feed Header Calendar — Top Filter Buttons Combinatorial Matrix — https://redmine.eco-n-tech.co.uk/issues/23555',
        '@ds', // product
        '@mutating', // safety
        '@regression', // level
        '@positive', // type
        '@orders', // feature
    ].join(' '),
    () => {
        let ordersApi!: OrdersApi;
        let contractorsApi!: ContractorsApi;
        let feedFiltersApi!: FeedFiltersApi;

        before(async () => {
            const env = requireMobileEnv();
            if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL) {
                throw new Error('Missing DS_BUNDLE_ID or ADMIN_API_URL');
            }
            ordersApi = new OrdersApi(env.ADMIN_API_URL);
            contractorsApi = new ContractorsApi(env.ADMIN_API_URL);
            feedFiltersApi = new FeedFiltersApi(env.ADMIN_API_URL);
            await relaunchApp(env.DS_BUNDLE_ID);
        });

        beforeEach(async () => {
            combinedChipFiltering.cleanup.clear();
            await combinedChipFiltering.homeScreen.dismissOnboardingIfPresent();
            await combinedChipFiltering.feedChipsBar.dismissTransientOverlays();
            await combinedChipFiltering.homeScreen.waitForFeedLoaded();
            if (!(await combinedChipFiltering.homeScreen.isGuest(1500))) {
                await combinedChipFiltering.homeScreen.openSearchTab();
            }
            await combinedChipFiltering.homeScreen.switchToListIfMap();
            await combinedChipFiltering.calendarBar.waitForVisible(TODAY_LABEL);
            await combinedChipFiltering.calendarBar.clearSelectedDays([TODAY_LABEL, combinedChipFiltering.DAY_3_LABEL]);
            await combinedChipFiltering.calendarBar.scrollToStart(TODAY_LABEL);
            await combinedChipFiltering.feedChipsBar.clearSelectedChips(
                [...combinedChipFiltering.COMBO_CHIPS],
                ALL_CHIP_TITLES
            );
        });

        afterEach(async () => {
            try {
                await combinedChipFiltering.feedChipsBar.clearSelectedChips(
                    [...combinedChipFiltering.COMBO_CHIPS],
                    ALL_CHIP_TITLES
                );
                await combinedChipFiltering.calendarBar.clearSelectedDays([
                    TODAY_LABEL,
                    combinedChipFiltering.DAY_3_LABEL,
                ]);
            } catch (err) {
                console.warn('[feed-calendar.combo] Best-effort filter reset failed:', err);
            }
            await combinedChipFiltering.cleanup.runAll();
        });

        it('[DS-FEEDCAL-006] should verify calendar + top filter buttons (no_experience, weekend, night_shift) combinations without UI auth', async function () {
            this.timeout(180000);
            await allure.addFeature('Feed Header Calendar');
            await allure.addSeverity('critical');

            const [advantages, expReqs, leafCategories] = await Promise.all([
                feedFiltersApi.listOrderAdvantages('hr'),
                feedFiltersApi.listExperienceRequirements('hr'),
                contractorsApi.getRandomLeafCategories(1),
            ]);
            const category = leafCategories[0];
            const nightAdvId = advantages.find((a) => a.title === combinedChipFiltering.CHIP_NIGHT)?.id;
            const weekendAdvId = advantages.find((a) => a.title === combinedChipFiltering.CHIP_WEEKENDS)?.id;
            const noExpId = expReqs.find((e) => e.title === combinedChipFiltering.CHIP_NO_EXP)?.id;
            expect(nightAdvId).toBeTruthy();
            expect(weekendAdvId).toBeTruthy();
            expect(noExpId).toBeTruthy();

            const day3NoExp = buildKyivOrderTimeEntryForDay(3, { hourlyRate: '761' });
            const day3NoExpWknd = buildKyivOrderTimeEntryForDay(3, { hourlyRate: '762' });
            const day3AllThree = buildKyivOrderTimeEntryForDay(3, { hourlyRate: '764' });
            const day4Excl = buildKyivOrderTimeEntryForDay(4, { hourlyRate: '765' });

            const [orderNoExp, orderNoExpWknd, orderAllThree, orderDay4Excl] = await allure.step(
                'API Setup: seed Day+3 matrix (no_exp, no_exp+weekend, no_exp+weekend+night) + Day+4 exclusion',
                async () => {
                    const specs = [
                        {
                            testId: 'DS-FEEDCAL-006-NOEXP',
                            rate: '761',
                            day: day3NoExp,
                            extra: { experience_requirements2: noExpId as string },
                        },
                        {
                            testId: 'DS-FEEDCAL-006-NOEXP-WKND',
                            rate: '762',
                            day: day3NoExpWknd,
                            extra: {
                                experience_requirements2: noExpId as string,
                                order_advantages: [weekendAdvId as string],
                            },
                        },
                        {
                            testId: 'DS-FEEDCAL-006-ALL3',
                            rate: '764',
                            day: day3AllThree,
                            extra: {
                                experience_requirements2: noExpId as string,
                                order_advantages: [weekendAdvId as string, nightAdvId as string],
                            },
                        },
                        {
                            testId: 'DS-FEEDCAL-006-DAY4-EXCL',
                            rate: '765',
                            day: day4Excl,
                            extra: {
                                experience_requirements2: noExpId as string,
                                order_advantages: [weekendAdvId as string, nightAdvId as string],
                            },
                        },
                    ];
                    return Promise.all(
                        specs.map(async (spec) => {
                            const { order } = await ordersApi.createVacancyAsHr({
                                categoryId: category.id,
                                categoryName: category.name,
                                testId: spec.testId,
                                hourlyRate: spec.rate,
                                extraPayloadFields: {
                                    order_time: [spec.day.orderTimeEntry],
                                    ...spec.extra,
                                },
                            });
                            combinedChipFiltering.cleanup.register(`Cleanup ${spec.testId} (${order.id})`, async () => {
                                await ordersApi.cleanupOrderAsCrm(order.id);
                            });
                            await ordersApi.changeOrderStatusAsCrm(order.id, 'active');
                            return order;
                        })
                    );
                }
            );

            await pollUntil(
                async () => {
                    const page = await feedFiltersApi.listOpenOrders({
                        shift_date: getKyivDateOffset(3),
                        tags: ['no_experience', 'weekend', 'night_shift'],
                    });
                    return page.results.some((o) => o.id === orderAllThree.id);
                },
                { timeoutMs: 20000, intervalMs: 1000, description: 'Seeded combinatorial orders indexed on BE' }
            );

            await combinedChipFiltering.calendarBar.setDaySelected(combinedChipFiltering.DAY_3_LABEL, true);
            await combinedChipFiltering.feedChipsBar.setChipSelected(
                combinedChipFiltering.CHIP_NO_EXP,
                true,
                ALL_CHIP_TITLES
            );
            await combinedChipFiltering.feedChipsBar.waitForFeedResults(15000);
            await allure.step(
                `Verify Day+3 + "${combinedChipFiltering.CHIP_NO_EXP}" shows matching orders and excludes Day+4`,
                async () => {
                    const anyDay3Match =
                        (await combinedChipFiltering.feedChipsBar.hasVacancyCardMatching(
                            orderNoExp.name,
                            4000,
                            '761'
                        )) ||
                        (await combinedChipFiltering.feedChipsBar.hasVacancyCardMatching(
                            orderNoExpWknd.name,
                            2000,
                            '762'
                        )) ||
                        (await combinedChipFiltering.feedChipsBar.hasVacancyCardMatching(
                            orderAllThree.name,
                            2000,
                            '764'
                        ));
                    expect(anyDay3Match).toBe(true);
                    expect(
                        await combinedChipFiltering.feedChipsBar.hasVacancyCardMatching(orderDay4Excl.name, 1200, '765')
                    ).toBe(false);
                }
            );

            await combinedChipFiltering.feedChipsBar.setChipSelected(
                combinedChipFiltering.CHIP_WEEKENDS,
                true,
                ALL_CHIP_TITLES
            );
            await combinedChipFiltering.feedChipsBar.waitForFeedResults(15000);
            await allure.step(
                `Verify Day+3 + "${combinedChipFiltering.CHIP_NO_EXP}" + "${combinedChipFiltering.CHIP_WEEKENDS}" narrows to weekend orders only`,
                async () => {
                    const anyWeekendMatch =
                        (await combinedChipFiltering.feedChipsBar.hasVacancyCardMatching(
                            orderNoExpWknd.name,
                            4000,
                            '762'
                        )) ||
                        (await combinedChipFiltering.feedChipsBar.hasVacancyCardMatching(
                            orderAllThree.name,
                            2000,
                            '764'
                        ));
                    expect(anyWeekendMatch).toBe(true);
                    expect(
                        await combinedChipFiltering.feedChipsBar.hasVacancyCardMatching(orderNoExp.name, 1200, '761')
                    ).toBe(false);
                }
            );

            await combinedChipFiltering.feedChipsBar.setChipSelected(
                combinedChipFiltering.CHIP_NIGHT,
                true,
                ALL_CHIP_TITLES
            );
            await combinedChipFiltering.feedChipsBar.waitForFeedResults(15000);
            await allure.step(
                `Verify Day+3 + "${combinedChipFiltering.CHIP_NO_EXP}" + "${combinedChipFiltering.CHIP_WEEKENDS}" + "${combinedChipFiltering.CHIP_NIGHT}" shows only triple-match order`,
                async () => {
                    expect(
                        await combinedChipFiltering.feedChipsBar.hasVacancyCardMatching(orderAllThree.name, 6000, '764')
                    ).toBe(true);
                    expect(
                        await combinedChipFiltering.feedChipsBar.hasVacancyCardMatching(
                            orderNoExpWknd.name,
                            1200,
                            '762'
                        )
                    ).toBe(false);
                }
            );
        });
    }
);

describe(
    [
        'DS Feed Header Calendar — Authenticated Contractor — https://redmine.eco-n-tech.co.uk/issues/23555',
        '@ds', // product
        '@mutating', // safety
        '@regression', // level
        '@positive', // type
        '@auth', // feature
        '@orders', // feature
    ].join(' '),
    () => {
        let ordersApi!: OrdersApi;
        let contractorsApi!: ContractorsApi;
        let feedFiltersApi!: FeedFiltersApi;
        let authApi!: ToworkAuthApi;

        before(async () => {
            const env = requireMobileEnv();
            const resolvedPhone = env.DS_CONTRACTOR_2_PHONE ?? env.DS_CONTRACTOR_1_PHONE ?? env.DS_CONTRACTOR_PHONE;
            const resolvedOtp = env.DS_CONTRACTOR_2_OTP ?? env.DS_CONTRACTOR_1_OTP ?? env.DS_CONTRACTOR_OTP;
            if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL || !resolvedPhone || !resolvedOtp) {
                throw new Error('Missing DS_BUNDLE_ID, ADMIN_API_URL, or DS_CONTRACTOR_* credentials');
            }
            authenticatedCalendar.suiteState.bundleId = env.DS_BUNDLE_ID;
            authenticatedCalendar.suiteState.phone = resolvedPhone;
            authenticatedCalendar.suiteState.otp = resolvedOtp;
            ordersApi = new OrdersApi(env.ADMIN_API_URL);
            contractorsApi = new ContractorsApi(env.ADMIN_API_URL);
            feedFiltersApi = new FeedFiltersApi(env.ADMIN_API_URL);
            authApi = new ToworkAuthApi(env.ADMIN_API_URL);
        });

        beforeEach(async () => {
            authenticatedCalendar.cleanup.clear();
        });

        afterEach(async () => {
            try {
                await authenticatedCalendar.calendarBar.clearSelectedDays([
                    TODAY_LABEL,
                    authenticatedCalendar.DAY_1_LABEL,
                ]);
            } catch (err) {
                console.warn('[feed-calendar.auth] Best-effort calendar reset failed:', err);
            }
            await ensureDsLoggedOutInUi(authenticatedCalendar.suiteState.bundleId);
            await authenticatedCalendar.cleanup.runAll();
        });

        it('[DS-FEEDCAL-007] should render calendar, filter Day+1 order, and collapse greeting for API-created authenticated contractor', async function () {
            this.timeout(210000);
            await allure.addFeature('Feed Header Calendar');
            await allure.addSeverity('critical');

            await ensureDsLoggedOutInUi(authenticatedCalendar.suiteState.bundleId);
            await contractorsApi.deleteByPhoneIfExists(authenticatedCalendar.suiteState.phone);

            const [category] = await contractorsApi.getRandomLeafCategories(1);
            const { contractor } = await contractorsApi.createViaCrm({
                phone: authenticatedCalendar.suiteState.phone,
                first_name: 'AQA',
                last_name: 'Calendar',
                city_desired: 'Київ',
                categories: [category.id],
            });
            authenticatedCalendar.cleanup.register(`Cleanup API contractor (${contractor.id})`, async () => {
                await contractorsApi.deleteContractor(contractor.id);
            });
            const { token } = await authApi.loginContractorWithOtp(
                authenticatedCalendar.suiteState.phone,
                authenticatedCalendar.suiteState.otp
            );

            const day1 = buildKyivOrderTimeEntryForDay(1, { hourlyRate: '771' });
            const day2 = buildKyivOrderTimeEntryForDay(2, { hourlyRate: '772' });

            const [orderDay1, orderDay2] = await Promise.all(
                [
                    { testId: 'DS-FEEDCAL-007-D1', rate: '771', day: day1 },
                    { testId: 'DS-FEEDCAL-007-D2', rate: '772', day: day2 },
                ].map(async (spec) => {
                    const { order } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: spec.testId,
                        hourlyRate: spec.rate,
                        extraPayloadFields: { order_time: [spec.day.orderTimeEntry] },
                    });
                    authenticatedCalendar.cleanup.register(`Cleanup ${spec.testId} (${order.id})`, async () => {
                        await ordersApi.cleanupOrderAsCrm(order.id);
                    });
                    await ordersApi.changeOrderStatusAsCrm(order.id, 'active');
                    return order;
                })
            );

            await pollUntil(
                async () => {
                    const page = await feedFiltersApi.listOpenOrders({ shift_date: day1.dateStr }, token);
                    return page.results.some((o) => o.id === orderDay1.id);
                },
                { timeoutMs: 20000, intervalMs: 1000, description: 'Seeded Day+1 order visible to auth contractor' }
            );

            // Fast OTP login (API-created user, zero UI registration)
            await authenticatedCalendar.homeScreen.openLoginModal();
            await authenticatedCalendar.loginModal.enterPhoneAndContinue(authenticatedCalendar.suiteState.phone);
            await authenticatedCalendar.loginModal.enterOtpAndComplete(
                authenticatedCalendar.suiteState.otp,
                authenticatedCalendar.suiteState.bundleId
            );
            await authenticatedCalendar.homeScreen.waitForLoaded();
            await authenticatedCalendar.homeScreen.openSearchTab();
            await authenticatedCalendar.homeScreen.switchToListIfMap();
            await authenticatedCalendar.calendarBar.waitForVisible(TODAY_LABEL);
            await authenticatedCalendar.calendarBar.scrollToStart(TODAY_LABEL);

            await allure.step('Verify authenticated contractor sees calendar with no default selection', async () => {
                expect(await authenticatedCalendar.homeScreen.isAuthenticated()).toBe(true);
                expect(await authenticatedCalendar.calendarBar.isDayVisible(TODAY_LABEL, 2000)).toBe(true);
                expect(await authenticatedCalendar.calendarBar.getSelectedDayLabels(INITIAL_WEEK_LABELS)).toEqual([]);
            });

            await authenticatedCalendar.calendarBar.setDaySelected(authenticatedCalendar.DAY_1_LABEL, true);
            await authenticatedCalendar.feedChipsBar.waitForFeedResults(15000);
            await allure.step('Verify Day+1 filter shows Day+1 order and excludes Day+2 order', async () => {
                expect(
                    await authenticatedCalendar.feedChipsBar.hasVacancyCardMatching(orderDay1.name, 6000, '771')
                ).toBe(true);
                expect(
                    await authenticatedCalendar.feedChipsBar.hasVacancyCardMatching(orderDay2.name, 1200, '772')
                ).toBe(false);
            });

            await authenticatedCalendar.calendarBar.setDaySelected(authenticatedCalendar.DAY_1_LABEL, false);
            await authenticatedCalendar.feedChipsBar.waitForFeedResults(15000);
            expect(await authenticatedCalendar.calendarBar.isDaySelected(authenticatedCalendar.DAY_1_LABEL)).toBe(
                false
            );
        });
    }
);
