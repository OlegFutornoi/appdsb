import { expect } from '@wdio/globals';
import { getEnv } from '@config/env.js';
import { OnboardingScreen } from '@ds/screens/OnboardingScreen.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { assertValidOrderDeeplinkUrl, extractOrderCategoryIds } from '@shared/api/common/schemas/order.schema.js';

export function requireDeeplinkE2eEnv(): { bundleId: string; apiDomain: string; apiUrl: string } {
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

export async function resolveActiveOrderDeeplink(apiUrl: string): Promise<{ orderId: string; deeplink: string }> {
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

export async function completeFreshOnboardingSlides(onboarding: OnboardingScreen): Promise<void> {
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

export async function dismissSerpTourIfDisplayed(onboarding: OnboardingScreen): Promise<void> {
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
