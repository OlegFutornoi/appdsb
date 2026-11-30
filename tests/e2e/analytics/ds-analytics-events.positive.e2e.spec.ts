import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { getEnv } from '@config/env.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { VacancyDetailsScreen } from '@ds/screens/VacancyDetailsScreen.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { pollUntil } from '@shared/helpers/polling.js';
import {
    captureAnalyticsRequestsFromProxyman,
    clearProxymanSession,
    ensureProxymanRunning,
    type CapturedAnalyticsRequest,
} from '@shared/helpers/proxymanCapture.js';

function requireAnalyticsE2eEnv(): { bundleId: string; apiDomain: string } {
    const env = getEnv();
    if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL) {
        throw new Error(`Missing DS_BUNDLE_ID or ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return {
        bundleId: env.DS_BUNDLE_ID,
        apiDomain: new URL(env.ADMIN_API_URL).hostname,
    };
}

describe('E2E DS Mobile Analytics Events (Proxyman + Real iPhone) — https://redmine.eco-n-tech.co.uk/issues/23500 @e2e @ds @smoke @regression @positive @mutating @launch', () => {
    it('[E2E-ANALYTICS-001] Real iPhone DS app emits valid session_onboarding, session_search, session_search_action, session_jdp, session_jdp_action, and session_action batches via POST /api/v1/analytics/sessions/events/', async () => {
        await allure.addFeature('Mobile Analytics Events');
        await allure.addSeverity('critical');

        const { bundleId, apiDomain } = requireAnalyticsE2eEnv();
        const home = new HomeScreen();
        const jdp = new VacancyDetailsScreen();

        await allure.step('Verify Proxyman is running and clear session capture', async () => {
            const proxyInfo = ensureProxymanRunning();
            expect(proxyInfo.port).toBeGreaterThan(0);
            clearProxymanSession();
        });

        await allure.step('Cold-launch DS app and wait for Home SERP feed', async () => {
            await relaunchApp(bundleId);
            await home.dismissOnboardingIfPresent();
            await home.waitForLoaded(20_000);
        });

        await allure.step('Switch SERP -> Map -> SERP to trigger search_action events', async () => {
            await home.switchToMap();
            await home.switchToSerp();
        });

        await allure.step('Open first vacancy JDP, tap Apply without shift, and navigate back', async () => {
            await home.openFirstVisibleVacancy();
            await jdp.waitForLoaded(15_000);
            await jdp.tapApplyWithoutSelectingShift();
            await jdp.goBack();
            await home.waitForLoaded(15_000);
        });

        await allure.step('Tap bottom tab bar items (Tasks -> Shift -> Profile -> Search)', async () => {
            await home.openTasksTab();
            await home.openShiftTab();
            await home.openProfileTab();
            await home.openSearchTab();
            await home.waitForLoaded(15_000);
        });

        const captured = await allure.step('Poll Proxyman HAR for all expected analytics tables', async () => {
            return pollUntil<CapturedAnalyticsRequest[]>(
                async () => {
                    const batches = captureAnalyticsRequestsFromProxyman(apiDomain);
                    const allEvents = batches.flatMap((b) => b.events);
                    const tables = new Set(allEvents.map((e) => e.table));
                    const hasTabActions =
                        allEvents.some((e) => e.table === 'session_action' && e.type === 'click_tasks_tab') &&
                        allEvents.some((e) => e.table === 'session_action' && e.type === 'click_search_tab');
                    const hasJdpClickApply = allEvents.some(
                        (e) => e.table === 'session_jdp_action' && e.action_type === 7
                    );
                    if (
                        tables.has('session_onboarding') &&
                        tables.has('session_search') &&
                        tables.has('session_search_action') &&
                        tables.has('session_jdp') &&
                        hasJdpClickApply &&
                        hasTabActions
                    ) {
                        return batches;
                    }
                    return null;
                },
                {
                    timeoutMs: 20_000,
                    intervalMs: 1500,
                    description: 'Proxyman capture of DS session analytics batches',
                }
            );
        });

        await allure.addAttachment(
            'captured-analytics-batches.json',
            JSON.stringify(captured, null, 2),
            'application/json'
        );

        await allure.step(
            'Assert HTTP statuses, required headers, accepted counts, and zero rejected events',
            async () => {
                expect(captured.length).toBeGreaterThan(0);
                for (const batch of captured) {
                    expect([200, 201]).toContain(batch.status);
                    expect(batch.headers['x-install-id']).toMatch(/^[0-9a-f-]{36}$/i);
                    expect(batch.headers['x-session-id']).toMatch(/^[0-9a-f-]{36}$/i);
                    expect(batch.headers['x-os-type']).toBe('ios');
                    expect(batch.headers['x-app-version']).toBeTruthy();
                    expect(batch.response.accepted).toBe(batch.events.length);
                    expect(batch.response.rejected).toEqual([]);
                }
            }
        );

        const allEvents = captured.flatMap((b) => b.events);
        await allure.step('Verify required events across all triggered tables', async () => {
            expect(
                allEvents.some(
                    (e) =>
                        e.table === 'session_onboarding' &&
                        e.step_name === 'do_spravy_loading_screen' &&
                        e.action_id === 1
                )
            ).toBe(true);
            expect(
                allEvents.some(
                    (e) =>
                        e.table === 'session_onboarding' &&
                        e.step_name === 'do_spravy_loading_screen' &&
                        e.action_id === 2
                )
            ).toBe(true);
            expect(allEvents.some((e) => e.table === 'session_search' && e.type === 'serp')).toBe(true);
            expect(allEvents.some((e) => e.table === 'session_search_action' && e.type === 'click_switch_to_map')).toBe(
                true
            );
            expect(
                allEvents.some((e) => e.table === 'session_search_action' && e.type === 'click_switch_to_serp')
            ).toBe(true);
            expect(allEvents.some((e) => e.table === 'session_jdp')).toBe(true);
            expect(allEvents.some((e) => e.table === 'session_jdp_action' && e.action_type === 1)).toBe(true);
            expect(allEvents.some((e) => e.table === 'session_jdp_action' && e.action_type === 7)).toBe(true);

            const tabTypes = new Set(allEvents.filter((e) => e.table === 'session_action').map((e) => e.type));
            expect(tabTypes.has('click_tasks_tab')).toBe(true);
            expect(tabTypes.has('click_shift_tab')).toBe(true);
            expect(tabTypes.has('click_profile_tab')).toBe(true);
            expect(tabTypes.has('click_search_tab')).toBe(true);
        });
    });
});
