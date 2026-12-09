import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { FeedChipsBar } from '@ds/screens/FeedChipsBar.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { FeedFiltersApi } from '@shared/api/ds/feedFiltersApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { sendToBackgroundAndResume } from '@shared/helpers/deviceState.js';
import { CANONICAL_FEED_TAGS } from '@shared/helpers/feedFiltersCases.js';
import { pollUntil } from '@shared/helpers/polling.js';

const ALL_CHIP_TITLES = CANONICAL_FEED_TAGS.map((t) => t.title);
const FIRST_CHIP_TITLE = ALL_CHIP_TITLES[0];

function requireChipTitleByCode(code: string): string {
    const tag = CANONICAL_FEED_TAGS.find((t) => t.code === code);
    if (!tag) {
        throw new Error(`Missing canonical feed tag for code "${code}"`);
    }
    return tag.title;
}

describe(
    [
        'DS Feed Quick Filter Chips — Parity, Scroll & Map Visibility — https://redmine.eco-n-tech.co.uk/issues/23554',
        '@ds', // product
        '@prod_safe', // safety
        '@smoke', // level
        '@positive', // type
        '@orders', // feature
    ].join(' '),
    () => {
        const homeScreen = new HomeScreen();
        const feedChipsBar = new FeedChipsBar();
        let bundleId = '';
        let feedFiltersApi!: FeedFiltersApi;

        before(async () => {
            const env = requireMobileEnv();
            if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL) {
                throw new Error('Missing DS_BUNDLE_ID or ADMIN_API_URL for DS feed chips BE parity check');
            }
            bundleId = env.DS_BUNDLE_ID;
            feedFiltersApi = new FeedFiltersApi(env.ADMIN_API_URL);
            await relaunchApp(bundleId);
        });

        beforeEach(async () => {
            await homeScreen.dismissOnboardingIfPresent();
            await feedChipsBar.dismissTransientOverlays();
            await homeScreen.waitForFeedLoaded();
            const isGuest = await homeScreen.isGuest(1500);
            if (!isGuest) {
                await homeScreen.openSearchTab();
            }
            await homeScreen.switchToListIfMap();
            await feedChipsBar.waitForAnyChipVisible(ALL_CHIP_TITLES);
            await feedChipsBar.scrollToStart(FIRST_CHIP_TITLE, ALL_CHIP_TITLES);
            await feedChipsBar.clearSelectedChips(ALL_CHIP_TITLES.slice(0, 3), ALL_CHIP_TITLES);
        });

        it('[DS-FEEDCHIPS-001] should render all BE chips in exact order, hide on scroll down, and hide on Map view', async () => {
            await allure.addFeature('Feed Quick Filter Chips');
            await allure.addSeverity('critical');

            const beFilters = await allure.step('Fetch canonical chip list from BE feed-filters endpoint', async () => {
                return feedFiltersApi.getFeedFilters();
            });
            const expectedOrder = beFilters.tags.map((t) => ({
                title: t.title,
                enabled: t.is_available,
            }));
            const expectedTitles = expectedOrder.map((t) => t.title);

            const observed = await feedChipsBar.collectAllChipsInOrder(expectedTitles);
            await allure.step('Verify UI chip titles, order, and enabled states match BE 1:1', () => {
                expect(observed).toEqual(expectedOrder);
            });

            await feedChipsBar.scrollFeedDown();
            await allure.step('Verify chips hide when scrolling down the feed list', async () => {
                expect(await feedChipsBar.isAnyChipVisible(expectedTitles, 700)).toBe(false);
            });

            await feedChipsBar.scrollFeedUp();
            await allure.step('Verify chips reappear when scrolling back up', async () => {
                await feedChipsBar.waitForVisible(FIRST_CHIP_TITLE, 8000);
                expect(await feedChipsBar.isChipVisible(FIRST_CHIP_TITLE, 1500)).toBe(true);
            });

            await homeScreen.switchToMap();
            await allure.step('Verify chips are NOT displayed on Map view', async () => {
                expect(await homeScreen.isMapViewDisplayed(2000)).toBe(true);
                expect(await feedChipsBar.isAnyChipVisible(expectedTitles, 700)).toBe(false);
            });

            await homeScreen.switchToListIfMap();
            await allure.step('Verify chips return when switching back to List view', async () => {
                await feedChipsBar.waitForVisible(FIRST_CHIP_TITLE, 8000);
                expect(await feedChipsBar.isChipVisible(FIRST_CHIP_TITLE, 1500)).toBe(true);
            });
        });
    }
);

