import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { OnboardingApi } from '@shared/api/dsb/onboardingApi.js';
import { type OnboardingResponse } from '@shared/api/dsb/schemas/onboarding.schema.js';
import { OnboardingChecklistPage } from '@tests/web/dsb/hr/pages/OnboardingChecklistPage.js';

function buildOnboardingState(overrides?: Partial<OnboardingResponse>): OnboardingResponse {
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

function resolveFirstAvailableAction(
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

async function verifyAvailableCtaNavigation(
    hrPage: OnboardingChecklistPage,
    steps: OnboardingResponse['steps']
): Promise<void> {
    const action = requireDefined(
        resolveFirstAvailableAction(steps),
        'Expected at least one available undone onboarding step on dev account'
    );
    await hrPage.clickActionButtonAndVerifyPath(action.buttonLabel, action.expectedPath);
}

test.describe(
    'DSB Manager Onboarding Checklist Web UI (Positive, Desktop & Mobile) — https://redmine.eco-n-tech.co.uk/issues/23348 https://redmine.eco-n-tech.co.uk/issues/23580',
    {
        tag: [
            '@dsb_hr', // product
            '@prod_safe', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 90_000 });

        test('[HR-ONBOARD-001] Live BE+FE integration on Desktop and Mobile: renders progress, collapses to ring, expands, and navigates to /shift-rating', async ({
            page,
            browser,
        }) => {
            const env = getEnv();
            const baseUrl = requireDefined(env.DSB_BUSINESS_WEB_URL, 'Missing DSB_BUSINESS_WEB_URL');
            const hrPhone = requireDefined(env.DSB_FORA_HR_PHONE, 'Missing DSB_FORA_HR_PHONE');
            const hrOtp = requireDefined(env.DSB_FORA_HR_OTP, 'Missing DSB_FORA_HR_OTP');

            // Ground expected state from real BE API
            const api = new OnboardingApi();
            const portalFeatures = await api.getPortalFeatures('hr');
            expect(
                portalFeatures.onboarding_checklist.business,
                'onboarding_checklist.business must be true on dev'
            ).toBe(true);
            const liveOnboarding = await api.getOnboarding('contact-person');
            const doneCount = Object.values(liveOnboarding.steps).filter((s) => s.done).length;
            const expectedPercent = `${doneCount * 25}%`;

            const hrPage = new OnboardingChecklistPage(page, baseUrl);
            const observedOnboardingUrls: string[] = [];
            page.on('request', (req) => {
                if (req.url().includes('/v1/users/contact-person/onboarding/')) {
                    observedOnboardingUrls.push(`${req.method()} ${req.url()}`);
                }
            });

            try {
                hrPage.startRuntimeGuard();
                await page.setViewportSize({ width: 1440, height: 900 });
                await hrPage.loginWithPhoneOtp(hrPhone, hrOtp);

                // Verify live checklist rendered on Desktop
                await hrPage.assertChecklistVisible(`${doneCount}/4`);
                await hrPage.assertProgressRingVisible(expectedPercent);
                expect(
                    observedOnboardingUrls.some((u) => u.startsWith('GET ')),
                    'FE must fetch GET /v1/users/contact-person/onboarding/ when flag is enabled'
                ).toBe(true);

                // Collapse via X -> verify ring stays visible -> click ring -> re-expands
                await hrPage.collapseChecklistViaCloseButton();
                await hrPage.expandChecklistFromRing(expectedPercent);

                // Verify CTA navigation for the currently available step
                await verifyAvailableCtaNavigation(hrPage, liveOnboarding.steps);

                hrPage.assertZeroRuntimeErrors();

                // Verify Mobile viewport (390x844) renders checklist cleanly
                const storageState = await page.context().storageState();
                const mobileCtx = await browser.newContext({
                    viewport: { width: 390, height: 844 },
                    storageState,
                });
                try {
                    const mobilePage = await mobileCtx.newPage();
                    const mobileHrPage = new OnboardingChecklistPage(mobilePage, baseUrl);
                    mobileHrPage.startRuntimeGuard();
                    await mobileHrPage.gotoWorkspace();
                    await mobileHrPage.assertChecklistVisible(`${doneCount}/4`);
                    await mobileHrPage.collapseChecklistViaCloseButton();
                    await mobileHrPage.expandChecklistFromRing(expectedPercent);
                    mobileHrPage.assertZeroRuntimeErrors();
                    mobileHrPage.stopRuntimeGuard();
                } finally {
                    await mobileCtx.close();
                }
            } finally {
                hrPage.stopRuntimeGuard();
                await page.unrouteAll({ behavior: 'ignoreErrors' });
            }
        });

        test('[HR-ONBOARD-002] Full state-machine UI integration: start card (POST start), 0% unavailable steps, no-HR-access copy, celebration screen (POST celebration_seen), and hidden state', async ({
            page,
        }) => {
            const env = getEnv();
            const baseUrl = requireDefined(env.DSB_BUSINESS_WEB_URL, 'Missing DSB_BUSINESS_WEB_URL');
            const hrPhone = requireDefined(env.DSB_FORA_HR_PHONE, 'Missing DSB_FORA_HR_PHONE');
            const hrOtp = requireDefined(env.DSB_FORA_HR_OTP, 'Missing DSB_FORA_HR_OTP');

            const hrPage = new OnboardingChecklistPage(page, baseUrl);
            let currentOnboarding: OnboardingResponse = buildOnboardingState({ started: false });
            let mockCanAccessHrApps = true;
            const postedActions: string[] = [];

            await page.route('**/v1/users/portal-features/**', async (route) => {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ onboarding_checklist: { business: true } }),
                });
            });

            await page.route('**/v1/users/contact-person/me/**', async (route) => {
                const res = await route.fetch();
                const json = (await res.json()) as Record<string, unknown>;
                json.can_access_hr_applications = mockCanAccessHrApps;
                await route.fulfill({ response: res, json });
            });

            await page.route('**/v1/users/contact-person/onboarding/**', async (route) => {
                if (route.request().method() === 'POST') {
                    const payload = (route.request().postDataJSON() ?? {}) as { action?: string };
                    if (payload.action) postedActions.push(payload.action);
                    if (payload.action === 'start') {
                        currentOnboarding = { ...currentOnboarding, started: true };
                    } else if (payload.action === 'celebration_seen') {
                        currentOnboarding = { ...currentOnboarding, celebration_seen: true };
                    }
                }
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify(currentOnboarding),
                });
            });

            try {
                hrPage.startRuntimeGuard();
                await page.setViewportSize({ width: 1440, height: 900 });
                await hrPage.loginWithPhoneOtp(hrPhone, hrOtp);

                // 1. started=false, 0/4 -> start card -> clicking Start sends POST {"action":"start"}
                await hrPage.assertStartCardVisibleAndClickStart(200);
                await expect.poll(() => postedActions).toContain('start');
                await hrPage.assertChecklistVisible('0/4');
                await hrPage.assertStepButtonEnabled('Створити замовлення');

                // Step 2 (pick_workers) is unavailable -> button disabled
                await hrPage.expandStepByTitle('Підберіть виконавців');
                await hrPage.assertStepButtonDisabled('Переглянути відгуки');

                // 2. No HR applications access (can_access_hr_applications=false) with pick_workers undone -> platform text, no button
                mockCanAccessHrApps = false;
                currentOnboarding = buildOnboardingState({
                    started: true,
                    steps: {
                        create_order: { done: true, available: true },
                        pick_workers: { done: false, available: false },
                        confirm_shift: { done: false, available: false },
                        rate_workers: { done: false, available: false },
                    },
                });
                await hrPage.gotoWorkspace();
                await hrPage.assertChecklistVisible('1/4');
                await hrPage.assertPlatformAssigningTextVisible();

                // 3. When pick_workers becomes done -> crossed-out, platform text hidden
                currentOnboarding = buildOnboardingState({
                    started: true,
                    steps: {
                        create_order: { done: true, available: true },
                        pick_workers: { done: true, available: false },
                        confirm_shift: { done: false, available: true },
                        rate_workers: { done: false, available: false },
                    },
                });
                await hrPage.gotoWorkspace();
                await hrPage.assertChecklistVisible('2/4');
                await hrPage.assertPlatformAssigningTextHidden();
                await hrPage.assertStepButtonEnabled('Перейти до змін');

                // 4. All 4 steps done & celebration_seen=false -> celebration screen visible & POST {"action":"celebration_seen"} sent
                currentOnboarding = {
                    steps: {
                        create_order: { done: true, available: true },
                        pick_workers: { done: true, available: false },
                        confirm_shift: { done: true, available: false },
                        rate_workers: { done: true, available: false },
                    },
                    started: true,
                    celebration_seen: false,
                };
                await hrPage.gotoWorkspaceAwaitingOnboarding();
                await hrPage.assertCelebrationVisibleAndDismiss();
                await expect.poll(() => postedActions, { timeout: 10_000 }).toContain('celebration_seen');

                // 5. All 4 steps done & celebration_seen=true -> widget hidden completely after onboarding GET settles
                await hrPage.gotoWorkspaceAwaitingOnboarding();
                await hrPage.assertWidgetHidden();

                hrPage.assertZeroRuntimeErrors();
            } finally {
                hrPage.stopRuntimeGuard();
                await page.unrouteAll({ behavior: 'ignoreErrors' });
            }
        });
    }
);

