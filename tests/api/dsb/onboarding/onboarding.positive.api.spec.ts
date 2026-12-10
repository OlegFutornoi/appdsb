import { expect, test } from '@playwright/test';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { OnboardingApi } from '@shared/api/dsb/onboardingApi.js';
import {
    contactPersonMeOnboardingSchema,
    FORBIDDEN_ONBOARDING_ME_KEYS,
} from '@shared/api/dsb/schemas/onboarding.schema.js';

test.describe(
    'DSB Manager Onboarding Checklist API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23348 https://redmine.eco-n-tech.co.uk/issues/23580',
    {
        tag: [
            '@dsb_hr_api', // product
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-ONBOARD-001] Verifies portal-features flag, /me/ non-leak, strict GET /onboarding/ contract, and query-param invariance', async () => {
            const api = new OnboardingApi();

            // 1. portal-features exposes onboarding_checklist: { business: boolean } with no crm key
            const portalFeatures = await api.getPortalFeatures('hr');
            expect(typeof portalFeatures.onboarding_checklist.business).toBe('boolean');
            expect(Object.prototype.hasOwnProperty.call(portalFeatures.onboarding_checklist, 'crm')).toBe(false);

            // 2. /users/contact-person/me/ does not leak onboarding fields and includes can_access_hr_applications
            const meRes = await api.getContactPersonMeRaw('hr');
            expect(meRes.status).toBe(200);
            const meBody = meRes.data ?? {};
            for (const forbiddenKey of FORBIDDEN_ONBOARDING_ME_KEYS) {
                expect(
                    Object.prototype.hasOwnProperty.call(meBody, forbiddenKey),
                    `/me/ must not leak "${forbiddenKey}"`
                ).toBe(false);
            }
            assertSchema(contactPersonMeOnboardingSchema, meBody, 'GET /v1/users/contact-person/me/');

            // 3. GET /v1/users/contact-person/onboarding/ matches strict 3-key Zod contract and create_order.available === true
            const onboarding = await api.getOnboarding('contact-person');
            expect(onboarding.steps.create_order.available).toBe(true);

            // 4. Query params (scope=group, tab=all, action=start) are ignored and return identical payload
            const onboardingWithQuery = await api.getOnboarding('contact-person', {
                scope: 'group',
                tab: 'all',
                action: 'start',
            });
            expect(onboardingWithQuery).toEqual(onboarding);
        });

        test('[API-ONBOARD-002] POST /onboarding/ with action="start" is idempotent and resists mass-assignment of started/celebration_seen', async () => {
            const api = new OnboardingApi();

            const before = await api.getOnboarding('contact-person');

            // Attempt mass-assignment alongside action="start": extra keys must be ignored and celebration_seen untouched
            const after = await api.postOnboardingAction('start', {
                started: false,
                celebration_seen: !before.celebration_seen,
                current_step: 'create_order',
                step_status: 'blocked',
            });

            expect(after.started).toBe(true);
            expect(after.celebration_seen).toBe(before.celebration_seen);
            expect(after.steps).toEqual(before.steps);

            // Repeat call remains idempotent and persisted state matches on re-fetch
            const repeat = await api.postOnboardingAction('start');
            expect(repeat).toEqual(after);

            const persisted = await api.getOnboarding('contact-person');
            expect(persisted).toEqual(after);
        });
    }
);
