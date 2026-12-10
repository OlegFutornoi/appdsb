import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { OnboardingChecklistPage } from '@tests/web/dsb/hr/pages/OnboardingChecklistPage.js';

test.describe(
    'DSB Manager Onboarding Checklist Web UI (Negative & Feature Flag Gate) — https://redmine.eco-n-tech.co.uk/issues/23348 https://redmine.eco-n-tech.co.uk/issues/23580',
    {
        tag: [
            '@dsb_hr', // product
            '@prod_safe', // safety
            '@regression', // level
            '@negative', // type
            '@boundary', // type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 90_000 });

        test('[HR-ONBOARD-003] Feature flag OFF blocks widget and /onboarding/ API calls; 400 Unknown action. never leaks to UI', async ({
            page,
        }) => {
            const env = getEnv();
            const baseUrl = requireDefined(env.DSB_BUSINESS_WEB_URL, 'Missing DSB_BUSINESS_WEB_URL');
            const hrPhone = requireDefined(env.DSB_FORA_HR_PHONE, 'Missing DSB_FORA_HR_PHONE');
            const hrOtp = requireDefined(env.DSB_FORA_HR_OTP, 'Missing DSB_FORA_HR_OTP');

            const hrPage = new OnboardingChecklistPage(page, baseUrl);
            let flagEnabled = false;
            const onboardingRequestsWhileFlagOff: string[] = [];

            await page.route('**/v1/users/portal-features/**', async (route) => {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify(
                        flagEnabled
                            ? { onboarding_checklist: { business: true } }
                            : { onboarding_checklist: { business: false } }
                    ),
                });
            });

            await page.route('**/v1/users/contact-person/onboarding/**', async (route) => {
                if (!flagEnabled) {
                    onboardingRequestsWhileFlagOff.push(`${route.request().method()} ${route.request().url()}`);
                    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
                    return;
                }
                if (route.request().method() === 'POST') {
                    await route.fulfill({
                        status: 400,
                        contentType: 'application/json',
                        body: JSON.stringify({ detail: 'Unknown action.' }),
                    });
                    return;
                }
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        steps: {
                            create_order: { done: false, available: true },
                            pick_workers: { done: false, available: false },
                            confirm_shift: { done: false, available: false },
                            rate_workers: { done: false, available: false },
                        },
                        started: false,
                        celebration_seen: false,
                    }),
                });
            });

            try {
                hrPage.startRuntimeGuard();
                await page.setViewportSize({ width: 1440, height: 900 });
                await hrPage.loginWithPhoneOtp(hrPhone, hrOtp);
                await hrPage.gotoWorkspaceAwaitingPortalFeatures();

                // 1. Flag OFF -> widget hidden, zero /onboarding/ network calls, zero runtime errors
                await hrPage.assertWidgetHidden();
                expect(
                    onboardingRequestsWhileFlagOff,
                    'FE must not call /onboarding/ when onboarding_checklist.business is false'
                ).toEqual([]);
                hrPage.assertZeroRuntimeErrors();

                // 2. Flag ON + POST returns 400 {"detail":"Unknown action."} -> raw error string never shown, zero uncaught page errors
                flagEnabled = true;
                await hrPage.gotoWorkspaceAwaitingOnboarding();
                await hrPage.assertStartCardVisibleAndClickStart(400);
                await hrPage.assertUnknownActionTextNotVisible();
                hrPage.assertZeroPageErrors();
            } finally {
                hrPage.stopRuntimeGuard();
                await page.unrouteAll({ behavior: 'ignoreErrors' });
            }
        });
    }
);
