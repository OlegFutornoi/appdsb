import { z } from 'zod';

export const onboardingStepStateSchema = z.strictObject({
    done: z.boolean(),
    available: z.boolean(),
});

export const onboardingStepsSchema = z.strictObject({
    create_order: onboardingStepStateSchema,
    pick_workers: onboardingStepStateSchema,
    confirm_shift: onboardingStepStateSchema,
    rate_workers: onboardingStepStateSchema,
});

export const onboardingResponseSchema = z.strictObject({
    steps: onboardingStepsSchema,
    started: z.boolean(),
    celebration_seen: z.boolean(),
});

export const portalFeaturesOnboardingBlockSchema = z.strictObject({
    business: z.boolean(),
});

export const portalFeaturesResponseSchema = z.looseObject({
    onboarding_checklist: portalFeaturesOnboardingBlockSchema,
});

export const onboardingUnknownActionErrorSchema = z.strictObject({
    detail: z.literal('Unknown action.'),
});

export const contactPersonMeOnboardingSchema = z.looseObject({
    can_access_hr_applications: z.boolean(),
});

export const FORBIDDEN_ONBOARDING_ME_KEYS = [
    'steps',
    'started',
    'celebration_seen',
    'onboarding_visible',
    'current_step',
    'step_status',
    'reason',
    'percent',
] as const;

export type OnboardingStepState = z.infer<typeof onboardingStepStateSchema>;
export type OnboardingSteps = z.infer<typeof onboardingStepsSchema>;
export type OnboardingResponse = z.infer<typeof onboardingResponseSchema>;
export type PortalFeaturesResponse = z.infer<typeof portalFeaturesResponseSchema>;
