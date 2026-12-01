import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { getEnv } from '@config/env.js';
import { DevToolsScreen } from '@ds/screens/DevToolsScreen.js';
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
    afterEach(async () => {
        try {
            await new DevToolsScreen().disableProxy();
        } catch (err) {
            console.warn(
                '[analytics-e2e] Best-effort proxy teardown failed:',
                err instanceof Error ? err.message : String(err)
            );
        }
    });

    it('[E2E-ANALYTICS-001] Real iPhone DS app emits valid session_onboarding, session_search, session_search_action, session_jdp, session_jdp_action, and session_action batches via POST /api/v1/analytics/sessions/events/', async () => {
        await allure.addFeature('Mobile Analytics Events');
        await allure.addSeverity('critical');

        const { bundleId, apiDomain } = requireAnalyticsE2eEnv();
        const home = new HomeScreen();
        const jdp = new VacancyDetailsScreen();
        const devTools = new DevToolsScreen();

        const proxyInfo = await allure.step('Verify Proxyman is running and clear session capture', async () => {
            const info = ensureProxymanRunning();
            expect(info.port).toBeGreaterThan(0);
            clearProxymanSession();
            return info;
        });

        await allure.step(
            'Cold-launch DS app, ensure Dev Tools proxy active, and wait for Home SERP feed',
            async () => {
                await relaunchApp(bundleId);
                await home.dismissOnboardingIfPresent();
                await home.waitForLoaded(20_000);

                const updatedProxy = await devTools.ensureProxyConfigured(proxyInfo.ip, proxyInfo.port);
                if (updatedProxy) {
                    clearProxymanSession();
                    await relaunchApp(bundleId);
                    await home.waitForLoaded(20_000);
                }
            }
        );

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
        const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

        await allure.step(
            'Verify required events, cross-entity links, unique event_ids, and Google Doc spec compliance',
            async () => {
                // 1. session_onboarding: loading screen Show (1) & Finish (2)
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

                // 2. session_search: SERP search AND Map search (Google Doc session_search §4)
                const serpSearches = allEvents.filter((e) => e.table === 'session_search' && e.type === 'serp');
                const mapSearches = allEvents.filter((e) => e.table === 'session_search' && e.type === 'map');
                expect(serpSearches.length).toBeGreaterThan(0);

                // 3. session_search_action: switch to map & back + unique UUID event_id (#124734)
                const searchActions = allEvents.filter((e) => e.table === 'session_search_action');
                expect(searchActions.some((e) => e.type === 'click_switch_to_map')).toBe(true);
                expect(searchActions.some((e) => e.type === 'click_switch_to_serp')).toBe(true);
                const searchActionEventIds = searchActions.map((e) => e.event_id);
                for (const eventId of searchActionEventIds) {
                    expect(eventId).toMatch(uuidPattern);
                }
                expect(new Set(searchActionEventIds).size).toBe(searchActionEventIds.length);

                // 4. session_jdp & session_jdp_action: linked search_id -> jdp_id, flags & 4, unique event_ids
                const jdpEvents = allEvents.filter((e) => e.table === 'session_jdp');
                expect(jdpEvents.length).toBeGreaterThan(0);
                const knownSearchIds = new Set(
                    allEvents.filter((e) => e.table === 'session_search').map((e) => e.search_id)
                );
                const jdpEvent = jdpEvents[0]!;
                expect(jdpEvent.jdp_id).toMatch(uuidPattern);
                expect(jdpEvent.search_id).toBeTruthy();
                expect(jdpEvent.search_id !== null && knownSearchIds.has(jdpEvent.search_id)).toBe(true);
                expect((Number(jdpEvent.flags) & 4) === 4).toBe(true);

                const jdpActions = allEvents.filter((e) => e.table === 'session_jdp_action');
                expect(jdpActions.some((e) => e.action_type === 1 && e.jdp_id === jdpEvent.jdp_id)).toBe(true);
                expect(jdpActions.some((e) => e.action_type === 7 && e.jdp_id === jdpEvent.jdp_id)).toBe(true);
                const jdpActionEventIds = jdpActions.map((e) => e.event_id);
                for (const eventId of jdpActionEventIds) {
                    expect(eventId).toMatch(uuidPattern);
                }
                expect(new Set(jdpActionEventIds).size).toBe(jdpActionEventIds.length);

                // 5. session_action: all 4 bottom tabs + unique UUID action_id + success bit (2)
                const tabEvents = allEvents.filter((e) => e.table === 'session_action');
                const tabTypes = new Set(tabEvents.map((e) => e.type));
                expect(tabTypes.has('click_tasks_tab')).toBe(true);
                expect(tabTypes.has('click_shift_tab')).toBe(true);
                expect(tabTypes.has('click_profile_tab')).toBe(true);
                expect(tabTypes.has('click_search_tab')).toBe(true);
                const actionIds = tabEvents.map((e) => e.action_id);
                for (const actionId of actionIds) {
                    expect(actionId).toMatch(uuidPattern);
                }
                expect(new Set(actionIds).size).toBe(actionIds.length);
                for (const tabEvent of tabEvents) {
                    expect((Number(tabEvent.flags) & 2) === 2).toBe(true);
                }

                // 6. Strict spec check (Google Doc session_search §4): SERP -> Map MUST create a new session_search with type="map" and distinct search_id
                if (mapSearches.length === 0) {
                    throw new Error(
                        'Spec gap (Google Doc session_search §4): switching SERP -> Map did not emit a new session_search with type="map"'
                    );
                }
                const serpIds = new Set(serpSearches.map((e) => e.search_id));
                expect(mapSearches.some((e) => !serpIds.has(e.search_id))).toBe(true);
            }
        );
    });
});
