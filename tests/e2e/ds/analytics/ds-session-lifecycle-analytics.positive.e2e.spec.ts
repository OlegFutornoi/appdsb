import allure from '@wdio/allure-reporter';
import { driver, expect } from '@wdio/globals';
import { getEnv } from '@config/env.js';
import { DevToolsScreen } from '@ds/screens/DevToolsScreen.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { activateApp, terminateApp } from '@shared/helpers/appLifecycle.js';
import { pollUntil } from '@shared/helpers/polling.js';
import {
    captureAnalyticsRequestsFromProxyman,
    clearProxymanSession,
    ensureProxymanRunning,
    type CapturedAnalyticsRequest,
} from '@shared/helpers/proxymanCapture.js';

function requireSessionLifecycleEnv(): { bundleId: string; apiDomain: string } {
    const env = getEnv();
    if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL) {
        throw new Error(`Missing DS_BUNDLE_ID or ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return {
        bundleId: env.DS_BUNDLE_ID,
        apiDomain: new URL(env.ADMIN_API_URL).hostname,
    };
}

describe('E2E DS Install Session Lifecycle Analytics (Proxyman + Real iPhone) — https://redmine.eco-n-tech.co.uk/issues/23500 @e2e @ds @regression @positive @mutating @launch', () => {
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

    it('[E2E-ANALYTICS-004] Backgrounding and killing already-onboarded DS app preserves X-Session-ID within 30m (GA4) and emits install_session with end_date and mobile permission flags', async () => {
        await allure.addFeature('Mobile Install Session Analytics');
        await allure.addSeverity('critical');

        const { bundleId, apiDomain } = requireSessionLifecycleEnv();
        const home = new HomeScreen();
        const devTools = new DevToolsScreen();

        const proxyInfo = await allure.step('Verify Proxyman is running and clear capture', async () => {
            const info = ensureProxymanRunning();
            expect(info.port).toBeGreaterThan(0);
            clearProxymanSession();
            return info;
        });

        await allure.step('Launch already-onboarded DS app and verify Dev Tools proxy is active', async () => {
            await activateApp(bundleId);
            await home.waitForLoaded(20_000);

            const updatedProxy = await devTools.ensureProxyConfigured(proxyInfo.ip, proxyInfo.port);
            if (updatedProxy) {
                clearProxymanSession();
                await terminateApp(bundleId);
                await activateApp(bundleId);
                await home.waitForLoaded(20_000);
            }
        });

        const sessionBefore = await allure.step(
            'Trigger tab action and record active X-Session-ID before background/kill',
            async () => {
                clearProxymanSession();
                await home.openProfileTab();
                await home.openSearchTab();
                await home.waitForLoaded(15_000);

                const batches = await pollUntil<CapturedAnalyticsRequest[]>(
                    async () => {
                        const found = captureAnalyticsRequestsFromProxyman(apiDomain);
                        return found.length > 0 ? found : null;
                    },
                    {
                        timeoutMs: 20_000,
                        intervalMs: 1000,
                        description: 'Proxyman capture of active X-Session-ID before background',
                    }
                );

                const sessionId = batches[0]!.headers['x-session-id'];
                expect(sessionId).toMatch(/^[0-9a-f-]{36}$/i);
                return sessionId!;
            }
        );

        await allure.step(
            'Background DS app for 5s, kill it, reopen within 30m, and trigger a tab action',
            async () => {
                clearProxymanSession();
                await driver.background(5);
                await terminateApp(bundleId);
                await activateApp(bundleId);
                await home.waitForLoaded(20_000);
                await home.openTasksTab();
                await home.openSearchTab();
                await home.waitForLoaded(15_000);
            }
        );

        const afterBatches = await allure.step('Capture post-background/relaunch analytics batches', async () => {
            return pollUntil<CapturedAnalyticsRequest[]>(
                async () => {
                    const found = captureAnalyticsRequestsFromProxyman(apiDomain);
                    const hasSearchTab = found
                        .flatMap((b) => b.events)
                        .some((e) => e.table === 'session_action' && e.type === 'click_search_tab');
                    return hasSearchTab ? found : null;
                },
                {
                    timeoutMs: 20_000,
                    intervalMs: 1500,
                    description: 'Proxyman capture after background + kill + reopen',
                }
            );
        });

        await allure.addAttachment(
            'session-lifecycle-batches.json',
            JSON.stringify(afterBatches, null, 2),
            'application/json'
        );

        await allure.step(
            'Assert GA4 30-min session continuity (X-Session-ID unchanged) and install_session end_date transmission (#23465 #124702 & #124713)',
            async () => {
                for (const batch of afterBatches) {
                    expect([200, 201]).toContain(batch.status);
                    expect(batch.headers['x-session-id']).toBe(sessionBefore);
                    expect(batch.response.rejected).toEqual([]);
                }

                const installSessionEvents = afterBatches
                    .flatMap((b) => b.events)
                    .filter((e) => e.table === 'install_session');

                if (installSessionEvents.length === 0) {
                    throw new Error(
                        'Spec gap (#23465 #124702 & #124713): background + kill + reopen did not emit table="install_session" with end_date'
                    );
                }

                const endEvent = installSessionEvents.find((e) => e.end_date !== null && e.end_date !== undefined);
                expect(endEvent).toBeDefined();
                expect(endEvent?.session_id).toBe(sessionBefore);
                expect(endEvent?.start_date).toBeTruthy();
                expect(endEvent?.end_date).toBeTruthy();
                expect([0, 8, 16, 24]).toContain(Number(endEvent?.flags));
            }
        );
    });
});
