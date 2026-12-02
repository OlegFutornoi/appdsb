import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { getEnv } from '@config/env.js';
import { DevToolsScreen } from '@ds/screens/DevToolsScreen.js';
import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { OnboardingScreen } from '@ds/screens/OnboardingScreen.js';
import { VacancyDetailsScreen } from '@ds/screens/VacancyDetailsScreen.js';
import { DjangoAdminApi, type DjangoProductEventRow } from '@shared/api/common/djangoAdminApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { assertValidOrderDeeplinkUrl, extractOrderCategoryIds } from '@shared/api/common/schemas/order.schema.js';
import { openDeepLink, relaunchApp } from '@shared/helpers/appLifecycle.js';
import { pollUntil } from '@shared/helpers/polling.js';
import {
    captureAnalyticsRequestsFromProxyman,
    captureAppsFlyerEventsFromProxyman,
    captureProductEventsFromProxyman,
    clearProxymanSession,
    ensureProxymanRunning,
    type CapturedAnalyticsRequest,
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

async function dismissSerpTourIfDisplayed(onboarding: OnboardingScreen): Promise<void> {
    if (await onboarding.isTourStepDisplayed(1, 'Пошук завдань', 6000, 5)) {
        await onboarding.tapNext('Tour 1/5 Пошук завдань');
        if (await onboarding.isTourStepDisplayed(2, 'Ваші завдання', 6000, 5)) {
            await onboarding.tapNext('Tour 2/5 Ваші завдання');
        }
        if (await onboarding.isTourStepDisplayed(3, 'Контроль зміни', 6000, 5)) {
            await onboarding.tapNext('Tour 3/5 Контроль зміни');
        }
        if (await onboarding.isTourStepDisplayed(4, 'Ваш профіль', 6000, 5)) {
            await onboarding.tapNext('Tour 4/5 Ваш профіль');
        }
        if (await onboarding.isTourStepDisplayed(5, 'Способи пошуку', 6000, 5)) {
            await onboarding.tapUnderstood('Tour 5/5 Способи пошуку');
        }
    }
    if (await onboarding.isAddressTooltipDisplayed(5000)) {
        await onboarding.closeAddressTooltip();
    }
}

describe('E2E DS Deeplink-to-Order Deferred first_feed_viewed (Positive) — https://redmine.eco-n-tech.co.uk/issues/23541 @e2e @ds @smoke @regression @positive @mutating @launch', () => {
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

    it('[E2E-ANALYTICS-005] Fresh install via active order OneLink deeplink suppresses first_feed_viewed on JDP and fires it exactly once when user navigates back to Feed without duplicating on SERP/Map switch', async () => {
        await allure.addFeature('Mobile Product Analytics — first_feed_viewed');
        await allure.addSeverity('critical');

        const { bundleId, apiDomain, apiUrl } = requireDeeplinkE2eEnv();
        const onboarding = new OnboardingScreen();
        const home = new HomeScreen();
        const vacancyDetails = new VacancyDetailsScreen();
        const devTools = new DevToolsScreen();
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

        const proxyInfo = await allure.step('Verify Proxyman is running and clear session capture', async () => {
            const info = ensureProxymanRunning();
            expect(info.port).toBeGreaterThan(0);
            clearProxymanSession();
            return info;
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
                            'Delete and reinstall ДоСправи DEV from TestFlight (without opening manually) before running [E2E-ANALYTICS-005].'
                    );
                }
            }
        );

        await allure.step('Complete fresh onboarding slides and verify landing directly on Order JDP', async () => {
            await completeFreshOnboardingSlides(onboarding);
            await vacancyDetails.waitForLoaded(20_000);
        });

        const freshInstallId = await allure.step(
            'Resolve fresh iOS install_id from Proxyman HAR or newly created analytics_productevent onboarding_complete row',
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
                        description:
                            'new iOS onboarding_complete row in analytics_productevent after deeplink onboarding',
                    }
                );
                return newOnboardingRow.installId;
            }
        );

        await allure.step(
            'Assert onboarding_complete + first_order_viewed persisted and first_feed_viewed is strictly absent while on Order JDP',
            async () => {
                const jdpDbRows = await pollUntil<DjangoProductEventRow[]>(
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
                    'db-product-events-on-jdp.json',
                    JSON.stringify(jdpDbRows, null, 2),
                    'application/json'
                );
                expect(jdpDbRows.filter((r) => r.eventName === 'onboarding_complete')).toHaveLength(1);
                expect(jdpDbRows.filter((r) => r.eventName === 'first_order_viewed')).toHaveLength(1);
                expect(jdpDbRows.filter((r) => r.eventName === 'first_feed_viewed')).toHaveLength(0);

                const jdpHarEvents = captureProductEventsFromProxyman(apiDomain).flatMap((b) => b.events);
                await allure.addAttachment(
                    'proxyman-product-events-on-jdp.json',
                    JSON.stringify(jdpHarEvents, null, 2),
                    'application/json'
                );
                if (jdpHarEvents.some((e) => e.event_name === 'onboarding_complete')) {
                    expect(jdpHarEvents.filter((e) => e.event_name === 'first_feed_viewed')).toHaveLength(0);
                }

                const afEventsOnJdp = captureAppsFlyerEventsFromProxyman();
                await allure.addAttachment(
                    'appsflyer-events-on-jdp.json',
                    JSON.stringify(afEventsOnJdp, null, 2),
                    'application/json'
                );
                if (afEventsOnJdp.some((e) => e.eventName === 'onboarding_complete')) {
                    expect(afEventsOnJdp.filter((e) => e.eventName === 'first_feed_viewed')).toHaveLength(0);
                }
            }
        );

        const initialFeedMode = await allure.step(
            'Navigate back from Order JDP to Feed (List or Map) and dismiss tour/tooltip',
            async () => {
                await vacancyDetails.goBack();
                await dismissSerpTourIfDisplayed(onboarding);
                return home.waitForFeedLoaded(15_000);
            }
        );

        await allure.step('Assert first_feed_viewed fires and persists once after entering Feed', async () => {
            const feedDbRows = await pollUntil<DjangoProductEventRow[]>(
                async () => {
                    const rows = await djangoAdmin.listProductEventsByInstallId(freshInstallId);
                    return rows.some((r) => r.eventName === 'first_feed_viewed') ? rows : null;
                },
                {
                    timeoutMs: 30_000,
                    intervalMs: 1500,
                    description: `first_feed_viewed row in analytics_productevent for install_id=${freshInstallId}`,
                }
            );
            expect(feedDbRows.filter((r) => r.eventName === 'first_feed_viewed')).toHaveLength(1);
        });

        await allure.step(
            'Enable DevTools proxy, toggle List <-> Map feed views, and assert zero duplicate first_feed_viewed client emissions in Proxyman HAR and DB',
            async () => {
                const updatedProxy = await devTools.ensureProxyConfigured(proxyInfo.ip, proxyInfo.port);
                let activeMode = initialFeedMode;
                if (updatedProxy) {
                    await relaunchApp(bundleId);
                    activeMode = await home.waitForFeedLoaded(20_000);
                }
                clearProxymanSession();

                const expectedToggledSearchType: 'map' | 'serp' = activeMode === 'map' ? 'serp' : 'map';
                if (activeMode === 'map') {
                    await home.switchToSerp();
                    await home.switchToMap();
                } else {
                    await home.switchToMap();
                    await home.switchToSerp();
                }
                await home.waitForFeedLoaded(15_000);

                // Prove Proxyman actively captured app analytics traffic during the List <-> Map toggle
                const sessionBatches = await pollUntil<CapturedAnalyticsRequest[]>(
                    async () => {
                        const batches = captureAnalyticsRequestsFromProxyman(apiDomain);
                        const hasToggledSearch = batches
                            .flatMap((b) => b.events)
                            .some((e) => e.table === 'session_search' && e.type === expectedToggledSearchType);
                        return hasToggledSearch ? batches : null;
                    },
                    {
                        timeoutMs: 20_000,
                        intervalMs: 1500,
                        description: `Proxyman capture of session_search (type=${expectedToggledSearchType}) after List <-> Map toggle`,
                    }
                );
                expect(sessionBatches.length).toBeGreaterThan(0);

                const switchProductEvents = captureProductEventsFromProxyman(apiDomain).flatMap((b) => b.events);
                await allure.addAttachment(
                    'proxyman-product-events-after-switch.json',
                    JSON.stringify(switchProductEvents, null, 2),
                    'application/json'
                );
                expect(switchProductEvents.filter((e) => e.event_name === 'first_feed_viewed')).toHaveLength(0);

                const finalDbRows = await pollUntil<DjangoProductEventRow[]>(
                    async () => {
                        const rows = await djangoAdmin.listProductEventsByInstallId(freshInstallId);
                        return rows.some((r) => r.eventName === 'first_feed_viewed') ? rows : null;
                    },
                    {
                        timeoutMs: 15_000,
                        intervalMs: 1500,
                        description: `final analytics_productevent check for install_id=${freshInstallId}`,
                    }
                );
                await allure.addAttachment(
                    'db-product-events-after-feed-switch.json',
                    JSON.stringify(finalDbRows, null, 2),
                    'application/json'
                );
                expect(finalDbRows.filter((r) => r.eventName === 'onboarding_complete')).toHaveLength(1);
                expect(finalDbRows.filter((r) => r.eventName === 'first_feed_viewed')).toHaveLength(1);
            }
        );
    });
});
