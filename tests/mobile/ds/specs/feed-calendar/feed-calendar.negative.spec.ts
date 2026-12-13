import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { FeedCalendarBar } from '@ds/screens/FeedCalendarBar.js';
import { FeedChipsBar } from '@ds/screens/FeedChipsBar.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { FeedFiltersApi } from '@shared/api/ds/feedFiltersApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import {
    formatKyivCalendarButtonLabel,
    getKyivCalendarButtonLabels,
    getKyivDateOffset,
} from '@shared/helpers/feedCalendarCases.js';

const INITIAL_WEEK_LABELS = getKyivCalendarButtonLabels(0, 7);
const TODAY_LABEL = formatKyivCalendarButtonLabel(0);
const DAY_1_LABEL = formatKyivCalendarButtonLabel(1);

describe(
    [
        'DS Feed Header Calendar (Negative & Boundary) — https://redmine.eco-n-tech.co.uk/issues/23555',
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
        const calendarBar = new FeedCalendarBar();
        let bundleId = '';
        let feedFiltersApi!: FeedFiltersApi;
        let selectedEmptyDayLabel = '';

        before(async () => {
            const env = requireMobileEnv();
            if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL) {
                throw new Error('Missing DS_BUNDLE_ID or ADMIN_API_URL for DS feed calendar negative verification');
            }
            bundleId = env.DS_BUNDLE_ID;
            feedFiltersApi = new FeedFiltersApi(env.ADMIN_API_URL);
            await relaunchApp(bundleId);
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
            await calendarBar.clearSelectedDays([...INITIAL_WEEK_LABELS, DAY_1_LABEL]);
            if (selectedEmptyDayLabel) {
                await calendarBar.clearSelectedDays([selectedEmptyDayLabel]);
            }
            await calendarBar.scrollToStart(TODAY_LABEL);
        });

        afterEach(async () => {
            try {
                if (selectedEmptyDayLabel) {
                    await calendarBar.clearSelectedDays([selectedEmptyDayLabel]);
                }
                await calendarBar.clearSelectedDays([DAY_1_LABEL]);
                await calendarBar.scrollToStart(TODAY_LABEL);
            } catch (err) {
                console.warn('[feed-calendar.negative] Best-effort calendar reset failed:', err);
            }
        });

        it('[DS-FEEDCAL-004] should show empty state without Ukraine-wide fallback or subscription banner and recover on deselect', async () => {
            await allure.addFeature('Feed Header Calendar');
            await allure.addSeverity('normal');

            let emptyOffset = -1;
            for (const offset of [25, 30, 35, 45, 60, 75]) {
                const page = await feedFiltersApi.listOpenOrders({ shift_date: getKyivDateOffset(offset) });
                if (page.count === 0) {
                    emptyOffset = offset;
                    break;
                }
            }
            expect(emptyOffset).toBeGreaterThan(0);

            selectedEmptyDayLabel = formatKyivCalendarButtonLabel(emptyOffset);
            await calendarBar.setDaySelected(selectedEmptyDayLabel, true);
            const outcome = await feedChipsBar.waitForFeedSettled();

            await allure.step('Verify empty state renders without subscription banner', async () => {
                expect(outcome).toBe('empty');
                expect(await feedChipsBar.isEmptyStateDisplayed(2000)).toBe(true);
                expect(await feedChipsBar.isSubscriptionUiVisible(800)).toBe(false);
            });

            await calendarBar.setDaySelected(selectedEmptyDayLabel, false);
            await feedChipsBar.waitForFeedResults(15000);

            await allure.step('Verify feed recovers after deselecting empty calendar date', async () => {
                expect(await feedChipsBar.isEmptyStateDisplayed(800)).toBe(false);
            });
        });

        it('[DS-FEEDCAL-005] should reset selected calendar date cleanly on app relaunch without stale selection', async () => {
            await allure.addFeature('Feed Header Calendar');
            await allure.addSeverity('normal');

            await calendarBar.setDaySelected(DAY_1_LABEL, true);
            expect(await calendarBar.isDaySelected(DAY_1_LABEL)).toBe(true);

            await relaunchApp(bundleId);
            await homeScreen.dismissOnboardingIfPresent();
            await feedChipsBar.dismissTransientOverlays();
            await homeScreen.waitForFeedLoaded();
            await homeScreen.switchToListIfMap();
            await calendarBar.waitForVisible(TODAY_LABEL);

            await allure.step('Verify no stale/previous calendar date remains selected after relaunch', async () => {
                expect(await calendarBar.getSelectedDayLabels(INITIAL_WEEK_LABELS)).toEqual([]);
            });
        });
    }
);
