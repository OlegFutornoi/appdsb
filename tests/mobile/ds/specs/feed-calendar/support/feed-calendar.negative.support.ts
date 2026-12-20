import { FeedCalendarBar } from '@ds/screens/FeedCalendarBar.js';
import { FeedChipsBar } from '@ds/screens/FeedChipsBar.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { formatKyivCalendarButtonLabel, getKyivCalendarButtonLabels } from '@shared/helpers/feedCalendarCases.js';

export const INITIAL_WEEK_LABELS = getKyivCalendarButtonLabels(0, 7);

export const TODAY_LABEL = formatKyivCalendarButtonLabel(0);

export const DAY_1_LABEL = formatKyivCalendarButtonLabel(1);

export const suiteState: { bundleId: string; selectedEmptyDayLabel: string } = {
    bundleId: '',
    selectedEmptyDayLabel: '',
};

export const homeScreen = new HomeScreen();

export const feedChipsBar = new FeedChipsBar();

export const calendarBar = new FeedCalendarBar();
