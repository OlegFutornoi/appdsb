import { FeedChipsBar } from '@ds/screens/FeedChipsBar.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { CANONICAL_FEED_TAGS, UNAVAILABLE_FEED_TAGS } from '@shared/helpers/feedFiltersCases.js';

export const ALL_CHIP_TITLES = CANONICAL_FEED_TAGS.map((t) => t.title);

export const FIRST_CHIP_TITLE = ALL_CHIP_TITLES[0];

export const REMOTE_CHIP_TITLE = UNAVAILABLE_FEED_TAGS[0].title;

export const EMPTY_COMBO_CODES = ['no_experience', 'night_shift', 'own_car', 'reservation'] as const;

export const EMPTY_COMBO_CHIPS = EMPTY_COMBO_CODES.map((code) => {
    const tag = CANONICAL_FEED_TAGS.find((t) => t.code === code);
    if (!tag) {
        throw new Error(`Missing canonical feed tag for code "${code}"`);
    }
    return tag.title;
});

export const homeScreen = new HomeScreen();

export const feedChipsBar = new FeedChipsBar();
