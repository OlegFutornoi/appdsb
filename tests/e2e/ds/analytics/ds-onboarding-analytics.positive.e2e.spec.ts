import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { getEnv } from '@config/env.js';
import { DevToolsScreen } from '@ds/screens/DevToolsScreen.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { OnboardingScreen } from '@ds/screens/OnboardingScreen.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { pollUntil } from '@shared/helpers/polling.js';
import {
    captureAnalyticsRequestsFromProxyman,
    clearProxymanSession,
    ensureProxymanRunning,
    type CapturedAnalyticsRequest,
} from '@shared/helpers/proxymanCapture.js';

function requireOnboardingE2eEnv(): { bundleId: string; apiDomain: string } {
    const env = getEnv();
    if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL) {
        throw new Error(`Missing DS_BUNDLE_ID or ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return {
        bundleId: env.DS_BUNDLE_ID,
        apiDomain: new URL(env.ADMIN_API_URL).hostname,
    };
}

describe('E2E DS Onboarding Flow & Analytics Events (Proxyman + Real iPhone) — https://redmine.eco-n-tech.co.uk/issues/23500 @e2e @ds @smoke @regression @positive @mutating @launch', () => {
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

    it('[E2E-ANALYTICS-002] Fresh DS onboarding carousel, iOS system alerts, and SERP 1/5..5/5 coach-mark tour work end-to-end and verify session_onboarding transmission via Proxyman', async () => {
        await allure.addFeature('Mobile Onboarding & Analytics');
        await allure.addSeverity('critical');

        const { bundleId, apiDomain } = requireOnboardingE2eEnv();
        const onboarding = new OnboardingScreen();
        const home = new HomeScreen();
        const devTools = new DevToolsScreen();

        const proxyInfo = await allure.step('Verify Proxyman is running and clear session capture', async () => {
            const info = ensureProxymanRunning();
            expect(info.port).toBeGreaterThan(0);
            clearProxymanSession();
            return info;
        });

        await allure.step('Cold-launch freshly installed DS app and wait for onboarding Slide 1', async () => {
            await relaunchApp(bundleId);
            await onboarding.dismissTestFlightPromptsIfPresent();
            const isSlide1Visible = await onboarding.isChooseYourselfDisplayed(10_000);
            if (!isSlide1Visible) {
                throw new Error(
                    'First-launch onboarding ("Тут обираєте ви, а не вас!") was not displayed. ' +
                        'Delete and reinstall ДоСправи DEV from TestFlight (without opening manually) before running [E2E-ANALYTICS-002].'
                );
            }
            await onboarding.waitForOnboardingStart(10_000);
        });

        await allure.step(
            'Verify Slide 1 ("Тут обираєте ви, а не вас!"), advance, and handle Push permission alert',
            async () => {
                expect(await onboarding.isChooseYourselfDisplayed(3000)).toBe(true);
                expect(await onboarding.isNextButtonDisplayed(3000)).toBe(true);
                await onboarding.tapNext('Тут обираєте ви, а не вас!');

                const pushAlert = await onboarding.handleSystemAlertIfPresent(['Дозволити', 'Allow'], 4500);
                if (pushAlert) {
                    expect(pushAlert.text.toLowerCase()).toMatch(/сповіщення|notification/);
                    expect(['Дозволити', 'Allow']).toContain(pushAlert.clickedButton);
                    await allure.addAttachment(
                        'push-permission-alert.json',
                        JSON.stringify(pushAlert, null, 2),
                        'application/json'
                    );
                }
            }
        );

        await allure.step(
            'Verify Slide 2 ("Робота поруч із вами"), ensure Slide 1 closed, and handle Location alert',
            async () => {
                expect(await onboarding.isWorkNearYouDisplayed(10_000)).toBe(true);
                expect(await onboarding.isChooseYourselfDisplayed(800)).toBe(false);
                await onboarding.tapNext('Робота поруч із вами');

                const locationAlert = await onboarding.handleSystemAlertIfPresent(
                    [
                        'Дозволяти при використанні',
                        'Дозволяти під час використання',
                        'Дозволяти при використанні програми',
                        'Allow While Using App',
                        'Дозволити',
                        'Allow',
                    ],
                    3500
                );
                if (locationAlert) {
                    await allure.addAttachment(
                        'location-permission-alert.json',
                        JSON.stringify(locationAlert, null, 2),
                        'application/json'
                    );
                }
            }
        );

        await allure.step(
            'Verify Slide 3 ("Час під вашим контролем"), advance, and handle optional Ads/ATT prompt',
            async () => {
                expect(await onboarding.isTimeUnderControlDisplayed(10_000)).toBe(true);
                expect(await onboarding.isWorkNearYouDisplayed(800)).toBe(false);
                await onboarding.tapNext('Час під вашим контролем');

                const adsResult = await onboarding.handleAdsConsentAndAttIfPresent();
                if (adsResult.adsConsentShown) {
                    await allure.addAttachment(
                        'ads-att-result.json',
                        JSON.stringify(adsResult, null, 2),
                        'application/json'
                    );
                }
            }
        );

        await allure.step(
            'Verify SERP coach-mark tour (1/5..5/5), test Back navigation, and close Address tooltip',
            async () => {
                expect(await onboarding.isTourStepDisplayed(1, 'Пошук завдань', 12_000, 5)).toBe(true);
                expect(await onboarding.isBackButtonDisplayed(800)).toBe(false);
                await onboarding.tapNext('Tour 1/5 Пошук завдань');

                expect(await onboarding.isTourStepDisplayed(2, 'Ваші завдання', 10_000, 5)).toBe(true);
                expect(await onboarding.isBackButtonDisplayed(2000)).toBe(true);
                await onboarding.tapBack('Tour 2/5 Ваші завдання');

                expect(await onboarding.isTourStepDisplayed(1, 'Пошук завдань', 8000, 5)).toBe(true);
                await onboarding.tapNext('Tour 1/5 Пошук завдань (after Back)');

                expect(await onboarding.isTourStepDisplayed(2, 'Ваші завдання', 8000, 5)).toBe(true);
                await onboarding.tapNext('Tour 2/5 Ваші завдання');

                expect(await onboarding.isTourStepDisplayed(3, 'Контроль зміни', 8000, 5)).toBe(true);
                await onboarding.tapNext('Tour 3/5 Контроль зміни');

                expect(await onboarding.isTourStepDisplayed(4, 'Ваш профіль', 8000, 5)).toBe(true);
                await onboarding.tapNext('Tour 4/5 Ваш профіль');

                expect(await onboarding.isTourStepDisplayed(5, 'Способи пошуку', 8000, 5)).toBe(true);
                await onboarding.tapUnderstood('Tour 5/5 Способи пошуку');

                expect(await onboarding.isAddressTooltipDisplayed(8000)).toBe(true);
                await onboarding.closeAddressTooltip();
                expect(await onboarding.isAddressTooltipDisplayed(1000)).toBe(false);
            }
        );

        await allure.step(
            'Verify Home SERP loads cleanly, enable Dev Tools Proxy if needed, and verify Proxyman capture',
            async () => {
                await home.switchToSerp();
                await home.waitForLoaded(15_000);

                const updatedProxy = await devTools.ensureProxyConfigured(proxyInfo.ip, proxyInfo.port);
                if (updatedProxy) {
                    clearProxymanSession();
                    await relaunchApp(bundleId);
                    await home.waitForLoaded(15_000);
                }

                await home.openProfileTab();
                await home.openSearchTab();
                await home.waitForLoaded(15_000);
            }
        );

        const captured = await allure.step('Poll Proxyman HAR for session_onboarding analytics batches', async () => {
            return pollUntil<CapturedAnalyticsRequest[]>(
                async () => {
                    const batches = captureAnalyticsRequestsFromProxyman(apiDomain);
                    const onboardingEvents = batches
                        .flatMap((b) => b.events)
                        .filter((e) => e.table === 'session_onboarding');
                    if (
                        onboardingEvents.some((e) => e.action_id === 1) &&
                        onboardingEvents.some((e) => e.action_id === 2)
                    ) {
                        return batches;
                    }
                    return null;
                },
                {
                    timeoutMs: 25_000,
                    intervalMs: 1500,
                    description: 'Proxyman capture of DS session_onboarding analytics batches',
                }
            );
        });

        await allure.addAttachment(
            'captured-onboarding-analytics.json',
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

        await allure.step(
            'Verify session_onboarding Show (1) & Finish (2) pairs were transmitted cleanly',
            async () => {
                const showSteps = new Set(onboardingEvents.filter((e) => e.action_id === 1).map((e) => e.step_name));
                const finishSteps = new Set(onboardingEvents.filter((e) => e.action_id === 2).map((e) => e.step_name));

                expect(showSteps.has('do_spravy_loading_screen')).toBe(true);
                expect(finishSteps.has('do_spravy_loading_screen')).toBe(true);
            }
        );
    });
});