async function verifyLiveRollout(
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

test.describe(
    'DSB live onboarding visibility — https://redmine.eco-n-tech.co.uk/issues/23348 https://redmine.eco-n-tech.co.uk/issues/23580',
    {
        tag: [
            '@dsb_hr', // product
            '@prod', // environment
            '@prod_safe', // safety
            '@smoke', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[HR-ONBOARD-004] Live HR workspace follows the rollout flag on desktop and mobile', async ({ page }) => {
            test.setTimeout(90000);
            const env = getEnv();
            const api = new OnboardingApi();
            const enabled = (await api.getPortalFeatures('hr')).onboarding_checklist.business;
            const hr = new OnboardingChecklistPage(page, requireDefined(env.DSB_BUSINESS_WEB_URL, 'Missing HR URL'));
            const calls: string[] = [];
            page.on('request', (req) => {
                if (req.url().includes('/v1/users/contact-person/onboarding/')) calls.push(req.method());
            });
            hr.startRuntimeGuard();
            try {
                await hr.loginWithPhoneOtp(
                    requireDefined(env.DSB_FORA_HR_PHONE, 'Missing HR phone'),
                    requireDefined(env.DSB_FORA_HR_OTP, 'Missing HR OTP')
                );
                for (const viewport of [
                    { width: 1440, height: 900 },
                    { width: 390, height: 844 },
                ]) {
                    await page.setViewportSize(viewport);
                    const before = calls.length;
                    await hr.gotoWorkspaceAwaitingPortalFeatures();
                    await verifyLiveRollout(hr, api, enabled, calls, before);
                    expect(calls.slice(before)).not.toContain('POST');
                }
                hr.assertZeroRuntimeErrors();
            } finally {
                hr.stopRuntimeGuard();
            }
        });
    }
);
