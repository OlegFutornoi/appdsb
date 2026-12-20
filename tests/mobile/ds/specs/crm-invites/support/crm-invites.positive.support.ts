import { $, expect } from '@wdio/globals';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { MyShiftsScreen } from '@ds/screens/MyShiftsScreen.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { DsContractorSession } from '@shared/helpers/dsContractorSession.js';
import { detectOrangeBadgeInRect } from '@shared/helpers/iosBadgeDetector.js';

export interface FutureKyivDate {
    dateStr: string;
    dayOfMonth: number;
}

export function computeFutureKyivDate(daysAhead: number): FutureKyivDate {
    const target = new Date(Date.now() + daysAhead * 86_400_000);
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Kyiv',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(target);
    const year = parts.find((p) => p.type === 'year')?.value ?? '';
    const month = parts.find((p) => p.type === 'month')?.value ?? '';
    const day = parts.find((p) => p.type === 'day')?.value ?? '';
    return {
        dateStr: `${year}-${month}-${day}`,
        dayOfMonth: Number(day),
    };
}

export async function hasTasksTabBadge(expectPresent: boolean): Promise<boolean> {
    const tabEl = await $('~Завдання\nЗавдання\nЗавдання');
    const fallbackEl = (await tabEl.isDisplayed().catch(() => false))
        ? tabEl
        : await $('-ios predicate string:type == "XCUIElementTypeButton" AND label CONTAINS "Завдання"');
    await fallbackEl.waitForDisplayed({ timeout: 10_000 });
    const loc = await fallbackEl.getLocation();
    const size = await fallbackEl.getSize();
    const res = await detectOrangeBadgeInRect(
        { x: loc.x, y: loc.y, width: size.width, height: size.height },
        { expectPresent }
    );
    return res.detected;
}

export const suiteState: {
    bundleId: string;
    contractorToken: string;
    contractorId: string;
    categoryId: string;
    categoryName: string;
    secondCategoryId: string;
    secondCategoryName: string;
    cleanup: CleanupRegistry;
} = {
    bundleId: '',
    contractorToken: '',
    contractorId: '',
    categoryId: '',
    categoryName: '',
    secondCategoryId: '',
    secondCategoryName: '',
    cleanup: new CleanupRegistry(),
};

export const homeScreen = new HomeScreen();

export const myShiftsScreen = new MyShiftsScreen();

export const session = new DsContractorSession({ categoriesCount: 2 });

export async function openInvitedAndExpectBadges(): Promise<void> {
    await relaunchApp(suiteState.bundleId);
    await homeScreen.waitForLoaded();
    expect(await hasTasksTabBadge(true)).toBe(true);

    await homeScreen.openTasksTab();
    await myShiftsScreen.waitForLoaded();

    const tabBadge = await myShiftsScreen.hasInvitedTabBadge({ expectPresent: true });
    expect(tabBadge.detected).toBe(true);

    await myShiftsScreen.selectInvitedTab();
}

export async function assertAllBadgesCleared(): Promise<void> {
    await myShiftsScreen.waitForLoaded();
    const tabBadgeAfter = await myShiftsScreen.hasInvitedTabBadge({ expectPresent: false });
    expect(tabBadgeAfter.detected).toBe(false);
    expect(await hasTasksTabBadge(false)).toBe(false);
}
