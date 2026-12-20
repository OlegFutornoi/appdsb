import { expect } from '@wdio/globals';
import { getEnv } from '@config/env.js';
import { OnboardingScreen } from '@ds/screens/OnboardingScreen.js';

export function requireOrganicE2eEnv(): { bundleId: string; apiDomain: string } {
    const env = getEnv();
    if (!env.DS_BUNDLE_ID || !env.ADMIN_API_URL) {
        throw new Error(`Missing DS_BUNDLE_ID or ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return {
        bundleId: env.DS_BUNDLE_ID,
        apiDomain: new URL(env.ADMIN_API_URL).hostname,
    };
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
    if (await onboarding.isTourStepDisplayed(1, 'Пошук завдань', 8000, 5)) {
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
