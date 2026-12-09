import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { FeedChipsBar } from '@ds/screens/FeedChipsBar.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { FeedFiltersApi } from '@shared/api/ds/feedFiltersApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { CANONICAL_FEED_TAGS, UNAVAILABLE_FEED_TAGS } from '@shared/helpers/feedFiltersCases.js';

const ALL_CHIP_TITLES = CANONICAL_FEED_TAGS.map((t) => t.title);
const FIRST_CHIP_TITLE = ALL_CHIP_TITLES[0];
const REMOTE_CHIP_TITLE = UNAVAILABLE_FEED_TAGS[0].title;
const EMPTY_COMBO_CODES = ['no_experience', 'night_shift', 'own_car', 'reservation'] as const;
const EMPTY_COMBO_CHIPS = EMPTY_COMBO_CODES.map((code) => {
    const tag = CANONICAL_FEED_TAGS.find((t) => t.code === code);
    if (!tag) {
        throw new Error(`Missing canonical feed tag for code "${code}"`);
    }
    return tag.title;
});

describe(
    [
        'DS Feed Quick Filter Chips (Negative & Boundary) — https://redmine.eco-n-tech.co.uk/issues/23554',
        '@ds', // product
        '@prod_safe', // safety
        '@regression', // level
        '@negative', // type
        '@boundary', // type
        '@orders', // feature
    ].join(' '),
    () => {
        const homeScreen = new HomeScreen();
        const feedChipsBar = new FeedChipsBar();
        let feedFiltersApi!: FeedFiltersApi;

        before(async () => {
            const env = requireMobileEnv();
            if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL) {
                throw new Error('Missing DS_BUNDLE_ID or ADMIN_API_URL for DS feed chips negative verification');
            }
            feedFiltersApi = new FeedFiltersApi(env.ADMIN_API_URL);
            await relaunchApp(env.DS_BUNDLE_ID);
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
            await feedChipsBar.clearSelectedChips(EMPTY_COMBO_CHIPS, ALL_CHIP_TITLES);
        });

        afterEach(async () => {
            try {
                await feedChipsBar.clearSelectedChips(EMPTY_COMBO_CHIPS, ALL_CHIP_TITLES);
                await feedChipsBar.scrollToStart(FIRST_CHIP_TITLE, ALL_CHIP_TITLES);
            } catch (err) {
                console.warn('[feed-chips.negative] Best-effort chip reset failed:', err);
            }
        });

        it('[DS-FEEDCHIPS-003] should render unavailable "Віддалена робота" chip disabled, ignore taps, and omit out-of-scope subscription UI', async () => {
            await allure.addFeature('Feed Quick Filter Chips');
            await allure.addSeverity('normal');

            const initialOutcome = await feedChipsBar.waitForFeedSettled();

            await feedChipsBar.scrollToChip(REMOTE_CHIP_TITLE, ALL_CHIP_TITLES);
            await allure.step(`Verify "${REMOTE_CHIP_TITLE}" is visible and natively disabled`, async () => {
                expect(await feedChipsBar.isChipVisible(REMOTE_CHIP_TITLE, 2000)).toBe(true);
                expect(await feedChipsBar.isChipEnabled(REMOTE_CHIP_TITLE)).toBe(false);
                expect(await feedChipsBar.isChipSelected(REMOTE_CHIP_TITLE)).toBe(false);
            });

            await feedChipsBar.tapChip(REMOTE_CHIP_TITLE, ALL_CHIP_TITLES);
            await allure.step('Verify tapping disabled chip does not select it or alter feed state', async () => {
                expect(await feedChipsBar.isChipSelected(REMOTE_CHIP_TITLE)).toBe(false);
                expect(await feedChipsBar.isChipEnabled(REMOTE_CHIP_TITLE)).toBe(false);
                expect(await feedChipsBar.waitForFeedSettled()).toBe(initialOutcome);
            });

            await allure.step('Verify out-of-scope subscription CTA is not rendered on the feed', async () => {
                expect(await feedChipsBar.isSubscriptionUiVisible(800)).toBe(false);
            });
        });

        it('[DS-FEEDCHIPS-004] should show empty state for zero-match multi-chip combination and recover on deselect', async () => {
            await allure.addFeature('Feed Quick Filter Chips');
            await allure.addSeverity('normal');

            const beCheck = await allure.step('Confirm zero matches on BE for 4-chip intersection', async () => {
                return feedFiltersApi.listOpenOrders({ tags: EMPTY_COMBO_CODES });
            });
            expect(beCheck.count).toBe(0);

            for (const title of EMPTY_COMBO_CHIPS) {
                await feedChipsBar.setChipSelected(title, true, ALL_CHIP_TITLES);
            }

            const outcome = await feedChipsBar.waitForFeedSettled();
            await allure.step('Verify empty state ("Результатів не знайдено") is rendered cleanly', async () => {
                expect(outcome).toBe('empty');
                expect(await feedChipsBar.isEmptyStateDisplayed(2000)).toBe(true);
            });

            await feedChipsBar.clearSelectedChips(EMPTY_COMBO_CHIPS, ALL_CHIP_TITLES);
            await feedChipsBar.waitForFeedResults(15000);
            await allure.step('Verify deselecting all chips restores feed cleanly', async () => {
                expect(await feedChipsBar.isEmptyStateDisplayed(800)).toBe(false);
            });
        });
    }
);