describe(
    [
        'DS Feed Quick Filter Chips — Single, Multi-Select & Combined Filtering — https://redmine.eco-n-tech.co.uk/issues/23554',
        '@ds', // product
        '@mutating', // safety
        '@regression', // level
        '@positive', // type
        '@orders', // feature
    ].join(' '),
    () => {
        const homeScreen = new HomeScreen();
        const feedChipsBar = new FeedChipsBar();
        const cleanup = new CleanupRegistry();

        let bundleId = '';
        let ordersApi!: OrdersApi;
        let contractorsApi!: ContractorsApi;
        let feedFiltersApi!: FeedFiltersApi;

        const CHIP_NIGHT = requireChipTitleByCode('night_shift');
        const CHIP_HOUSING = requireChipTitleByCode('housing');
        const CHIP_OWN_CAR = requireChipTitleByCode('own_car');
        const USED_CHIPS = [CHIP_NIGHT, CHIP_HOUSING, CHIP_OWN_CAR] as const;

        before(async () => {
            const env = requireMobileEnv();
            if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL) {
                throw new Error('Missing DS_BUNDLE_ID or ADMIN_API_URL');
            }
            bundleId = env.DS_BUNDLE_ID;
            ordersApi = new OrdersApi(env.ADMIN_API_URL);
            contractorsApi = new ContractorsApi(env.ADMIN_API_URL);
            feedFiltersApi = new FeedFiltersApi(env.ADMIN_API_URL);
            await relaunchApp(bundleId);
        });

        beforeEach(async () => {
            cleanup.clear();
            await homeScreen.dismissOnboardingIfPresent();
            await feedChipsBar.dismissTransientOverlays();
            await homeScreen.waitForFeedLoaded();
            const isGuest = await homeScreen.isGuest(1500);
            if (!isGuest) {
                await homeScreen.openSearchTab();
            }
            await homeScreen.switchToListIfMap();
            await feedChipsBar.waitForAnyChipVisible(ALL_CHIP_TITLES);
            await feedChipsBar.scrollToStart(FIRST_CHIP_TITLE, ALL_CHIP_TITLES);
            await feedChipsBar.clearSelectedChips(USED_CHIPS, ALL_CHIP_TITLES);
        });

        afterEach(async () => {
            try {
                await feedChipsBar.clearSelectedChips(USED_CHIPS, ALL_CHIP_TITLES);
            } catch (err) {
                console.warn('[feed-chips.positive] Best-effort chip reset failed:', err);
            }
            await cleanup.runAll();
        });

        it('[DS-FEEDCHIPS-002] should filter feed by single chip, multi-select AND chips, work with sorting, and survive background resume', async function () {
            this.timeout(180000);
            await allure.addFeature('Feed Quick Filter Chips');
            await allure.addSeverity('critical');

            const [advantages, keyReqs, leafCategories] = await allure.step(
                'Resolve HR dictionaries and distinct leaf categories for seeded orders',
                async () => {
                    const advs = await feedFiltersApi.listOrderAdvantages('hr');
                    const keys = await feedFiltersApi.listKeyRequirements('hr');
                    const cats = await contractorsApi.getRandomLeafCategories(2);
                    return [advs, keys, cats] as const;
                }
            );

            const nightAdvId = advantages.find((a) => a.title === CHIP_NIGHT)?.id;
            const housingAdvId = advantages.find((a) => a.title === CHIP_HOUSING)?.id;
            const ownCarKeyId = keyReqs.find((k) => k.title === CHIP_OWN_CAR)?.id;
            expect(nightAdvId).toBeTruthy();
            expect(housingAdvId).toBeTruthy();
            expect(ownCarKeyId).toBeTruthy();
            expect(leafCategories.length).toBeGreaterThanOrEqual(2);

            const rateOrderA = '731';
            const rateOrderB = '742';

            const orderA = await allure.step('Seed active Order A (Нічні зміни + З проживанням)', async () => {
                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: leafCategories[0].id,
                    categoryName: leafCategories[0].name,
                    testId: 'DS-FEEDCHIPS-002-A',
                    hourlyRate: rateOrderA,
                    extraPayloadFields: {
                        order_advantages: [nightAdvId as string, housingAdvId as string],
                    },
                });
                cleanup.register(`Cleanup Order A (${order.id})`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(order.id, 'active');
                return order;
            });

            const orderB = await allure.step('Seed active Order B (Своє авто only)', async () => {
                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: leafCategories[1].id,
                    categoryName: leafCategories[1].name,
                    testId: 'DS-FEEDCHIPS-002-B',
                    hourlyRate: rateOrderB,
                    extraPayloadFields: {
                        key_requirements: [ownCarKeyId as string],
                    },
                });
                cleanup.register(`Cleanup Order B (${order.id})`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(order.id, 'active');
                return order;
            });

            await allure.step('Wait until both seeded orders are indexed in BE open feed', async () => {
                await pollUntil(
                    async () => {
                        const nightFeed = await feedFiltersApi.listOpenOrders({ tags: ['night_shift', 'housing'] });
                        const carFeed = await feedFiltersApi.listOpenOrders({ tags: ['own_car'] });
                        return (
                            nightFeed.results.some((o) => o.id === orderA.id) &&
                            carFeed.results.some((o) => o.id === orderB.id)
                        );
                    },
                    { timeoutMs: 20000, intervalMs: 1000, description: 'Seeded orders visible in BE open feed' }
                );
            });

            // Relaunch app so feed picks up freshly seeded orders cleanly
            await relaunchApp(bundleId);
            await homeScreen.waitForLoaded();
            await feedChipsBar.dismissTransientOverlays();
            await homeScreen.switchToListIfMap();
            await feedChipsBar.waitForVisible(FIRST_CHIP_TITLE);

            // 1. Single chip filter: "Нічні зміни"
            await feedChipsBar.setChipSelected(CHIP_NIGHT, true, ALL_CHIP_TITLES);
            const singleOutcome = await feedChipsBar.waitForFeedSettled();
            await allure.step('Verify single chip "Нічні зміни" shows Order A and excludes Order B', async () => {
                expect(singleOutcome).toBe('results');
                expect(await feedChipsBar.isChipSelected(CHIP_NIGHT)).toBe(true);
                expect(await feedChipsBar.hasVacancyCardMatching(rateOrderA, 4000, leafCategories[0].name)).toBe(true);
                expect(await feedChipsBar.hasVacancyCardMatching(rateOrderB, 1000, leafCategories[1].name)).toBe(false);
            });

            // 2. Multi-select AND: "Нічні зміни" + "З проживанням"
            await feedChipsBar.setChipSelected(CHIP_HOUSING, true, ALL_CHIP_TITLES);
            const multiOutcome = await feedChipsBar.waitForFeedSettled();
            await allure.step(
                'Verify multi-select ("Нічні зміни" + "З проживанням") keeps Order A visible',
                async () => {
                    expect(multiOutcome).toBe('results');
                    expect(await feedChipsBar.isChipSelected(CHIP_HOUSING)).toBe(true);
                    expect(await feedChipsBar.hasVacancyCardMatching(rateOrderA, 4000, leafCategories[0].name)).toBe(
                        true
                    );
                    expect(await feedChipsBar.hasVacancyCardMatching(rateOrderB, 1000, leafCategories[1].name)).toBe(
                        false
                    );
                }
            );

            // 3. Works together with existing feed sorting control (Journal #125513 #8)
            await feedChipsBar.selectSortOrder('Винагорода');
            await feedChipsBar.waitForFeedSettled();
            await allure.step('Verify selected chips remain active alongside feed sort order', async () => {
                expect(await feedChipsBar.isChipSelected(CHIP_HOUSING)).toBe(true);
                expect(await feedChipsBar.hasVacancyCardMatching(rateOrderA, 4000, leafCategories[0].name)).toBe(true);
                expect(await feedChipsBar.hasVacancyCardMatching(rateOrderB, 1000, leafCategories[1].name)).toBe(false);
            });
            await feedChipsBar.selectSortOrder('Початок');
            await feedChipsBar.waitForFeedSettled();

            // 4. Survives background/resume interruption (check currently visible selected chip + re-attach tab tree)
            await sendToBackgroundAndResume(2);
            await allure.step('Verify selected chip state survives background/resume', async () => {
                expect(await feedChipsBar.isChipSelected(CHIP_HOUSING)).toBe(true);
            });
            // Switch tab away & back to verify persistence across tab navigation and keep XCUITest visibility fresh
            await homeScreen.openTasksTab();
            await homeScreen.openSearchTab();
            await feedChipsBar.waitForAnyChipVisible(ALL_CHIP_TITLES, 10000);
            await allure.step('Verify selected chip and filtered order persist after tab round-trip', async () => {
                expect(await feedChipsBar.hasVacancyCardMatching(rateOrderA, 4000, leafCategories[0].name)).toBe(true);
            });

            // 5. Add non-matching chip "Своє авто" -> Order A excluded
            await feedChipsBar.setChipSelected(CHIP_OWN_CAR, true, ALL_CHIP_TITLES);
            await feedChipsBar.waitForFeedSettled();
            await allure.step('Verify adding non-matching chip "Своє авто" excludes Order A', async () => {
                expect(await feedChipsBar.isChipSelected(CHIP_OWN_CAR)).toBe(true);
                expect(await feedChipsBar.hasVacancyCardMatching(rateOrderA, 1500, leafCategories[0].name)).toBe(false);
            });

            // 6. Deselect all chips -> feed restores results
            await feedChipsBar.clearSelectedChips(USED_CHIPS, ALL_CHIP_TITLES);
            await feedChipsBar.scrollToChip(CHIP_NIGHT, ALL_CHIP_TITLES);
            const restoredOutcome = await feedChipsBar.waitForFeedSettled();
            await allure.step('Verify deselecting all chips restores active feed results', async () => {
                expect(restoredOutcome).toBe('results');
                expect(await feedChipsBar.isChipSelected(CHIP_NIGHT)).toBe(false);
            });
        });
    }
);
