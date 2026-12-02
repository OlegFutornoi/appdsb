import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { getEnv } from '@config/env.js';
import { DevToolsScreen } from '@ds/screens/DevToolsScreen.js';
import { OnboardingScreen } from '@ds/screens/OnboardingScreen.js';
import { VacancyDetailsScreen } from '@ds/screens/VacancyDetailsScreen.js';
import { DjangoAdminApi, type DjangoProductEventRow } from '@shared/api/common/djangoAdminApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { assertValidOrderDeeplinkUrl, extractOrderCategoryIds } from '@shared/api/common/schemas/order.schema.js';
import { openDeepLink, terminateApp } from '@shared/helpers/appLifecycle.js';
import { sendToBackgroundAndResume } from '@shared/helpers/deviceState.js';
import { pollUntil } from '@shared/helpers/polling.js';
import {
    captureAppsFlyerEventsFromProxyman,
    captureProductEventsFromProxyman,
    clearProxymanSession,
    ensureProxymanRunning,
} from '@shared/helpers/proxymanCapture.js';

function requireDeeplinkE2eEnv(): { bundleId: string; apiDomain: string; apiUrl: string } {
    const env = getEnv();
    if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL) {
        throw new Error(`Missing DS_BUNDLE_ID or ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return {
        bundleId: env.DS_BUNDLE_ID,
        apiDomain: new URL(env.ADMIN_API_URL).hostname,
        apiUrl: env.ADMIN_API_URL,
    };
}

async function resolveActiveOrderDeeplink(apiUrl: string): Promise<{ orderId: string; deeplink: string }> {
    const ordersApi = new OrdersApi(apiUrl);
    const activeOrders = await ordersApi.listCrmOrders({ status: 'active' });
    const candidate = activeOrders.find(
        (order) => typeof order.deeplink === 'string' && order.deeplink.trim().length > 0
    );
    if (candidate) {
        assertValidOrderDeeplinkUrl(candidate.deeplink, candidate.id);
        return { orderId: candidate.id, deeplink: candidate.deeplink };
    }
    const fallbackOrder = activeOrders.find((order) => order.is_open !== false) ?? activeOrders[0];
    if (!fallbackOrder) {
        throw new Error('No active CRM order found for E2E deeplink launch.');
    }
    const categoryId = extractOrderCategoryIds(fallbackOrder)[0];
    const params = new URLSearchParams({
        deep_link_value: fallbackOrder.id,
        deep_link_sub1: 'order',
    });
    if (categoryId) {
        params.set('deep_link_sub2', categoryId);
    }
    const deeplink = `https://dospravy.onelink.me/JqYC?${params.toString()}`;
    assertValidOrderDeeplinkUrl(deeplink, fallbackOrder.id);
    return { orderId: fallbackOrder.id, deeplink };
}

async function completeFreshOnboardingSlides(onboarding: OnboardingScreen): Promise<void> {
    await onboarding.waitForOnboardingStart(10_000);

    await onboarding.tapNext('Тут обираєте ви, а не вас!');
    await onboarding.handleSystemAlertIfPresent(['Дозволити', 'Allow'], 4500);

    expect(await onboarding.isWorkNearYouDisplayed(10_000)).toBe(true);
    await onboarding.tapNext('Робота поруч із вами');
    await onboarding.handleSystemAlertIfPresent(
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

    expect(await onboarding.isTimeUnderControlDisplayed(10_000)).toBe(true);
    await onboarding.tapNext('Час під вашим контролем');
    await onboarding.handleAdsConsentAndAttIfPresent();
}

describe('E2E DS Deeplink-to-Order Without Feed Visit (Negative) — https://redmine.eco-n-tech.co.uk/issues/23541 @e2e @ds @regression @negative @mutating @launch', () => {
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

    it('[E2E-ANALYTICS-007] Fresh install via active order OneLink deeplink where user backgrounds and terminates app from JDP without ever viewing Feed records onboarding_complete and strictly zero first_feed_viewed', async () => {
        await allure.addFeature('Mobile Product Analytics — first_feed_viewed');
        await allure.addSeverity('critical');

        const { bundleId, apiDomain, apiUrl } = requireDeeplinkE2eEnv();
        const onboarding = new OnboardingScreen();
        const vacancyDetails = new VacancyDetailsScreen();
        const djangoAdmin = new DjangoAdminApi();

        const targetOrder = await allure.step('Resolve live active order OneLink deeplink via OrdersApi', async () => {
            const resolved = await resolveActiveOrderDeeplink(apiUrl);
            await allure.addAttachment(
                'target-deeplink-order.json',
                JSON.stringify(resolved, null, 2),
                'application/json'
            );
            return resolved;
        });

        await allure.step('Verify Proxyman is running and clear session capture', async () => {
            const info = ensureProxymanRunning();
            expect(info.port).toBeGreaterThan(0);
            clearProxymanSession();
        });

        const baselineMaxId = await allure.step(
            'Record baseline Django Admin analytics_productevent max ID before fresh onboarding',
            async () => {
                const existing = await djangoAdmin.listRecentProductEvents({ eventName: 'onboarding_complete' });
                return existing.reduce((max, row) => Math.max(max, row.id), 0);
            }
        );

        await allure.step(
            'Launch freshly installed DS app via active order OneLink deeplink and verify Slide 1',
            async () => {
                await openDeepLink(targetOrder.deeplink, bundleId);
                await onboarding.handleSystemAlertIfPresent(['Відкрити', 'Open'], 5000);
                await onboarding.dismissTestFlightPromptsIfPresent();

                const isSlide1Visible = await onboarding.isChooseYourselfDisplayed(10_000);
                if (!isSlide1Visible) {
                    throw new Error(
                        'First-launch onboarding ("Тут обираєте ви, а не вас!") was not displayed after deeplink launch. ' +
                            'Delete and reinstall ДоСправи DEV from TestFlight (without opening manually) before running [E2E-ANALYTICS-007].'
                    );
                }
            }
        );

        await allure.step('Complete fresh onboarding slides and verify landing directly on Order JDP', async () => {
            await completeFreshOnboardingSlides(onboarding);
            await vacancyDetails.waitForLoaded(20_000);
        });

        await allure.step(
            'Background and terminate DS app directly from JDP without ever visiting Feed/Map',
            async () => {
                await sendToBackgroundAndResume(3);
                await terminateApp(bundleId);
            }
        );

        const freshInstallId = await allure.step(
            'Wait for fresh iOS onboarding_complete row in analytics_productevent',
            async () => {
                const harBatches = captureProductEventsFromProxyman(apiDomain);
                const harInstallId = harBatches.find((b) => b.headers['x-install-id'])?.headers['x-install-id'];
                if (harInstallId) {
                    return harInstallId;
                }

                const newOnboardingRow = await pollUntil<DjangoProductEventRow>(
                    async () => {
                        const rows = await djangoAdmin.listRecentProductEvents({ eventName: 'onboarding_complete' });
                        const match = rows.find((r) => r.id > baselineMaxId && r.osType === 'ios');
                        return match ?? null;
                    },
                    {
                        timeoutMs: 30_000,
                        intervalMs: 1500,
                        description: 'new iOS onboarding_complete row in analytics_productevent after JDP exit',
                    }
                );
                return newOnboardingRow.installId;
            }
        );

        await allure.step(
            'Assert onboarding_complete + first_order_viewed are persisted and first_feed_viewed is strictly 0 in DB and Proxyman/AppsFlyer HAR',
            async () => {
                const dbRows = await pollUntil<DjangoProductEventRow[]>(
                    async () => {
                        const rows = await djangoAdmin.listProductEventsByInstallId(freshInstallId);
                        const hasOnboarding = rows.some((r) => r.eventName === 'onboarding_complete');
                        const hasOrderViewed = rows.some((r) => r.eventName === 'first_order_viewed');
                        return hasOnboarding && hasOrderViewed ? rows : null;
                    },
                    {
                        timeoutMs: 30_000,
                        intervalMs: 1500,
                        description: `onboarding_complete + first_order_viewed rows in analytics_productevent for install_id=${freshInstallId}`,
                    }
                );
                await allure.addAttachment(
                    'db-product-events-jdp-exit.json',
                    JSON.stringify(dbRows, null, 2),
                    'application/json'
                );
                expect(dbRows.filter((r) => r.eventName === 'onboarding_complete')).toHaveLength(1);
                expect(dbRows.filter((r) => r.eventName === 'first_order_viewed')).toHaveLength(1);
                expect(dbRows.filter((r) => r.eventName === 'first_feed_viewed')).toHaveLength(0);

                const harEvents = captureProductEventsFromProxyman(apiDomain).flatMap((b) => b.events);
                await allure.addAttachment(
                    'proxyman-product-events-jdp-exit.json',
                    JSON.stringify(harEvents, null, 2),
                    'application/json'
                );
                if (harEvents.some((e) => e.event_name === 'onboarding_complete')) {
                    expect(harEvents.filter((e) => e.event_name === 'first_feed_viewed')).toHaveLength(0);
                }

                const afEvents = captureAppsFlyerEventsFromProxyman();
                await allure.addAttachment(
                    'appsflyer-events-jdp-exit.json',
                    JSON.stringify(afEvents, null, 2),
                    'application/json'
                );
                if (afEvents.some((e) => e.eventName === 'onboarding_complete')) {
                    expect(afEvents.filter((e) => e.eventName === 'first_feed_viewed')).toHaveLength(0);
                }
            }
        );
    });
});
