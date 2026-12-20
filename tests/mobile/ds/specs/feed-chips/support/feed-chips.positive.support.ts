import { FeedChipsBar } from '@ds/screens/FeedChipsBar.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { CANONICAL_FEED_TAGS } from '@shared/helpers/feedFiltersCases.js';

export const ALL_CHIP_TITLES = CANONICAL_FEED_TAGS.map((t) => t.title);

export const FIRST_CHIP_TITLE = ALL_CHIP_TITLES[0];

export function requireChipTitleByCode(code: string): string {
    const tag = CANONICAL_FEED_TAGS.find((t) => t.code === code);
    if (!tag) {
        throw new Error(`Missing canonical feed tag for code "${code}"`);
    }
    return tag.title;
}

function createChipAvailability() {
    const suiteState: { bundleId: string } = { bundleId: '' };

    const homeScreen = new HomeScreen();

    const feedChipsBar = new FeedChipsBar();
    return { homeScreen, feedChipsBar, suiteState };
}

export const chipAvailability = createChipAvailability();

function createCombinedChipFiltering() {
    const suiteState: { bundleId: string } = { bundleId: '' };

    const homeScreen = new HomeScreen();

    const feedChipsBar = new FeedChipsBar();

    const cleanup = new CleanupRegistry();

    const CHIP_NIGHT = requireChipTitleByCode('night_shift');

    const CHIP_HOUSING = requireChipTitleByCode('housing');

    const CHIP_OWN_CAR = requireChipTitleByCode('own_car');

    const USED_CHIPS = [CHIP_NIGHT, CHIP_HOUSING, CHIP_OWN_CAR] as const;
    return { cleanup, homeScreen, feedChipsBar, USED_CHIPS, CHIP_NIGHT, CHIP_HOUSING, CHIP_OWN_CAR, suiteState };
}

export const combinedChipFiltering = createCombinedChipFiltering();
