import { expect, test } from '@playwright/test';
import { requireDsbBillingApiEnv, requireDsbShiftApiEnv } from '@config/env.js';
import { getShiftTestConfig } from '@config/shiftTestConfig.js';
import { ToworkAuthApi, type ApiAuthOverrides } from '@shared/api/common/authApi.js';
import { DjangoAdminApi } from '@shared/api/common/djangoAdminApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { DashboardApi, getDynamicDashboardPeriod } from '@shared/api/dsb/dashboardApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    EXCLUDED_DIRECT_STATUS_CASES,
    getWideDashboardPeriod,
    WORKED_LEGEND_REQUIRED_TOKENS,
} from '@shared/helpers/dashboardWorkedCases.js';
import { createDsbShiftForRating, formatPlannedDurationHms } from '@shared/helpers/dsbShiftRatingFlow.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { holdActiveShift } from '@shared/helpers/shiftHold.js';

interface WorkedSnapshot {
    withWorked: number;
    withRated: number;
    workedNotRated: number;
    agreedAssignments: number;
}

function createDashboardApi(): DashboardApi {
    const env = requireDsbBillingApiEnv();
    return new DashboardApi({
        baseUrl: env.apiUrl,
        adminEmail: env.adminEmail,
        adminPassword: env.adminPassword,
    });
}

async function getWorkedSnapshot(
    api: DashboardApi,
    filter: { date_from: string; date_to: string; client: string[] }
): Promise<WorkedSnapshot> {
    const overview = await api.getOverview(filter);
    expect(overview.funnel.leaks, 'Overview funnel.leaks must be present').toBeDefined();
    expect(overview.kpis?.worked, 'Overview kpis.worked must be present').toBeDefined();
    expect(
        overview.funnel.with_worked,
        'Invariant violated: funnel.with_worked must be >= funnel.with_rated'
    ).toBeGreaterThanOrEqual(overview.funnel.with_rated);
    expect(
        overview.funnel.leaks!.worked_not_rated,
        'Invariant violated: leaks.worked_not_rated must equal with_worked - with_rated'
    ).toBe(overview.funnel.with_worked - overview.funnel.with_rated);

    return {
        withWorked: overview.funnel.with_worked,
        withRated: overview.funnel.with_rated,
        workedNotRated: overview.funnel.leaks!.worked_not_rated,
        agreedAssignments: overview.kpis!.worked.agreed_assignments,
    };
}

test.describe(
    'DSB Dashboard Funnel with_worked API (Positive Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23570',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@prod_safe', // env safety (read-only)
            '@smoke', // suite level
            '@positive', // test type
            '@orders', // feature
        ],
    },
    () => {
        test('[DSB-DASH-019] POST & GET /v1/tenants/dashboard/ match for Admin and Agent, enforce with_worked invariants, expose updated legend, and validate kpis.worked schema', async () => {
            const billingEnv = requireDsbBillingApiEnv();
            const shiftEnv = requireDsbShiftApiEnv();
            const api = createDashboardApi();
            const authApi = new ToworkAuthApi(billingEnv.apiUrl);
            const period = getDynamicDashboardPeriod(365);

            const agentAuth = await authApi.loginWithEmail(shiftEnv.agentEmail, shiftEnv.agentPassword);

            const [adminPost, adminGet, agentPost, agentGet] = await Promise.all([
                api.getOverview(period),
                api.getOverviewViaGet(period),
                api.getOverview(period, agentAuth.token),
                api.getOverviewViaGet(period, agentAuth.token),
            ]);

            expect(adminPost.funnel.created).toBe(adminGet.funnel.created);
            expect(adminPost.funnel.with_apply).toBe(adminGet.funnel.with_apply);
            expect(adminPost.funnel.with_confirmed).toBe(adminGet.funnel.with_confirmed);
            expect(adminPost.funnel.with_worked).toBe(adminGet.funnel.with_worked);
            expect(adminPost.funnel.with_rated).toBe(adminGet.funnel.with_rated);
            expect(adminPost.funnel.leaks?.worked_not_rated).toBe(adminGet.funnel.leaks?.worked_not_rated);

            expect(agentPost.funnel.created).toBe(adminPost.funnel.created);
            expect(agentPost.funnel.with_worked).toBe(adminPost.funnel.with_worked);
            expect(agentPost.funnel.with_rated).toBe(adminPost.funnel.with_rated);
            expect(agentGet.funnel.with_worked).toBe(agentPost.funnel.with_worked);
            expect(agentGet.funnel.with_rated).toBe(agentPost.funnel.with_rated);

            for (const overview of [adminPost, adminGet, agentPost, agentGet]) {
                expect(overview.funnel.with_worked).toBeGreaterThanOrEqual(overview.funnel.with_rated);
                expect(overview.funnel.leaks).toBeDefined();
                expect(overview.funnel.leaks!.worked_not_rated).toBe(
                    overview.funnel.with_worked - overview.funnel.with_rated
                );
                expect(overview.kpis?.worked).toBeDefined();
                expect(overview.kpis!.worked.agreed_assignments).toBeGreaterThanOrEqual(0);
                expect(overview.kpis!.worked.confirmed_assignments).toBeGreaterThanOrEqual(0);
            }

            const legend = adminPost.funnel.legends?.with_worked ?? '';
            expect(legend.length, 'funnel.legends.with_worked must be populated').toBeGreaterThan(0);
            for (const token of WORKED_LEGEND_REQUIRED_TOKENS) {
                expect(legend, `funnel.legends.with_worked must mention "${token}"`).toContain(token);
            }
        });
    }
);

