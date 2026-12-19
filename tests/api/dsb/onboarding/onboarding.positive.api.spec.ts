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
import {
    contactPersonMeOnboardingSchema,
    FORBIDDEN_ONBOARDING_ME_KEYS,
} from '@shared/api/dsb/schemas/onboarding.schema.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { holdActiveShift } from '@shared/helpers/shiftHold.js';

function formatPlannedDuration(startUtc: Date, endUtc: Date): string {
    const totalSeconds = Math.max(60, Math.round((endUtc.getTime() - startUtc.getTime()) / 1000));
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

test.describe(
    'DSB onboarding reads — https://redmine.eco-n-tech.co.uk/issues/23348 https://redmine.eco-n-tech.co.uk/issues/23580',
    {
        tag: [
            '@dsb_hr_api', // product
            '@prod', // environment
            '@prod_safe', // safety
            '@smoke', // level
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
    }
);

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
        test.describe.configure({ timeout: 120_000 });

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

        test('[API-ONBOARD-004] Full real BE onboarding lifecycle 0% -> 25% -> 50% -> 75% -> 100% -> celebration_seen on freshly reset supervisor', async () => {
            const dsbEnv = requireDsbShiftApiEnv();
            const shiftCfg = getShiftTestConfig();
            const cleanup = new CleanupRegistry();
            const onboardingApi = new OnboardingApi(dsbEnv.apiUrl);
            const authApi = new ToworkAuthApi(dsbEnv.apiUrl);

            try {
                // 0. Reset dedicated supervisor fixture -> guaranteed fresh 0%
                const sup = await onboardingApi.resetSupervisorAndLogin();
                cleanup.register('reset test supervisor to fresh 0%', async () => {
                    await onboardingApi.resetSupervisor();
                });

                const hrAuthOverrides: ApiAuthOverrides = {
                    hr: { phone: dsbEnv.hrPhone, otp: dsbEnv.hrOtp },
                    agent: { email: dsbEnv.agentEmail, password: dsbEnv.agentPassword },
                };
                const ordersApi = new OrdersApi(dsbEnv.apiUrl, undefined, hrAuthOverrides);
                const shiftsApi = new ShiftsApi(dsbEnv.apiUrl, undefined, hrAuthOverrides);
                const tenantsApi = new TenantsApi(dsbEnv.apiUrl, undefined, hrAuthOverrides);

                // Verify supervisor /me/ has no leaked onboarding fields
                const supMeRes = await onboardingApi.getSupervisorMeRaw(sup.token);
                expect(supMeRes.status).toBe(200);
                const supMeBody = supMeRes.data ?? {};
                for (const key of FORBIDDEN_ONBOARDING_ME_KEYS) {
                    expect(Object.prototype.hasOwnProperty.call(supMeBody, key)).toBe(false);
                }
                const parsedSupMe = assertSchema(
                    contactPersonMeOnboardingSchema,
                    supMeBody,
                    'GET /v1/users/supervisor/me/'
                );

                // 1. Fresh 0% state — manager's existing orders do NOT leak into supervisor scope (even with ?scope=group)
                const step0 = await onboardingApi.getOnboarding('supervisor', { scope: 'group' }, sup.token);
                expect(step0).toEqual({
                    steps: {
                        create_order: { done: false, available: true },
                        pick_workers: { done: false, available: false },
                        confirm_shift: { done: false, available: false },
                        rate_workers: { done: false, available: false },
                    },
                    started: false,
                    celebration_seen: false,
                });

                // 2. POST {"action":"start"} -> started=true, celebration_seen=false, persisted on GET
                const afterStart = await onboardingApi.postOnboardingAction(
                    'start',
                    { celebration_seen: true },
                    { roleEndpoint: 'supervisor', token: sup.token }
                );
                expect(afterStart.started).toBe(true);
                expect(afterStart.celebration_seen).toBe(false);
                expect(await onboardingApi.getOnboarding('supervisor', undefined, sup.token)).toEqual(afterStart);

                // 3. Prepare contractor + store-matching category
                const contractorAuth = await authApi.loginContractorWithOtp(
                    dsbEnv.contractorPhone,
                    dsbEnv.contractorOtp
                );
                const contractorToken = contractorAuth.token;
                const contractorCrm = await tenantsApi.getContractorByPhoneAsAgent(dsbEnv.contractorPhone);
                const matchedCategories = await tenantsApi.resolveStoreMatchingCategories(
                    contractorCrm.categories,
                    sup.companyId
                );
                const pickedCategory = requireDefined(
                    matchedCategories[0],
                    `No store-matching category found for company ${sup.companyId}`
                );

                // 4. Supervisor creates active order (single immediate shift for full 0% -> 100% lifecycle)
                const { order, shiftId, schedule } = await onboardingApi.createOrderAsSupervisor(
                    sup.token,
                    sup.companyId,
                    {
                        categoryId: pickedCategory.id,
                        categoryName: pickedCategory.name,
                        testId: `API-ONBOARD-004-${Date.now()}`,
                        hourlyRate: pickedCategory.hourlyRate,
                        timingOverrides: shiftCfg,
                    }
                );
                cleanup.register(`cleanup DSB onboarding order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });
                expect(order.status).toBe('active');

                const step25 = await onboardingApi.getOnboarding('supervisor', undefined, sup.token);
                expect(step25.steps.create_order).toEqual({ done: true, available: true });
                expect(step25.steps.pick_workers).toEqual({
                    done: false,
                    available: parsedSupMe.can_access_hr_applications,
                });
                expect(step25.steps.confirm_shift).toEqual({ done: false, available: false });
                expect(step25.steps.rate_workers).toEqual({ done: false, available: false });

                // Wait for order in contractor open feed
                const visibleInFeed = await pollUntil(
                    async () => ((await shiftsApi.isOrderVisibleInOpenFeed(contractorToken, order.id)) ? true : null),
                    { timeoutMs: 20_000, intervalMs: 1500, description: `Order ${order.id} visible in open feed` }
                );
                expect(visibleInFeed).toBe(true);

                // 5. Negative intermediate states for pick_workers: applied -> withdrawn MUST NOT mark pick_workers done
                const appliedShift1 = await shiftsApi.applyToShiftAsContractor(contractorToken, shiftId, order.id);
                await shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, appliedShift1);
                const afterApplied = await onboardingApi.getOnboarding('supervisor', undefined, sup.token);
                expect(afterApplied.steps.pick_workers.done, 'applied must not complete pick_workers').toBe(false);

                await shiftsApi.withdrawShiftAsContractor(contractorToken, appliedShift1, 'AQA #23580 withdraw check');
                const afterWithdrawn = await onboardingApi.getOnboarding('supervisor', undefined, sup.token);
                expect(afterWithdrawn.steps.pick_workers.done, 'withdrawn must not complete pick_workers').toBe(false);

                // 6. Re-apply after withdraw and assign -> 50% (pick_workers done, confirm_shift still unavailable until reported)
                const reapplyRes = await shiftsApi.applyToShiftsWithAnalytics(contractorToken, [shiftId]);
                expect([200, 201]).toContain(reapplyRes.status);
                const myShiftsAfterReapply = await shiftsApi.listMyShiftsForOrder(contractorToken, order.id);
                const freshAppliedShift = myShiftsAfterReapply.find(
                    (s) => s.id !== appliedShift1 && (s.status === 'applied' || s.status === 'security_check')
                );
                const assignedShiftId = reapplyRes.applies[0]?.apply_id ?? freshAppliedShift?.id ?? '';
                expect(assignedShiftId, 'Re-apply after withdraw must produce a fresh applied shift').toBeTruthy();
                await shiftsApi.resolveSecurityCheckIfNeeded(contractorToken, assignedShiftId);
                const assignRes = await onboardingApi.patchOpenShiftAsSupervisor(sup.token, contractorCrm.id, {
                    assign: [assignedShiftId],
                });
                expect(
                    assignRes.status,
                    `Supervisor assign must return 200: ${JSON.stringify(maskSensitive(assignRes.data))}`
                ).toBe(200);

                const step50 = await onboardingApi.getOnboarding('supervisor', undefined, sup.token);
                expect(step50.steps.create_order.done).toBe(true);
                expect(step50.steps.pick_workers.done).toBe(true);
                expect(step50.steps.confirm_shift).toEqual({ done: false, available: false });
                expect(step50.steps.rate_workers).toEqual({ done: false, available: false });

                // 7. Shift transitions: working -> completed (confirm_shift still unavailable) -> reported (confirm_shift becomes available!)
                const working = await shiftsApi.transitShiftAsContractor(contractorToken, assignedShiftId, 'start');
                expect(working.status).toBe('working');
                await holdActiveShift(shiftCfg.workHoldSeconds);
                const completed = await shiftsApi.transitShiftAsContractor(contractorToken, assignedShiftId, 'stop');
                expect(completed.status).toBe('completed');

                const whileCompleted = await onboardingApi.getOnboarding('supervisor', undefined, sup.token);
                expect(whileCompleted.steps.confirm_shift, 'completed must not open confirm_shift').toEqual({
                    done: false,
                    available: false,
                });

                const reported = await shiftsApi.transitShiftAsContractor(contractorToken, assignedShiftId, 'report');
                expect(reported.status).toBe('reported');

                const whileReported = await onboardingApi.getOnboarding('supervisor', undefined, sup.token);
                expect(whileReported.steps.confirm_shift, 'reported must open confirm_shift').toEqual({
                    done: false,
                    available: true,
                });
                expect(whileReported.steps.rate_workers, 'reported must not open rate_workers').toEqual({
                    done: false,
                    available: false,
                });

                // 8. Supervisor confirms shift (agreed) -> 75% (confirm_shift done, rate_workers available!)
                const plannedNewTime = formatPlannedDuration(schedule.plannedStartUtc, schedule.plannedEndUtc);
                const agreedShift = await onboardingApi.confirmShiftAsSupervisor(
                    sup.token,
                    assignedShiftId,
                    'agreed',
                    plannedNewTime
                );
                expect(agreedShift.status).toBe('agreed');

                const step75 = await onboardingApi.getOnboarding('supervisor', undefined, sup.token);
                expect(step75.steps.confirm_shift).toEqual({ done: true, available: false });
                expect(step75.steps.rate_workers).toEqual({ done: false, available: true });

                // 9. Supervisor rates agreed shift (#23575) -> 100% (all 4 done, celebration_seen still false) + duplicate rate rejected (400)
                const rateRes = await onboardingApi.rateShiftAsSupervisorRaw(
                    sup.token,
                    assignedShiftId,
                    5,
                    'AQA #23580 full flow'
                );
                expect(rateRes.status).toBe(200);

                const duplicateRateRes = await onboardingApi.rateShiftAsSupervisorRaw(
                    sup.token,
                    assignedShiftId,
                    4,
                    'Duplicate rate'
                );
                expect(duplicateRateRes.status).toBe(400);
                expect(JSON.stringify(duplicateRateRes.data)).toContain(
                    'Rating has already been submitted for this shift.'
                );

                const step100 = await onboardingApi.getOnboarding('supervisor', undefined, sup.token);
                expect(step100).toEqual({
                    steps: {
                        create_order: { done: true, available: true },
                        pick_workers: { done: true, available: parsedSupMe.can_access_hr_applications },
                        confirm_shift: { done: true, available: false },
                        rate_workers: { done: true, available: false },
                    },
                    started: true,
                    celebration_seen: false,
                });

                // 10. Live POST {"action":"celebration_seen"} -> 200, celebration_seen=true, idempotent repeat & GET persistence
                const afterCelebration = await onboardingApi.postOnboardingAction(
                    'celebration_seen',
                    { started: false },
                    { roleEndpoint: 'supervisor', token: sup.token }
                );
                expect(afterCelebration.started).toBe(true);
                expect(afterCelebration.celebration_seen).toBe(true);

                const repeatCelebration = await onboardingApi.postOnboardingAction('celebration_seen', undefined, {
                    roleEndpoint: 'supervisor',
                    token: sup.token,
                });
                expect(repeatCelebration).toEqual(afterCelebration);
                expect(await onboardingApi.getOnboarding('supervisor', undefined, sup.token)).toEqual(afterCelebration);
            } finally {
                await cleanup.runAll();
            }
        });

        test('[API-ONBOARD-006] Edge transitions: assigned-then-rejected preserves pick_workers.done and compliance confirms shift & unlocks rating', async () => {
            test.setTimeout(180_000);
            const dsbEnv = requireDsbShiftApiEnv();
            const shiftCfg = getShiftTestConfig();
            const cleanup = new CleanupRegistry();

            const onboardingApi = new OnboardingApi(dsbEnv.apiUrl);
            const authApi = new ToworkAuthApi(dsbEnv.apiUrl);
            const hrAuthOverrides: ApiAuthOverrides = {
                hr: { phone: dsbEnv.hrPhone, otp: dsbEnv.hrOtp },
                agent: { email: dsbEnv.agentEmail, password: dsbEnv.agentPassword },
            };
            const ordersApi = new OrdersApi(dsbEnv.apiUrl, undefined, hrAuthOverrides);
            const shiftsApi = new ShiftsApi(dsbEnv.apiUrl, undefined, hrAuthOverrides);
            const tenantsApi = new TenantsApi(dsbEnv.apiUrl, undefined, hrAuthOverrides);

            try {
                const sup = await onboardingApi.resetSupervisorAndLogin();
                cleanup.register('reset test supervisor to fresh 0%', async () => {
                    await onboardingApi.resetSupervisor();
                });

                const contractorCrm = await tenantsApi.getContractorByPhoneAsAgent(dsbEnv.contractorPhone);
                const matchedCategories = await tenantsApi.resolveStoreMatchingCategories(
                    contractorCrm.categories,
                    sup.companyId
                );
                const pickedCategory = requireDefined(
                    matchedCategories[0],
                    `No store-matching category found for company ${sup.companyId}`
                );
                const contractorAuth = await authApi.loginContractorWithOtp(
                    dsbEnv.contractorPhone,
                    dsbEnv.contractorOtp
                );

                // 1. Assigned-then-rejected monotonicity: pick_workers.done stays true after contractor rejects
                const { order: rejectOrder, shiftId: rejectShiftId } = await onboardingApi.createOrderAsSupervisor(
                    sup.token,
                    sup.companyId,
                    {
                        categoryId: pickedCategory.id,
                        categoryName: pickedCategory.name,
                        testId: `API-ONBOARD-006-REJ-${Date.now()}`,
                        hourlyRate: pickedCategory.hourlyRate,
                        timingOverrides: { ...shiftCfg, startOffsetMinutes: 24 * 60 },
                    }
                );
                cleanup.register(`cleanup reject order ${rejectOrder.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(rejectOrder.id);
                });

                const rejectVisible = await pollUntil(
                    async () =>
                        (await shiftsApi.isOrderVisibleInOpenFeed(contractorAuth.token, rejectOrder.id)) ? true : null,
                    { timeoutMs: 20_000, intervalMs: 1500, description: `Order ${rejectOrder.id} visible in open feed` }
                );
                expect(rejectVisible).toBe(true);

                const rejectAppliedId = await shiftsApi.applyToShiftAsContractor(
                    contractorAuth.token,
                    rejectShiftId,
                    rejectOrder.id
                );
                await shiftsApi.resolveSecurityCheckIfNeeded(contractorAuth.token, rejectAppliedId);
                const assignRejRes = await onboardingApi.patchOpenShiftAsSupervisor(sup.token, contractorCrm.id, {
                    assign: [rejectAppliedId],
                });
                expect(
                    assignRejRes.status,
                    `Supervisor assign must return 200: ${JSON.stringify(maskSensitive(assignRejRes.data))}`
                ).toBe(200);

                const afterAssign = await onboardingApi.getOnboarding('supervisor', undefined, sup.token);
                expect(afterAssign.steps.pick_workers.done).toBe(true);

                const rejected = await shiftsApi.transitShiftAsContractor(
                    contractorAuth.token,
                    rejectAppliedId,
                    'reject'
                );
                expect(rejected.status).toBe('rejected');

                const afterReject = await onboardingApi.getOnboarding('supervisor', undefined, sup.token);
                expect(
                    afterReject.steps.pick_workers.done,
                    'pick_workers.done must remain true after assigned shift is rejected'
                ).toBe(true);
                expect(afterReject.steps.confirm_shift).toEqual({ done: false, available: false });
                expect(afterReject.steps.rate_workers).toEqual({ done: false, available: false });

                // 2. confirm_shift via compliance branch -> confirm_shift.done=true & rate_workers.available=true
                const { order: compOrder, shiftId: compShiftId } = await onboardingApi.createOrderAsSupervisor(
                    sup.token,
                    sup.companyId,
                    {
                        categoryId: pickedCategory.id,
                        categoryName: pickedCategory.name,
                        testId: `API-ONBOARD-006-COMP-${Date.now()}`,
                        hourlyRate: pickedCategory.hourlyRate,
                        timingOverrides: shiftCfg,
                    }
                );
                cleanup.register(`cleanup compliance order ${compOrder.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(compOrder.id);
                });

                const compVisible = await pollUntil(
                    async () =>
                        (await shiftsApi.isOrderVisibleInOpenFeed(contractorAuth.token, compOrder.id)) ? true : null,
                    { timeoutMs: 20_000, intervalMs: 1500, description: `Order ${compOrder.id} visible in open feed` }
                );
                expect(compVisible).toBe(true);

                const compAppliedId = await shiftsApi.applyToShiftAsContractor(
                    contractorAuth.token,
                    compShiftId,
                    compOrder.id
                );
                await shiftsApi.resolveSecurityCheckIfNeeded(contractorAuth.token, compAppliedId);
                const assignCompRes = await onboardingApi.patchOpenShiftAsSupervisor(sup.token, contractorCrm.id, {
                    assign: [compAppliedId],
                });
                expect(
                    assignCompRes.status,
                    `Supervisor assign must return 200: ${JSON.stringify(maskSensitive(assignCompRes.data))}`
                ).toBe(200);

                const working = await shiftsApi.transitShiftAsContractor(contractorAuth.token, compAppliedId, 'start');
                expect(working.status).toBe('working');
                await holdActiveShift(shiftCfg.workHoldSeconds);
                const completed = await shiftsApi.transitShiftAsContractor(contractorAuth.token, compAppliedId, 'stop');
                expect(completed.status).toBe('completed');
                const reported = await shiftsApi.transitShiftAsContractor(
                    contractorAuth.token,
                    compAppliedId,
                    'report'
                );
                expect(reported.status).toBe('reported');

                const beforeComp = await onboardingApi.getOnboarding('supervisor', undefined, sup.token);
                expect(beforeComp.steps.confirm_shift).toEqual({ done: false, available: true });
                expect(beforeComp.steps.rate_workers).toEqual({ done: false, available: false });

                const complianceShift = await onboardingApi.confirmShiftAsSupervisor(
                    sup.token,
                    compAppliedId,
                    'compliance',
                    '01:00:00'
                );
                expect(complianceShift.status).toBe('compliance');

                const afterComp = await onboardingApi.getOnboarding('supervisor', undefined, sup.token);
                expect(afterComp.steps.confirm_shift, 'compliance must complete confirm_shift').toEqual({
                    done: true,
                    available: false,
                });
                expect(afterComp.steps.rate_workers, 'compliance must unlock rate_workers').toEqual({
                    done: false,
                    available: true,
                });
            } finally {
                await cleanup.runAll();
            }
        });
    }
);
