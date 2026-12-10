import { expect, test } from '@playwright/test';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { OnboardingApi } from '@shared/api/dsb/onboardingApi.js';
import { onboardingUnknownActionErrorSchema } from '@shared/api/dsb/schemas/onboarding.schema.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function serializeBody(data: unknown): string {
    return typeof data === 'string' ? data : JSON.stringify(data);
}

test.describe(
    'DSB Manager Onboarding Checklist API (Negative, Security & BVA) — https://redmine.eco-n-tech.co.uk/issues/23348 https://redmine.eco-n-tech.co.uk/issues/23580',
    {
        tag: [
            '@dsb_hr_api', // product
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@boundary', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-ONBOARD-003] Rejects invalid/legacy/fuzz POST actions (400 Unknown action.) and enforces role/auth isolation (403/401)', async () => {
            const api = new OnboardingApi();

            const invalidPayloads: Array<{
                label: string;
                body: Record<string, unknown>;
                query?: Record<string, string>;
            }> = [
                { label: 'empty body', body: {} },
                { label: 'empty string action', body: { action: '' } },
                { label: 'whitespace-only action', body: { action: '   ' } },
                { label: 'numeric action', body: { action: 123 } },
                { label: 'oversized 512-char action', body: { action: 'a'.repeat(512) } },
                { label: 'unsupported reset action', body: { action: 'reset' } },
                { label: 'legacy contract body', body: { current_step: 'completed', step_status: 'action_required' } },
                { label: 'action only in query', body: {}, query: { action: 'start' } },
                { label: 'null action', body: { action: null } },
                { label: 'injection fuzz string', body: { action: "' OR 1=1 -- <script>alert(1)</script>" } },
            ];

            for (const testCase of invalidPayloads) {
                const res = await api.postOnboardingRaw(testCase.body, {
                    roleEndpoint: 'contact-person',
                    actor: 'hr',
                    query: testCase.query,
                });
                expect(res.status, `${testCase.label} must return 400`).toBe(400);
                assertSchema(onboardingUnknownActionErrorSchema, res.data, `POST onboarding (${testCase.label})`);
                assertNoServerInfoLeak(serializeBody(res.data));
            }

            // Cross-role URL isolation: primary contact-person calling /supervisor/onboarding/ -> 403
            const cpToSupGet = await api.getOnboardingRaw('supervisor', { actor: 'hr' });
            expect(cpToSupGet.status).toBe(403);
            assertNoServerInfoLeak(serializeBody(cpToSupGet.data));

            const cpToSupPost = await api.postOnboardingRaw(
                { action: 'start' },
                { roleEndpoint: 'supervisor', actor: 'hr' }
            );
            expect(cpToSupPost.status).toBe(403);
            assertNoServerInfoLeak(serializeBody(cpToSupPost.data));

            // Agent role forbidden on both endpoints -> 403
            for (const roleEndpoint of ['contact-person', 'supervisor'] as const) {
                const agentGet = await api.getOnboardingRaw(roleEndpoint, { actor: 'agent' });
                expect(agentGet.status, `Agent GET ${roleEndpoint}/onboarding must be 403`).toBe(403);
                assertNoServerInfoLeak(serializeBody(agentGet.data));

                const agentPost = await api.postOnboardingRaw({ action: 'start' }, { roleEndpoint, actor: 'agent' });
                expect(agentPost.status, `Agent POST ${roleEndpoint}/onboarding must be 403`).toBe(403);
                assertNoServerInfoLeak(serializeBody(agentPost.data));
            }

            // Unauthenticated & invalid JWT -> 401 on both endpoints
            for (const actor of ['none', 'invalid'] as const) {
                for (const roleEndpoint of ['contact-person', 'supervisor'] as const) {
                    const unauthGet = await api.getOnboardingRaw(roleEndpoint, { actor });
                    expect(unauthGet.status, `${actor} GET ${roleEndpoint}/onboarding must be 401`).toBe(401);
                    assertNoServerInfoLeak(serializeBody(unauthGet.data));

                    const unauthPost = await api.postOnboardingRaw({ action: 'start' }, { roleEndpoint, actor });
                    expect(unauthPost.status, `${actor} POST ${roleEndpoint}/onboarding must be 401`).toBe(401);
                    assertNoServerInfoLeak(serializeBody(unauthPost.data));
                }
            }
        });
    }
);