test.describe(
    'DSB Dashboard Funnel with_worked API (Positive Lifecycle) — https://redmine.eco-n-tech.co.uk/issues/23570',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@mutating', // creates real DSB shifts on dev (cleaned up in afterEach)
            '@regression', // suite level
            '@positive', // test type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ mode: 'serial' });

        let cleanup: CleanupRegistry;

        test.beforeEach(() => {
            cleanup = new CleanupRegistry();
        });

        test.afterEach(async () => {
            await cleanup.runAll();
        });

        test('[DSB-DASH-020] Contractor FSM progression (applied -> assigned -> working -> completed -> reported -> agreed without rating) updates with_worked, with_rated, worked_not_rated, and agreed_assignments accurately', async () => {
            test.setTimeout(90_000);
            const api = createDashboardApi();
            const period = getWideDashboardPeriod();
            const dsbEnv = requireDsbShiftApiEnv(1);
            const ordersApi = new OrdersApi(dsbEnv.apiUrl, undefined, {
                hr: { phone: dsbEnv.hrPhone, otp: dsbEnv.hrOtp },
                agent: { email: dsbEnv.agentEmail, password: dsbEnv.agentPassword },
            });
            const hrProfile = await ordersApi.getHrProfile();
            const storeFilter = { ...period, client: [hrProfile.company.id] };

            const baseline = await getWorkedSnapshot(api, storeFilter);

            // 1. applied -> no increment
            const ctx = await createDsbShiftForRating({
                testId: 'DSB-DASH-020',
                targetStage: 'applied',
                cleanup,
                alwaysCleanup: true,
            });
            const afterApplied = await getWorkedSnapshot(api, storeFilter);
            expect(afterApplied).toEqual(baseline);

            // 2. assigned -> no increment
            await ctx.shiftsApi.assignContractorShiftAsHr(ctx.contractorId, ctx.contractorShiftId);
            const afterAssigned = await getWorkedSnapshot(api, storeFilter);
            expect(afterAssigned).toEqual(baseline);

            // 3. working -> no increment
            const startRes = await ctx.shiftsApi.transitShiftAsContractor(
                ctx.contractorToken,
                ctx.contractorShiftId,
                'start'
            );
            expect(startRes.status).toBe('working');
            const afterWorking = await getWorkedSnapshot(api, storeFilter);
            expect(afterWorking).toEqual(baseline);

            await holdActiveShift(ctx.shiftCfg.workHoldSeconds);

            // 4. completed (Stop) -> with_worked +1, with_rated +0, worked_not_rated +1, agreed_assignments +0
            const stopRes = await ctx.shiftsApi.transitShiftAsContractor(
                ctx.contractorToken,
                ctx.contractorShiftId,
                'stop'
            );
            expect(stopRes.status).toBe('completed');
            const afterCompleted = await getWorkedSnapshot(api, storeFilter);
            expect(afterCompleted.withWorked).toBe(baseline.withWorked + 1);
            expect(afterCompleted.withRated).toBe(baseline.withRated);
            expect(afterCompleted.workedNotRated).toBe(baseline.workedNotRated + 1);
            expect(afterCompleted.agreedAssignments).toBe(baseline.agreedAssignments);

            // 5. reported -> stays with_worked +1 (no double count), with_rated +0, agreed_assignments +0
            const reportRes = await ctx.shiftsApi.transitShiftAsContractor(
                ctx.contractorToken,
                ctx.contractorShiftId,
                'report'
            );
            expect(reportRes.status).toBe('reported');
            const afterReported = await getWorkedSnapshot(api, storeFilter);
            expect(afterReported.withWorked).toBe(baseline.withWorked + 1);
            expect(afterReported.withRated).toBe(baseline.withRated);
            expect(afterReported.workedNotRated).toBe(baseline.workedNotRated + 1);
            expect(afterReported.agreedAssignments).toBe(baseline.agreedAssignments);

            // 6. agreed (without star rating) -> with_worked +1, with_rated +1, worked_not_rated +0, agreed_assignments +1
            const plannedNewTime = formatPlannedDurationHms(ctx.schedule);
            const agreedShift = await ctx.shiftsApi.confirmShiftAsHr(ctx.contractorShiftId, 'agreed', plannedNewTime);
            expect(agreedShift.status).toBe('agreed');
            expect(agreedShift.control_rating ?? null).toBeNull();
            const afterAgreed = await getWorkedSnapshot(api, storeFilter);
            expect(afterAgreed.withWorked).toBe(baseline.withWorked + 1);
            expect(afterAgreed.withRated).toBe(baseline.withRated + 1);
            expect(afterAgreed.workedNotRated).toBe(baseline.workedNotRated);
            expect(afterAgreed.agreedAssignments).toBe(baseline.agreedAssignments + 1);
        });

        test('[DSB-DASH-021] Direct status updates without contractor transition (#23510): assigned -> direct agreed increments both with_worked & with_rated; assigned -> direct completed increments only with_worked', async () => {
            test.setTimeout(90_000);
            const api = createDashboardApi();
            const djangoAdmin = new DjangoAdminApi({ product: 'dsb' });
            const period = getWideDashboardPeriod();

            // Case A: assigned -> direct agreed (Fora Excel / admin flow, zero completed/reported transition)
            const ctxAgreed = await createDsbShiftForRating({
                testId: 'DSB-DASH-021-DIRECT-AGREED',
                targetStage: 'assigned',
                cleanup,
                alwaysCleanup: true,
            });
            const storeFilter = { ...period, client: [ctxAgreed.hrProfile.company.id] };
            const baseA = await getWorkedSnapshot(api, storeFilter);

            await djangoAdmin.updateContractorShiftStatus(ctxAgreed.contractorShiftId, 'agreed');
            const afterDirectAgreed = await getWorkedSnapshot(api, storeFilter);
            expect(afterDirectAgreed.withWorked).toBe(baseA.withWorked + 1);
            expect(afterDirectAgreed.withRated).toBe(baseA.withRated + 1);
            expect(afterDirectAgreed.workedNotRated).toBe(baseA.workedNotRated);
            expect(afterDirectAgreed.agreedAssignments).toBe(baseA.agreedAssignments + 1);

            // Case B: assigned -> direct completed (system/admin without contractor transition)
            const ctxCompleted = await createDsbShiftForRating({
                testId: 'DSB-DASH-021-DIRECT-COMPLETED',
                targetStage: 'assigned',
                cleanup,
                alwaysCleanup: true,
            });
            const baseB = await getWorkedSnapshot(api, storeFilter);

            await djangoAdmin.updateContractorShiftStatus(ctxCompleted.contractorShiftId, 'completed');
            const afterDirectCompleted = await getWorkedSnapshot(api, storeFilter);
            expect(afterDirectCompleted.withWorked).toBe(baseB.withWorked + 1);
            expect(afterDirectCompleted.withRated).toBe(baseB.withRated);
            expect(afterDirectCompleted.workedNotRated).toBe(baseB.workedNotRated + 1);
            expect(afterDirectCompleted.agreedAssignments).toBe(baseB.agreedAssignments);
        });

        test('[DSB-DASH-022] Transition history retention: shifts that reached reported or completed retain with_worked +1 even if status later changes to cancelled', async () => {
            test.setTimeout(90_000);
            const api = createDashboardApi();
            const djangoAdmin = new DjangoAdminApi({ product: 'dsb' });
            const period = getWideDashboardPeriod();

            // Case A: contractor reaches reported, then status moves to cancelled via Django Admin
            const ctxReported = await createDsbShiftForRating({
                testId: 'DSB-DASH-022-REPORTED-CANCELLED',
                targetStage: 'assigned',
                cleanup,
                alwaysCleanup: true,
            });
            const storeFilter = { ...period, client: [ctxReported.hrProfile.company.id] };
            const baseA = await getWorkedSnapshot(api, storeFilter);

            const startA = await ctxReported.shiftsApi.transitShiftAsContractor(
                ctxReported.contractorToken,
                ctxReported.contractorShiftId,
                'start'
            );
            expect(startA.status).toBe('working');
            await holdActiveShift(ctxReported.shiftCfg.workHoldSeconds);
            const stopA = await ctxReported.shiftsApi.transitShiftAsContractor(
                ctxReported.contractorToken,
                ctxReported.contractorShiftId,
                'stop'
            );
            expect(stopA.status).toBe('completed');
            const reportA = await ctxReported.shiftsApi.transitShiftAsContractor(
                ctxReported.contractorToken,
                ctxReported.contractorShiftId,
                'report'
            );
            expect(reportA.status).toBe('reported');

            await djangoAdmin.updateContractorShiftStatus(ctxReported.contractorShiftId, 'cancelled');
            const afterReportedCancelled = await getWorkedSnapshot(api, storeFilter);
            expect(afterReportedCancelled.withWorked).toBe(baseA.withWorked + 1);
            expect(afterReportedCancelled.withRated).toBe(baseA.withRated);
            expect(afterReportedCancelled.workedNotRated).toBe(baseA.workedNotRated + 1);
            expect(afterReportedCancelled.agreedAssignments).toBe(baseA.agreedAssignments);

            // Case B: contractor reaches completed, then status moves to cancelled via Django Admin
            const ctxCompleted = await createDsbShiftForRating({
                testId: 'DSB-DASH-022-COMPLETED-CANCELLED',
                targetStage: 'assigned',
                cleanup,
                alwaysCleanup: true,
            });
            const baseB = await getWorkedSnapshot(api, storeFilter);

            const startB = await ctxCompleted.shiftsApi.transitShiftAsContractor(
                ctxCompleted.contractorToken,
                ctxCompleted.contractorShiftId,
                'start'
            );
            expect(startB.status).toBe('working');
            await holdActiveShift(ctxCompleted.shiftCfg.workHoldSeconds);
            const stopB = await ctxCompleted.shiftsApi.transitShiftAsContractor(
                ctxCompleted.contractorToken,
                ctxCompleted.contractorShiftId,
                'stop'
            );
            expect(stopB.status).toBe('completed');

            await djangoAdmin.updateContractorShiftStatus(ctxCompleted.contractorShiftId, 'cancelled');
            const afterCompletedCancelled = await getWorkedSnapshot(api, storeFilter);
            expect(afterCompletedCancelled.withWorked).toBe(baseB.withWorked + 1);
            expect(afterCompletedCancelled.withRated).toBe(baseB.withRated);
            expect(afterCompletedCancelled.workedNotRated).toBe(baseB.workedNotRated + 1);
            expect(afterCompletedCancelled.agreedAssignments).toBe(baseB.agreedAssignments);
        });

        test('[DSB-DASH-023] Shift-level deduplication (amount: 2): 2 agreed contractors increment with_worked & with_rated by +1 (agreed_assignments +2); mixed agreed + miss_work increments by +1', async () => {
            test.setTimeout(90_000);
            const api = createDashboardApi();
            const djangoAdmin = new DjangoAdminApi({ product: 'dsb' });
            const period = getWideDashboardPeriod();
            const env1 = requireDsbShiftApiEnv(1);
            const env2 = requireDsbShiftApiEnv(2);
            const shiftCfg = getShiftTestConfig();
            const authOverrides: ApiAuthOverrides = {
                hr: { phone: env1.hrPhone, otp: env1.hrOtp },
                agent: { email: env1.agentEmail, password: env1.agentPassword },
            };

            const authApi = new ToworkAuthApi(env1.apiUrl);
            const tenantsApi = new TenantsApi(env1.apiUrl, undefined, authOverrides);
            const ordersApi = new OrdersApi(env1.apiUrl, undefined, authOverrides);
            const shiftsApi = new ShiftsApi(env1.apiUrl, undefined, authOverrides);

            const [c1Auth, c2Auth, hrProfile, c1Crm, c2Crm] = await Promise.all([
                authApi.loginContractorWithOtp(env1.contractorPhone, env1.contractorOtp),
                authApi.loginContractorWithOtp(env2.contractorPhone, env2.contractorOtp),
                ordersApi.getHrProfile(),
                tenantsApi.getContractorByPhoneAsAgent(env1.contractorPhone),
                tenantsApi.getContractorByPhoneAsAgent(env2.contractorPhone),
            ]);

            expect(c1Crm.location?.id).toBe(hrProfile.company.id);
            expect(c2Crm.location?.id).toBe(hrProfile.company.id);

            const [c1StoreCats, c2StoreCats] = await Promise.all([
                tenantsApi.resolveStoreMatchingCategories(c1Crm.categories, hrProfile.company.id),
                tenantsApi.resolveStoreMatchingCategories(c2Crm.categories, hrProfile.company.id),
            ]);
            const c2CatIds = new Set(c2StoreCats.map((c) => c.id));
            const sharedCategory = c1StoreCats.find((c) => c2CatIds.has(c.id));
            expect(sharedCategory, 'DSB_CONTRACTOR_1 and DSB_CONTRACTOR_2 must share a store category').toBeDefined();

            const storeFilter = { ...period, client: [hrProfile.company.id] };

            const createTwoContractorAssignedShift = async (
                testId: string
            ): Promise<{ c1CsId: string; c2CsId: string }> => {
                const { order, shiftId } = await ordersApi.createVacancyAsHr({
                    categoryId: sharedCategory!.id,
                    categoryName: sharedCategory!.name,
                    testId,
                    hourlyRate: sharedCategory!.hourlyRate,
                    amount: 2,
                    omitAddresses: true,
                    timingOverrides: shiftCfg,
                    trackOrder: true,
                });
                cleanup.register(`Cleanup DSB Order (${order.id})`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });

                const visible = await pollUntil(
                    async () => {
                        const [v1, v2] = await Promise.all([
                            shiftsApi.isOrderVisibleInOpenFeed(c1Auth.token, order.id),
                            shiftsApi.isOrderVisibleInOpenFeed(c2Auth.token, order.id),
                        ]);
                        return v1 && v2 ? true : null;
                    },
                    { timeoutMs: 20_000, intervalMs: 1500, description: `Order ${order.id} visible to C1 & C2` }
                );
                expect(visible).toBe(true);

                const [c1CsId, c2CsId] = await Promise.all([
                    shiftsApi.applyToShiftAsContractor(c1Auth.token, shiftId, order.id),
                    shiftsApi.applyToShiftAsContractor(c2Auth.token, shiftId, order.id),
                ]);
                await Promise.all([
                    shiftsApi.resolveSecurityCheckIfNeeded(c1Auth.token, c1CsId),
                    shiftsApi.resolveSecurityCheckIfNeeded(c2Auth.token, c2CsId),
                ]);
                await Promise.all([
                    shiftsApi.assignContractorShiftAsHr(c1Crm.id, c1CsId),
                    shiftsApi.assignContractorShiftAsHr(c2Crm.id, c2CsId),
                ]);
                return { c1CsId, c2CsId };
            };

            // Case A: Both contractors reach agreed on the SAME shift -> funnel +1, agreed_assignments +2
            const baseA = await getWorkedSnapshot(api, storeFilter);
            const shiftA = await createTwoContractorAssignedShift('DSB-DASH-023-BOTH-AGREED');
            await djangoAdmin.updateContractorShiftStatus(shiftA.c1CsId, 'agreed');
            await djangoAdmin.updateContractorShiftStatus(shiftA.c2CsId, 'agreed');

            const afterBothAgreed = await getWorkedSnapshot(api, storeFilter);
            expect(afterBothAgreed.withWorked).toBe(baseA.withWorked + 1);
            expect(afterBothAgreed.withRated).toBe(baseA.withRated + 1);
            expect(afterBothAgreed.workedNotRated).toBe(baseA.workedNotRated);
            expect(afterBothAgreed.agreedAssignments).toBe(baseA.agreedAssignments + 2);

            // Case B: Mixed shift (C1 agreed, C2 miss_work) -> funnel +1, agreed_assignments +1
            const baseB = await getWorkedSnapshot(api, storeFilter);
            const shiftB = await createTwoContractorAssignedShift('DSB-DASH-023-MIXED');
            await djangoAdmin.updateContractorShiftStatus(shiftB.c1CsId, 'agreed');
            await djangoAdmin.updateContractorShiftStatus(shiftB.c2CsId, 'miss_work');

            const afterMixed = await getWorkedSnapshot(api, storeFilter);
            expect(afterMixed.withWorked).toBe(baseB.withWorked + 1);
            expect(afterMixed.withRated).toBe(baseB.withRated + 1);
            expect(afterMixed.workedNotRated).toBe(baseB.workedNotRated);
            expect(afterMixed.agreedAssignments).toBe(baseB.agreedAssignments + 1);
        });

        test('[DSB-DASH-024] Excluded statuses (refused, miss_work, cancelled, withdrawn) never increment with_worked, with_rated, or agreed_assignments', async () => {
            test.setTimeout(90_000);
            const api = createDashboardApi();
            const djangoAdmin = new DjangoAdminApi({ product: 'dsb' });
            const period = getWideDashboardPeriod();

            // 1. refused via API
            const ctxRefused = await createDsbShiftForRating({
                testId: 'DSB-DASH-024-REFUSED',
                targetStage: 'applied',
                cleanup,
                alwaysCleanup: true,
            });
            const storeFilter = { ...period, client: [ctxRefused.hrProfile.company.id] };
            const baseRefused = await getWorkedSnapshot(api, storeFilter);

            const reasonId = await ctxRefused.shiftsApi.getFirstActiveRefuseReasonId();
            await ctxRefused.shiftsApi.refuseContractorShift(
                ctxRefused.contractorId,
                ctxRefused.contractorShiftId,
                reasonId,
                { role: 'agent' }
            );
            const afterRefused = await getWorkedSnapshot(api, storeFilter);
            expect(afterRefused, 'refused must not increment with_worked/with_rated').toEqual(baseRefused);

            // 2. Direct excluded statuses from SSOT catalog (miss_work, cancelled, withdrawn)
            expect(EXCLUDED_DIRECT_STATUS_CASES.length).toBeGreaterThan(0);
            for (const statusCase of EXCLUDED_DIRECT_STATUS_CASES) {
                const ctx = await createDsbShiftForRating({
                    testId: `DSB-DASH-024-${statusCase.status.toUpperCase()}`,
                    targetStage: 'assigned',
                    cleanup,
                    alwaysCleanup: true,
                });
                const base = await getWorkedSnapshot(api, storeFilter);
                await djangoAdmin.updateContractorShiftStatus(ctx.contractorShiftId, statusCase.status);
                const after = await getWorkedSnapshot(api, storeFilter);
                expect(
                    after,
                    `Excluded status "${statusCase.label}" must not increment with_worked/with_rated`
                ).toEqual(base);
            }
        });
    }
);
