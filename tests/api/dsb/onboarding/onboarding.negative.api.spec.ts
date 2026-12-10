import { expect, test } from '@playwright/test';
import { requireDsbShiftApiEnv } from '@config/env.js';
import { getShiftTestConfig } from '@config/shiftTestConfig.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { maskSensitive } from '@shared/api/httpClient.js';
import { OnboardingApi } from '@shared/api/dsb/onboardingApi.js';
import { onboardingUnknownActionErrorSchema } from '@shared/api/dsb/schemas/onboarding.schema.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { pollUntil } from '@shared/helpers/polling.js';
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
        test.describe.configure({ timeout: 90_000 });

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

        test('[API-ONBOARD-005] Supervisor cross-role 403, invalid POST 400 non-mutation, refused/archived/deleted order boundaries, and premature celebration_seen', async () => {
            const dsbEnv = requireDsbShiftApiEnv();
            const shiftCfg = getShiftTestConfig();
            const cleanup = new CleanupRegistry();
            const api = new OnboardingApi(dsbEnv.apiUrl);

            try {
                const sup = await api.resetSupervisorAndLogin();
                cleanup.register('reset test supervisor to fresh 0%', async () => {
                    await api.resetSupervisor();
                });

                // 1. Supervisor calling /contact-person/onboarding/ (GET & POST) -> 403
                const supToCpGet = await api.getOnboardingRaw('contact-person', { token: sup.token });
                expect(supToCpGet.status).toBe(403);
                assertNoServerInfoLeak(serializeBody(supToCpGet.data));

                const supToCpPost = await api.postOnboardingRaw(
                    { action: 'start' },
                    { roleEndpoint: 'contact-person', token: sup.token }
                );
                expect(supToCpPost.status).toBe(403);
                assertNoServerInfoLeak(serializeBody(supToCpPost.data));

                // 2. Invalid POST on /supervisor/onboarding/ -> 400 Unknown action. and does not mutate started/celebration_seen
                const badSupPost = await api.postOnboardingRaw(
                    { action: 'reset' },
                    { roleEndpoint: 'supervisor', token: sup.token }
                );
                expect(badSupPost.status).toBe(400);
                assertSchema(onboardingUnknownActionErrorSchema, badSupPost.data, 'Supervisor invalid POST action');
                assertNoServerInfoLeak(serializeBody(badSupPost.data));

                const afterBadPost = await api.getOnboarding('supervisor', undefined, sup.token);
                expect(afterBadPost.started).toBe(false);
                expect(afterBadPost.celebration_seen).toBe(false);

                // 3. Archived order boundary: counts for create_order.done=true, does NOT open pick_workers.available
                const hrAuthOverrides: ApiAuthOverrides = {
                    hr: { phone: dsbEnv.hrPhone, otp: dsbEnv.hrOtp },
                    agent: { email: dsbEnv.agentEmail, password: dsbEnv.agentPassword },
                };
                const ordersApi = new OrdersApi(dsbEnv.apiUrl, undefined, hrAuthOverrides);
                const tenantsApi = new TenantsApi(dsbEnv.apiUrl, undefined, hrAuthOverrides);
                const contractorCrm = await tenantsApi.getContractorByPhoneAsAgent(dsbEnv.contractorPhone);
                const matchedCategories = await tenantsApi.resolveStoreMatchingCategories(
                    contractorCrm.categories,
                    sup.companyId
                );
                const pickedCategory = requireDefined(
                    matchedCategories[0],
                    `No store-matching category found for company ${sup.companyId}`
                );

                const { order, shiftId } = await api.createOrderAsSupervisor(sup.token, sup.companyId, {
                    categoryId: pickedCategory.id,
                    categoryName: pickedCategory.name,
                    testId: `API-ONBOARD-005-${Date.now()}`,
                    hourlyRate: pickedCategory.hourlyRate,
                    timingOverrides: shiftCfg,
                });
                cleanup.register(`cleanup archived onboarding order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });

                // 3a. Refused application must NOT complete pick_workers
                const authApi = new ToworkAuthApi(dsbEnv.apiUrl);
                const shiftsApi = new ShiftsApi(dsbEnv.apiUrl, undefined, hrAuthOverrides);
                const contractorAuth = await authApi.loginContractorWithOtp(
                    dsbEnv.contractorPhone,
                    dsbEnv.contractorOtp
                );
                const visible = await pollUntil(
                    async () =>
                        (await shiftsApi.isOrderVisibleInOpenFeed(contractorAuth.token, order.id)) ? true : null,
                    { timeoutMs: 20_000, intervalMs: 1500, description: `Order ${order.id} visible in open feed` }
                );
                expect(visible).toBe(true);

                const appliedId = await shiftsApi.applyToShiftAsContractor(contractorAuth.token, shiftId, order.id);
                await shiftsApi.resolveSecurityCheckIfNeeded(contractorAuth.token, appliedId);
                const refuseReasonId = await shiftsApi.getFirstActiveRefuseReasonId();
                const refuseRes = await api.patchOpenShiftAsSupervisor(sup.token, contractorCrm.id, {
                    refuse: [appliedId],
                    refuse_reason_id: refuseReasonId,
                });
                expect(
                    refuseRes.status,
                    `Supervisor refuse must return 200: ${JSON.stringify(maskSensitive(refuseRes.data))}`
                ).toBe(200);
                const afterRefuse = await api.getOnboarding('supervisor', undefined, sup.token);
                expect(afterRefuse.steps.pick_workers.done, 'refused must not complete pick_workers').toBe(false);

                // 3b. Deleted order exclusion: status=deleted must NOT count for create_order.done
                await ordersApi.changeOrderStatusAsCrm(order.id, 'deleted', true);

                const afterDelete = await api.getOnboarding('supervisor', undefined, sup.token);
                expect(afterDelete.steps.create_order, 'deleted order must not count as create_order.done').toEqual({
                    done: false,
                    available: true,
                });
                expect(afterDelete.steps.pick_workers).toEqual({ done: false, available: false });
                expect(afterDelete.steps.confirm_shift).toEqual({ done: false, available: false });
                expect(afterDelete.steps.rate_workers).toEqual({ done: false, available: false });

                // 4. Premature POST {"action":"celebration_seen"} at 0% (started=false, all steps done=false):
                //    BE accepts it (200) and persists celebration_seen=true without mutating started or steps
                const prematureCelebration = await api.postOnboardingAction('celebration_seen', undefined, {
                    roleEndpoint: 'supervisor',
                    token: sup.token,
                });
                expect(prematureCelebration).toEqual({
                    steps: {
                        create_order: { done: false, available: true },
                        pick_workers: { done: false, available: false },
                        confirm_shift: { done: false, available: false },
                        rate_workers: { done: false, available: false },
                    },
                    started: false,
                    celebration_seen: true,
                });
                expect(await api.getOnboarding('supervisor', undefined, sup.token)).toEqual(prematureCelebration);

                // 5. Archived order boundary: counts for create_order.done=true, does NOT open pick_workers.available
                const { order: archivedOrder } = await api.createOrderAsSupervisor(sup.token, sup.companyId, {
                    categoryId: pickedCategory.id,
                    categoryName: pickedCategory.name,
                    testId: `API-ONBOARD-005-ARCH-${Date.now()}`,
                    hourlyRate: pickedCategory.hourlyRate,
                    timingOverrides: shiftCfg,
                });
                cleanup.register(`cleanup archived onboarding order ${archivedOrder.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(archivedOrder.id);
                });
                await ordersApi.changeOrderStatusAsCrm(archivedOrder.id, 'archived', true);

                const afterArchive = await api.getOnboarding('supervisor', undefined, sup.token);
                expect(afterArchive.steps.create_order).toEqual({ done: true, available: true });
                expect(afterArchive.steps.pick_workers).toEqual({ done: false, available: false });
                expect(afterArchive.steps.confirm_shift).toEqual({ done: false, available: false });
                expect(afterArchive.steps.rate_workers).toEqual({ done: false, available: false });
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
