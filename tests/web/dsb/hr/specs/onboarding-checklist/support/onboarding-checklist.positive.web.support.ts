import { expect } from '@playwright/test';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { OnboardingApi } from '@shared/api/dsb/onboardingApi.js';
import { type OnboardingResponse } from '@shared/api/dsb/schemas/onboarding.schema.js';
import { OnboardingChecklistPage } from '@tests/web/dsb/hr/pages/OnboardingChecklistPage.js';

export function buildOnboardingState(overrides?: Partial<OnboardingResponse>): OnboardingResponse {
    return {
        steps: {
            create_order: { done: false, available: true },
            pick_workers: { done: false, available: false },
            confirm_shift: { done: false, available: false },
            rate_workers: { done: false, available: false },
        },
        started: true,
        celebration_seen: false,
        ...overrides,
    };
}

export function resolveFirstAvailableAction(
    steps: OnboardingResponse['steps']
): { buttonLabel: string; expectedPath: string } | undefined {
    if (!steps.create_order.done && steps.create_order.available) {
        return { buttonLabel: 'Створити замовлення', expectedPath: '/order' };
    }
    if (!steps.pick_workers.done && steps.pick_workers.available) {
        return { buttonLabel: 'Переглянути відгуки', expectedPath: '/activeOrders' };
    }
    if (!steps.confirm_shift.done && steps.confirm_shift.available) {
        return { buttonLabel: 'Перейти до змін', expectedPath: '/workspace' };
    }
    if (!steps.rate_workers.done && steps.rate_workers.available) {
        return { buttonLabel: 'Оцінити виконавців', expectedPath: '/shift-rating' };
    }
    return undefined;
}

export async function verifyAvailableCtaNavigation(
    hrPage: OnboardingChecklistPage,
    steps: OnboardingResponse['steps']
): Promise<void> {
    const action = requireDefined(
        resolveFirstAvailableAction(steps),
        'Expected at least one available undone onboarding step on dev account'
    );
    await hrPage.clickActionButtonAndVerifyPath(action.buttonLabel, action.expectedPath);
}

export async function verifyLiveRollout(
    hr: OnboardingChecklistPage,
    api: OnboardingApi,
    enabled: boolean,
    calls: string[],
    before: number
): Promise<void> {
    if (!enabled) {
        await hr.assertWidgetHidden();
        expect(calls).toEqual([]);
        return;
    }
    await expect.poll(() => calls.slice(before)).toContain('GET');
    const state = await api.getOnboarding('contact-person');
    const done = Object.values(state.steps).filter((step) => step.done).length;
    if (done === 4) {
        if (state.celebration_seen) await hr.assertWidgetHidden();
        else await expect(hr.celebrationHeading).toBeVisible();
    } else if (state.started) {
        await hr.assertChecklistVisible(`${done}/4`);
    } else {
        await hr.assertStartCardVisible();
    }
}
