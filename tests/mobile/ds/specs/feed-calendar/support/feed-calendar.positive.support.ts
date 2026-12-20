import { FeedCalendarBar } from '@ds/screens/FeedCalendarBar.js';
import { FeedChipsBar } from '@ds/screens/FeedChipsBar.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { formatKyivCalendarButtonLabel, getKyivCalendarButtonLabels } from '@shared/helpers/feedCalendarCases.js';
import { CANONICAL_FEED_TAGS } from '@shared/helpers/feedFiltersCases.js';

export const ALL_CHIP_TITLES = CANONICAL_FEED_TAGS.map((t) => t.title);

export const FIRST_CHIP_TITLE = ALL_CHIP_TITLES[0];

export const INITIAL_WEEK_LABELS = getKyivCalendarButtonLabels(0, 7);

export const TODAY_LABEL = formatKyivCalendarButtonLabel(0);

export function requireChipTitleByCode(code: string): string {
    const tag = CANONICAL_FEED_TAGS.find((t) => t.code === code);
    if (!tag) {
        throw new Error(`Missing canonical feed tag for code "${code}"`);
    }
    return tag.title;
}

function createCalendarLayout() {
    const homeScreen = new HomeScreen();

    const feedChipsBar = new FeedChipsBar();

    const calendarBar = new FeedCalendarBar();
    return { homeScreen, feedChipsBar, calendarBar };
}

export const calendarLayout = createCalendarLayout();

function createDateAndShiftFiltering() {
    const homeScreen = new HomeScreen();

    const feedChipsBar = new FeedChipsBar();

    const calendarBar = new FeedCalendarBar();

    const cleanup = new CleanupRegistry();

    const CHIP_NIGHT = requireChipTitleByCode('night_shift');

    const DAY_2_LABEL = formatKyivCalendarButtonLabel(2);

    const DAY_3_LABEL = formatKyivCalendarButtonLabel(3);

    const DAY_5_LABEL = formatKyivCalendarButtonLabel(5);

    const USED_DAY_LABELS = [DAY_2_LABEL, DAY_3_LABEL, DAY_5_LABEL] as const;
    return { cleanup, homeScreen, feedChipsBar, calendarBar, USED_DAY_LABELS, CHIP_NIGHT, DAY_5_LABEL, DAY_3_LABEL };
}

export const dateAndShiftFiltering = createDateAndShiftFiltering();

function createCombinedChipFiltering() {
    const homeScreen = new HomeScreen();

    const feedChipsBar = new FeedChipsBar();

    const calendarBar = new FeedCalendarBar();

    const cleanup = new CleanupRegistry();

    const CHIP_NIGHT = requireChipTitleByCode('night_shift');

    const CHIP_NO_EXP = requireChipTitleByCode('no_experience');

    const CHIP_WEEKENDS = requireChipTitleByCode('weekend');

    const COMBO_CHIPS = [CHIP_NO_EXP, CHIP_WEEKENDS, CHIP_NIGHT] as const;

    const DAY_3_LABEL = formatKyivCalendarButtonLabel(3);
    return {
        cleanup,
        homeScreen,
        feedChipsBar,
        calendarBar,
        DAY_3_LABEL,
        COMBO_CHIPS,
        CHIP_NIGHT,
        CHIP_WEEKENDS,
        CHIP_NO_EXP,
    };
}

export const combinedChipFiltering = createCombinedChipFiltering();

function createAuthenticatedCalendar() {
    const suiteState: { bundleId: string; phone: string; otp: string } = { bundleId: '', phone: '', otp: '' };

    const homeScreen = new HomeScreen();

    const feedChipsBar = new FeedChipsBar();

    const calendarBar = new FeedCalendarBar();

    const loginModal = new LoginModalScreen();

    const cleanup = new CleanupRegistry();

    const DAY_1_LABEL = formatKyivCalendarButtonLabel(1);
    return { cleanup, calendarBar, DAY_1_LABEL, homeScreen, loginModal, feedChipsBar, suiteState };
}

export const authenticatedCalendar = createAuthenticatedCalendar();
