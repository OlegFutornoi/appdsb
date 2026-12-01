import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { getEnv } from '@config/env.js';
import { DevToolsScreen } from '@ds/screens/DevToolsScreen.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { OnboardingScreen } from '@ds/screens/OnboardingScreen.js';
import { VacancyDetailsScreen } from '@ds/screens/VacancyDetailsScreen.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { pollUntil } from '@shared/helpers/polling.js';
import {
    captureAnalyticsRequestsFromProxyman,
    clearProxymanSession,
    ensureProxymanRunning,
    type CapturedAnalyticsRequest,
} from '@shared/helpers/proxymanCapture.js';

function requireJdpTourEnv(): { bundleId: string; apiDomain: string } {
    const env = getEnv();
    if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL) {
        throw new Error(`Missing DS_BUNDLE_ID or ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return {
        bundleId: env.DS_BUNDLE_ID,
        apiDomain: new URL(env.ADMIN_API_URL).hostname,
    };
}

describe('E2E DS JDP Onboarding Tour & Analytics Events (Proxyman + Real iPhone) — https://redmine.eco-n-tech.co.uk/issues/23500 @e2e @ds @regression @positive @mutating @launch', () => {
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

    it('[E2E-ANALYTICS-003] First JDP open displays 1/3..3/3 coach-mark tour (with Back navigation) and emits session_onboarding + session_jdp batches via POST /api/v1/analytics/sessions/events/', async () => {
        await allure.addFeature('Mobile JDP Onboarding Tour & Analytics');
        await allure.addSeverity('critical');

        const { bundleId, apiDomain } = requireJdpTourEnv();
        const onboarding = new OnboardingScreen();
        const home = new HomeScreen();
        const devTools = new DevToolsScreen();
        const jdp = new VacancyDetailsScreen();

        const proxyInfo = await allure.step('Verify Proxyman is running and clear session capture', async () => {
            const info = ensureProxymanRunning();
            expect(info.port).toBeGreaterThan(0);
            clearProxymanSession();
            return info;
        });

        await allure.step('Cold-launch DS app, ensure Dev Tools proxy active, and load SERP feed', async () => {
            await relaunchApp(bundleId);
            await home.dismissOnboardingIfPresent();
            await home.waitForLoaded(20_000);

            const updatedProxy = await devTools.ensureProxyConfigured(proxyInfo.ip, proxyInfo.port);
            if (updatedProxy) {
                clearProxymanSession();
                await relaunchApp(bundleId);
                await home.waitForLoaded(20_000);
            }
        });

        await allure.step(
            'Open first vacancy, verify JDP tour 1/3..3/3 + Back button, and return to SERP',
            async () => {
                await home.openFirstVisibleVacancy();

                const hasJdpTour = await onboarding.isTourStepDisplayed(1, 'Як дістатись', 10_000, 3);
                if (!hasJdpTour) {
                    throw new Error(
                        'First-open JDP tour ("1/3 Як дістатись") was not displayed on this installation. ' +
                            'Reinstall ДоСправи DEV cleanly before running [E2E-ANALYTICS-003].'
                    );
                }
                expect(await onboarding.isBackButtonDisplayed(800)).toBe(false);
                await onboarding.tapNext('JDP Tour 1/3 Як дістатись');

                expect(await onboarding.isTourStepDisplayed(2, 'Вибір зміни', 8000, 3)).toBe(true);
                expect(await onboarding.isBackButtonDisplayed(2000)).toBe(true);
                await onboarding.tapBack('JDP Tour 2/3 Вибір зміни');

                // After Back from scrolled 2/3 shift picker, 1/3 counter + Next stay visible even if card top clips near status bar
                expect(await onboarding.isTourStepDisplayed(1, 'Як дістатись', 8000, 3, false)).toBe(true);
                await onboarding.tapNext('JDP Tour 1/3 Як дістатись (after Back)');

                expect(await onboarding.isTourStepDisplayed(2, 'Вибір зміни', 8000, 3)).toBe(true);
                await onboarding.tapNext('JDP Tour 2/3 Вибір зміни');

                expect(await onboarding.isTourStepDisplayed(3, 'Підтвердження зміни', 8000, 3)).toBe(true);
                await onboarding.tapUnderstood('JDP Tour 3/3 Підтвердження зміни');

                await jdp.waitForLoaded(10_000);
                await jdp.goBack();
                await home.waitForLoaded(15_000);
            }
        );

        await allure.step('Switch tabs to flush trailing analytics queue', async () => {
            await home.openProfileTab();
            await home.openSearchTab();
            await home.waitForLoaded(15_000);
        });

        const captured = await allure.step('Poll Proxyman HAR for JDP tour session_onboarding batches', async () => {
            return pollUntil<CapturedAnalyticsRequest[]>(
                async () => {
                    const batches = captureAnalyticsRequestsFromProxyman(apiDomain);
                    const allEvents = batches.flatMap((b) => b.events);
                    const hasJdp = allEvents.some((e) => e.table === 'session_jdp');
                    const hasConfirmFinish = allEvents.some(
                        (e) =>
                            e.table === 'session_onboarding' &&
                            e.step_name === 'confirm_shift_tour' &&
                            e.action_id === 2
                    );
                    if (hasJdp && hasConfirmFinish) {
                        return batches;
                    }
                    return null;
                },
                {
                    timeoutMs: 25_000,
                    intervalMs: 1500,
                    description: 'Proxyman capture of DS JDP tour analytics batches',
                }
            );
        });

        await allure.addAttachment(
            'captured-jdp-tour-analytics.json',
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

        const onboardingEvents = captured.flatMap((b) => b.events).filter((e) => e.table === 'session_onboarding');

        await allure.addAttachment(
            'jdp-onboarding-steps-summary.json',
            JSON.stringify(
                onboardingEvents.map((e) => ({
                    step_name: e.step_name,
                    action_id: e.action_id,
                    placement: e.placement,
                    flags: e.flags,
                    data: e.data,
                })),
                null,
                2
            ),
            'application/json'
        );

        await allure.step(
            'Verify session_onboarding Show (1) & Finish (2) pairs across loading & JDP tour steps',
            async () => {
                const showSteps = new Set(onboardingEvents.filter((e) => e.action_id === 1).map((e) => e.step_name));
                const finishSteps = new Set(onboardingEvents.filter((e) => e.action_id === 2).map((e) => e.step_name));

                expect(showSteps.has('do_spravy_loading_screen')).toBe(true);
                expect(finishSteps.has('do_spravy_loading_screen')).toBe(true);
                expect(showSteps.has('route_to_task_tour')).toBe(true);
                expect(finishSteps.has('route_to_task_tour')).toBe(true);
                expect(showSteps.has('select_shift_tour')).toBe(true);
                expect(finishSteps.has('select_shift_tour')).toBe(true);
                expect(showSteps.has('confirm_shift_tour')).toBe(true);
                expect(finishSteps.has('confirm_shift_tour')).toBe(true);
                expect(
                    onboardingEvents.some(
                        (e) =>
                            e.step_name === 'select_shift_tour' &&
                            e.action_id === 2 &&
                            e.data !== null &&
                            typeof e.data === 'object' &&
                            'value' in e.data &&
                            e.data.value === 'back'
                    )
                ).toBe(true);
            }
        );
    });
});
