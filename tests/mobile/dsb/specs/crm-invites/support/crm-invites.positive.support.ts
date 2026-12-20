import { DsbHomeScreen } from '@dsb/screens/DsbHomeScreen.js';
import { DsbLoginScreen } from '@dsb/screens/DsbLoginScreen.js';
import { DsbTasksScreen } from '@dsb/screens/DsbTasksScreen.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';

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

export const suiteState: {
    envName: 'dev' | 'staging' | 'prod';
    bundleId: string;
    contractorToken: string;
    contractorId: string;
    contractorPhone: string;
    contractorOtp: string;
    categoryId: string;
    categoryName: string;
    hourlyRate: string;
    cleanup: CleanupRegistry;
} = {
    envName: 'dev',
    bundleId: '',
    contractorToken: '',
    contractorId: '',
    contractorPhone: '',
    contractorOtp: '',
    categoryId: '',
    categoryName: '',
    hourlyRate: '',
    cleanup: new CleanupRegistry(),
};

export const dsbLogin = new DsbLoginScreen();

export const dsbHome = new DsbHomeScreen();

export const dsbTasks = new DsbTasksScreen();

export async function clearPendingInvites(invitesApi: InvitesApi): Promise<void> {
    const page = await invitesApi.listMobileInvites(suiteState.contractorToken);
    for (const inv of page.results.filter((i) => i.status === 'invited')) {
        await invitesApi.rejectInviteAsContractor(suiteState.contractorToken, inv.invite_id, 'AQATEST pre-test reset');
    }
}

/**
 * Refreshes DSB cleanly without unnecessary cold restarts:
 * switches to "Пошук" tab and waits for the orange badge on "Завдання".
 * Falls back to a single `relaunchApp` only if the app did not auto-refresh on tab switch.
 */
export async function refreshAndExpectTasksBadge(log: E2eTelemetry, stepNo: number): Promise<void> {
    if (await dsbHome.isAuthenticated(3000)) {
        await dsbHome.openSearchTab();
        const badge = await dsbHome.hasTasksTabInviteBadge({
            expectPresent: true,
            sampleCount: 14,
        });
        if (badge.detected) {
            return;
        }
    }

    await relaunchApp(suiteState.bundleId);
    await dsbHome.waitForLoaded(25_000);
    const badgeAfterRelaunch = await dsbHome.hasTasksTabInviteBadge({
        expectPresent: true,
        sampleCount: 16,
    });
    if (!badgeAfterRelaunch.detected) {
        log.logFail(stepNo, 'Orange pulsing badge missing on "Завдання" bottom tab');
    }
}

export async function openOffersAndExpectBadge(log: E2eTelemetry, stepNo: number): Promise<void> {
    await dsbHome.openTasksTab();
    await dsbTasks.waitForLoaded();
    const offersBadgeBefore = await dsbTasks.hasOffersSegmentInviteBadge({
        expectPresent: true,
        sampleCount: 12,
    });
    if (!offersBadgeBefore.detected) {
        log.logFail(stepNo, 'Orange pulsing badge missing on "Пропозиції вам" segment');
    }
    await dsbTasks.selectOffersSegment();
    await dsbTasks.assertOfferCardVisible(suiteState.categoryName);
}

export async function assertAllBadgesCleared(log: E2eTelemetry, stepNo: number, contextLabel: string): Promise<void> {
    await dsbTasks.waitForLoaded();
    const offersBadgeAfter = await dsbTasks.hasOffersSegmentInviteBadge({
        expectPresent: false,
        sampleCount: 8,
    });
    if (offersBadgeAfter.detected) {
        log.logFail(stepNo, `Pulsing badge stayed visible on "Пропозиції вам" after ${contextLabel}`);
    }
    const tabBadgeAfter = await dsbHome.hasTasksTabInviteBadge({
        expectPresent: false,
        sampleCount: 8,
    });
    if (tabBadgeAfter.detected) {
        log.logFail(stepNo, `Pulsing badge stayed visible on "Завдання" tab after ${contextLabel}`);
    }
}
