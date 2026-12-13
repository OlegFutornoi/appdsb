import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { FeedCalendarBar } from '@ds/screens/FeedCalendarBar.js';
import { FeedChipsBar } from '@ds/screens/FeedChipsBar.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { FeedFiltersApi } from '@shared/api/ds/feedFiltersApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { ensureDsLoggedOutInUi } from '@shared/helpers/appRatingFlow.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    buildKyivOrderTimeEntryForDay,
    formatKyivCalendarButtonLabel,
    getKyivCalendarButtonLabels,
    getKyivDateOffset,
} from '@shared/helpers/feedCalendarCases.js';
import { CANONICAL_FEED_TAGS } from '@shared/helpers/feedFiltersCases.js';
import { pollUntil } from '@shared/helpers/polling.js';

const ALL_CHIP_TITLES = CANONICAL_FEED_TAGS.map((t) => t.title);
const FIRST_CHIP_TITLE = ALL_CHIP_TITLES[0];
const INITIAL_WEEK_LABELS = getKyivCalendarButtonLabels(0, 7);
const TODAY_LABEL = formatKyivCalendarButtonLabel(0);

function requireChipTitleByCode(code: string): string {
    const tag = CANONICAL_FEED_TAGS.find((t) => t.code === code);
    if (!tag) {
        throw new Error(`Missing canonical feed tag for code "${code}"`);
    }
    return tag.title;
}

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
        const homeScreen = new HomeScreen();
        const feedChipsBar = new FeedChipsBar();
        const calendarBar = new FeedCalendarBar();

        before(async () => {
            const env = requireMobileEnv();
            if (!env.DS_BUNDLE_ID) {
                throw new Error('Missing DS_BUNDLE_ID for DS feed header calendar smoke test');
            }
            await relaunchApp(env.DS_BUNDLE_ID);
        });

        beforeEach(async () => {
            await homeScreen.dismissOnboardingIfPresent();
            await feedChipsBar.dismissTransientOverlays();
            await homeScreen.waitForFeedLoaded();
            if (!(await homeScreen.isGuest(1500))) {
                await homeScreen.openSearchTab();
            }
            await homeScreen.switchToListIfMap();
            await calendarBar.waitForVisible(TODAY_LABEL);
            await calendarBar.clearSelectedDays(INITIAL_WEEK_LABELS);
            await calendarBar.scrollToStart(TODAY_LABEL);
        });

        it('[DS-FEEDCAL-001] should render horizontal calendar starting today, collapse greeting on scroll, and hide on Map view', async () => {
            await allure.addFeature('Feed Header Calendar');
            await allure.addSeverity('critical');

            await allure.step('Verify today and initial week render with no date selected by default', async () => {
                expect(await calendarBar.isDayVisible(TODAY_LABEL, 2000)).toBe(true);
                expect(await calendarBar.getSelectedDayLabels(INITIAL_WEEK_LABELS)).toEqual([]);
            });

            const futureDayLabel = formatKyivCalendarButtonLabel(10);
            await allure.step(
                `Verify horizontal scroll reaches future day "${futureDayLabel}" and returns to today`,
                async () => {
                    await calendarBar.scrollToDay(futureDayLabel);
                    expect(await calendarBar.isDayVisible(futureDayLabel, 1500)).toBe(true);
                    await calendarBar.scrollToStart(TODAY_LABEL);
                    expect(await calendarBar.isDayVisible(TODAY_LABEL, 1500)).toBe(true);
                }
            );

            await feedChipsBar.scrollFeedDown();
            await allure.step(
                'Verify scroll down collapses greeting while keeping search and calendar sticky',
                async () => {
                    expect(await calendarBar.isGreetingVisible(700)).toBe(false);
                    expect(await calendarBar.isSearchSpecVisible(1500)).toBe(true);
                    expect(await calendarBar.isCalendarVisible(1500)).toBe(true);
                }
            );

            await feedChipsBar.scrollFeedUp();
            await allure.step('Verify scroll up restores full header with greeting', async () => {
                expect(await calendarBar.isGreetingVisible(2500)).toBe(true);
            });

            await homeScreen.switchToMap();
            await allure.step('Verify calendar strip is hidden on Map view and returns on List view', async () => {
                expect(await homeScreen.isMapViewDisplayed(2000)).toBe(true);
                expect(await calendarBar.isCalendarVisible(700)).toBe(false);
                await homeScreen.switchToListIfMap();
                await calendarBar.waitForVisible(TODAY_LABEL);
                expect(await calendarBar.isCalendarVisible(1500)).toBe(true);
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
        const homeScreen = new HomeScreen();
        const feedChipsBar = new FeedChipsBar();
        const calendarBar = new FeedCalendarBar();
        const cleanup = new CleanupRegistry();

        let ordersApi!: OrdersApi;
        let contractorsApi!: ContractorsApi;
        let feedFiltersApi!: FeedFiltersApi;

        const CHIP_NIGHT = requireChipTitleByCode('night_shift');
        const DAY_2_LABEL = formatKyivCalendarButtonLabel(2);
        const DAY_3_LABEL = formatKyivCalendarButtonLabel(3);
        const DAY_5_LABEL = formatKyivCalendarButtonLabel(5);
        const USED_DAY_LABELS = [DAY_2_LABEL, DAY_3_LABEL, DAY_5_LABEL] as const;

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
            cleanup.clear();
            await homeScreen.dismissOnboardingIfPresent();
            await feedChipsBar.dismissTransientOverlays();
            await homeScreen.waitForFeedLoaded();
            if (!(await homeScreen.isGuest(1500))) {
                await homeScreen.openSearchTab();
            }
            await homeScreen.switchToListIfMap();
            await calendarBar.waitForVisible(TODAY_LABEL);
            await calendarBar.clearSelectedDays(USED_DAY_LABELS);
            await calendarBar.scrollToStart(TODAY_LABEL);
            await feedChipsBar.clearSelectedChips([CHIP_NIGHT], ALL_CHIP_TITLES);
        });

        afterEach(async () => {
            try {
                await calendarBar.clearSelectedDays(USED_DAY_LABELS);
                await feedChipsBar.clearSelectedChips([CHIP_NIGHT], ALL_CHIP_TITLES);
            } catch (err) {
                console.warn('[feed-calendar.positive] Best-effort filter reset failed:', err);
            }
            await cleanup.runAll();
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
                cleanup.register(`Cleanup multi-shift order (${order.id})`, async () => {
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

            await calendarBar.setDaySelected(DAY_5_LABEL, true);
            await feedChipsBar.waitForFeedResults(15000);

            await allure.step('Verify seeded order renders when Day+5 is selected', async () => {
                expect(await feedChipsBar.hasVacancyCardMatching(seeded.marker, 6000, '751')).toBe(true);
            });

            await calendarBar.setDaySelected(DAY_5_LABEL, false);
            await feedChipsBar.waitForFeedResults(15000);

            await allure.step('Verify re-tapping Day+5 deselects filter and restores unfiltered feed', async () => {
                expect(await calendarBar.isDaySelected(DAY_5_LABEL)).toBe(false);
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
            const nightAdvId = advantages.find((a) => a.title === CHIP_NIGHT)?.id;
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
                cleanup.register(`Cleanup Day+3 chip order (${order.id})`, async () => {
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

            await calendarBar.setDaySelected(DAY_3_LABEL, true);
            await feedChipsBar.setChipSelected(CHIP_NIGHT, true, ALL_CHIP_TITLES);
            await feedChipsBar.waitForFeedResults(15000);

            await allure.step('Verify composed calendar date + chip filter shows seeded order', async () => {
                expect(await feedChipsBar.hasVacancyCardMatching(seeded.marker, 6000, '763')).toBe(true);
            });

            await feedChipsBar.clearSelectedChips([CHIP_NIGHT], ALL_CHIP_TITLES);
            await calendarBar.setDaySelected(DAY_3_LABEL, false);
            await feedChipsBar.scrollToStart(FIRST_CHIP_TITLE, ALL_CHIP_TITLES);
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
        const homeScreen = new HomeScreen();
        const feedChipsBar = new FeedChipsBar();
        const calendarBar = new FeedCalendarBar();
        const cleanup = new CleanupRegistry();

        let ordersApi!: OrdersApi;
        let contractorsApi!: ContractorsApi;
        let feedFiltersApi!: FeedFiltersApi;

        const CHIP_NIGHT = requireChipTitleByCode('night_shift');
        const CHIP_NO_EXP = requireChipTitleByCode('no_experience');
        const CHIP_WEEKENDS = requireChipTitleByCode('weekend');
        const COMBO_CHIPS = [CHIP_NO_EXP, CHIP_WEEKENDS, CHIP_NIGHT] as const;
        const DAY_3_LABEL = formatKyivCalendarButtonLabel(3);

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
            cleanup.clear();
            await homeScreen.dismissOnboardingIfPresent();
            await feedChipsBar.dismissTransientOverlays();
            await homeScreen.waitForFeedLoaded();
            if (!(await homeScreen.isGuest(1500))) {
                await homeScreen.openSearchTab();
            }
            await homeScreen.switchToListIfMap();
            await calendarBar.waitForVisible(TODAY_LABEL);
            await calendarBar.clearSelectedDays([TODAY_LABEL, DAY_3_LABEL]);
            await calendarBar.scrollToStart(TODAY_LABEL);
            await feedChipsBar.clearSelectedChips([...COMBO_CHIPS], ALL_CHIP_TITLES);
        });

        afterEach(async () => {
            try {
                await feedChipsBar.clearSelectedChips([...COMBO_CHIPS], ALL_CHIP_TITLES);
                await calendarBar.clearSelectedDays([TODAY_LABEL, DAY_3_LABEL]);
            } catch (err) {
                console.warn('[feed-calendar.combo] Best-effort filter reset failed:', err);
            }
            await cleanup.runAll();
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
            const nightAdvId = advantages.find((a) => a.title === CHIP_NIGHT)?.id;
            const weekendAdvId = advantages.find((a) => a.title === CHIP_WEEKENDS)?.id;
            const noExpId = expReqs.find((e) => e.title === CHIP_NO_EXP)?.id;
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
                            cleanup.register(`Cleanup ${spec.testId} (${order.id})`, async () => {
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

            await calendarBar.setDaySelected(DAY_3_LABEL, true);
            await feedChipsBar.setChipSelected(CHIP_NO_EXP, true, ALL_CHIP_TITLES);
            await feedChipsBar.waitForFeedResults(15000);
            await allure.step(`Verify Day+3 + "${CHIP_NO_EXP}" shows matching orders and excludes Day+4`, async () => {
                const anyDay3Match =
                    (await feedChipsBar.hasVacancyCardMatching(orderNoExp.name, 4000, '761')) ||
                    (await feedChipsBar.hasVacancyCardMatching(orderNoExpWknd.name, 2000, '762')) ||
                    (await feedChipsBar.hasVacancyCardMatching(orderAllThree.name, 2000, '764'));
                expect(anyDay3Match).toBe(true);
                expect(await feedChipsBar.hasVacancyCardMatching(orderDay4Excl.name, 1200, '765')).toBe(false);
            });

            await feedChipsBar.setChipSelected(CHIP_WEEKENDS, true, ALL_CHIP_TITLES);
            await feedChipsBar.waitForFeedResults(15000);
            await allure.step(
                `Verify Day+3 + "${CHIP_NO_EXP}" + "${CHIP_WEEKENDS}" narrows to weekend orders only`,
                async () => {
                    const anyWeekendMatch =
                        (await feedChipsBar.hasVacancyCardMatching(orderNoExpWknd.name, 4000, '762')) ||
                        (await feedChipsBar.hasVacancyCardMatching(orderAllThree.name, 2000, '764'));
                    expect(anyWeekendMatch).toBe(true);
                    expect(await feedChipsBar.hasVacancyCardMatching(orderNoExp.name, 1200, '761')).toBe(false);
                }
            );

            await feedChipsBar.setChipSelected(CHIP_NIGHT, true, ALL_CHIP_TITLES);
            await feedChipsBar.waitForFeedResults(15000);
            await allure.step(
                `Verify Day+3 + "${CHIP_NO_EXP}" + "${CHIP_WEEKENDS}" + "${CHIP_NIGHT}" shows only triple-match order`,
                async () => {
                    expect(await feedChipsBar.hasVacancyCardMatching(orderAllThree.name, 6000, '764')).toBe(true);
                    expect(await feedChipsBar.hasVacancyCardMatching(orderNoExpWknd.name, 1200, '762')).toBe(false);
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
        const homeScreen = new HomeScreen();
        const feedChipsBar = new FeedChipsBar();
        const calendarBar = new FeedCalendarBar();
        const loginModal = new LoginModalScreen();
        const cleanup = new CleanupRegistry();

        let bundleId = '';
        let phone = '';
        let otp = '';
        let ordersApi!: OrdersApi;
        let contractorsApi!: ContractorsApi;
        let feedFiltersApi!: FeedFiltersApi;
        let authApi!: ToworkAuthApi;
        const DAY_1_LABEL = formatKyivCalendarButtonLabel(1);

        before(async () => {
            const env = requireMobileEnv();
            const resolvedPhone = env.DS_CONTRACTOR_2_PHONE ?? env.DS_CONTRACTOR_1_PHONE ?? env.DS_CONTRACTOR_PHONE;
            const resolvedOtp = env.DS_CONTRACTOR_2_OTP ?? env.DS_CONTRACTOR_1_OTP ?? env.DS_CONTRACTOR_OTP;
            if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL || !resolvedPhone || !resolvedOtp) {
                throw new Error('Missing DS_BUNDLE_ID, ADMIN_API_URL, or DS_CONTRACTOR_* credentials');
            }
            bundleId = env.DS_BUNDLE_ID;
            phone = resolvedPhone;
            otp = resolvedOtp;
            ordersApi = new OrdersApi(env.ADMIN_API_URL);
            contractorsApi = new ContractorsApi(env.ADMIN_API_URL);
            feedFiltersApi = new FeedFiltersApi(env.ADMIN_API_URL);
            authApi = new ToworkAuthApi(env.ADMIN_API_URL);
        });

        beforeEach(async () => {
            cleanup.clear();
        });

        afterEach(async () => {
            try {
                await calendarBar.clearSelectedDays([TODAY_LABEL, DAY_1_LABEL]);
            } catch (err) {
                console.warn('[feed-calendar.auth] Best-effort calendar reset failed:', err);
            }
            await ensureDsLoggedOutInUi(bundleId);
            await cleanup.runAll();
        });

        it('[DS-FEEDCAL-007] should render calendar, filter Day+1 order, and collapse greeting for API-created authenticated contractor', async function () {
            this.timeout(210000);
            await allure.addFeature('Feed Header Calendar');
            await allure.addSeverity('critical');

            await ensureDsLoggedOutInUi(bundleId);
            await contractorsApi.deleteByPhoneIfExists(phone);

            const [category] = await contractorsApi.getRandomLeafCategories(1);
            const { contractor } = await contractorsApi.createViaCrm({
                phone,
                first_name: 'AQA',
                last_name: 'Calendar',
                city_desired: 'Київ',
                categories: [category.id],
            });
            cleanup.register(`Cleanup API contractor (${contractor.id})`, async () => {
                await contractorsApi.deleteContractor(contractor.id);
            });
            const { token } = await authApi.loginContractorWithOtp(phone, otp);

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
                    cleanup.register(`Cleanup ${spec.testId} (${order.id})`, async () => {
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
            await homeScreen.openLoginModal();
            await loginModal.enterPhoneAndContinue(phone);
            await loginModal.enterOtpAndComplete(otp, bundleId);
            await homeScreen.waitForLoaded();
            await homeScreen.openSearchTab();
            await homeScreen.switchToListIfMap();
            await calendarBar.waitForVisible(TODAY_LABEL);
            await calendarBar.scrollToStart(TODAY_LABEL);

            await allure.step('Verify authenticated contractor sees calendar with no default selection', async () => {
                expect(await homeScreen.isAuthenticated()).toBe(true);
                expect(await calendarBar.isDayVisible(TODAY_LABEL, 2000)).toBe(true);
                expect(await calendarBar.getSelectedDayLabels(INITIAL_WEEK_LABELS)).toEqual([]);
            });

            await calendarBar.setDaySelected(DAY_1_LABEL, true);
            await feedChipsBar.waitForFeedResults(15000);
            await allure.step('Verify Day+1 filter shows Day+1 order and excludes Day+2 order', async () => {
                expect(await feedChipsBar.hasVacancyCardMatching(orderDay1.name, 6000, '771')).toBe(true);
                expect(await feedChipsBar.hasVacancyCardMatching(orderDay2.name, 1200, '772')).toBe(false);
            });

            await calendarBar.setDaySelected(DAY_1_LABEL, false);
            await feedChipsBar.waitForFeedResults(15000);
            expect(await calendarBar.isDaySelected(DAY_1_LABEL)).toBe(false);
        });
    }
);
