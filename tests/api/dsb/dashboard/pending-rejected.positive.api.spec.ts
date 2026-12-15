import { expect, test } from '@playwright/test';
import { requireDsbBillingApiEnv, requireDsbShiftApiEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DashboardApi, getDynamicDashboardPeriod } from '@shared/api/dsb/dashboardApi.js';
import type { DashboardPendingRejectedBy } from '@shared/api/dsb/schemas/dashboard.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { FORBIDDEN_REJECTED_BY_KEYS } from '@shared/helpers/dashboardPendingCases.js';
import { createDsbShiftForRating } from '@shared/helpers/dsbShiftRatingFlow.js';

function createDashboardApi(): DashboardApi {
    const env = requireDsbBillingApiEnv();
    return new DashboardApi({
        baseUrl: env.apiUrl,
        adminEmail: env.adminEmail,
        adminPassword: env.adminPassword,
    });
}

function getWideDashboardPeriod(): { date_from: string; date_to: string } {
    const now = new Date();
    const from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const to = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const fmt = (d: Date): string => d.toISOString().slice(0, 10);
    return { date_from: fmt(from), date_to: fmt(to) };
}

function assertNoPiiLeakInRejectedBy(rejectedBy: DashboardPendingRejectedBy | null): void {
    if (!rejectedBy) return;
    for (const forbiddenKey of FORBIDDEN_REJECTED_BY_KEYS) {
        expect(
            Object.prototype.hasOwnProperty.call(rejectedBy, forbiddenKey),
            `rejected_by must NOT expose forbidden key "${forbiddenKey}"`
        ).toBe(false);
    }
    const keys = Object.keys(rejectedBy).sort();
    const expectedKeys = Object.prototype.hasOwnProperty.call(rejectedBy, 'reason')
        ? ['full_name', 'position', 'reason', 'rejected_at']
        : ['full_name', 'position', 'rejected_at'];
    expect(keys).toEqual(expectedKeys);
}

test.describe(
    'DSB Dashboard Pending & Refused API (Positive Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23591',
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
        test('[DSB-DASH-012] POST & GET /v1/tenants/dashboard/pending/ match schema, support pagination & client filter, allow both Admin and Agent, and never leak PII in rejected_by', async () => {
            const billingEnv = requireDsbBillingApiEnv();
            const shiftEnv = requireDsbShiftApiEnv();
            const api = createDashboardApi();
            const authApi = new ToworkAuthApi(billingEnv.apiUrl);
            const period = getDynamicDashboardPeriod(365);

            const agentAuth = await authApi.loginWithEmail(shiftEnv.agentEmail, shiftEnv.agentPassword);

            const [adminPost, adminGet, agentPost, paginated] = await Promise.all([
                api.getPending({ ...period, limit: 50, offset: 0 }),
                api.getPendingViaGet({ ...period, limit: 50, offset: 0 }),
                api.getPending({ ...period, limit: 50, offset: 0 }, agentAuth.token),
                api.getPending({ ...period, limit: 1, offset: 0 }),
            ]);

            expect(adminPost.count).toBe(adminGet.count);
            expect(adminPost.results).toHaveLength(adminGet.results.length);
            expect(agentPost.count).toBeGreaterThanOrEqual(0);
            expect(paginated.results.length).toBeLessThanOrEqual(1);

            for (const row of [...adminPost.results, ...agentPost.results]) {
                assertNoPiiLeakInRejectedBy(row.rejected_by);
            }

            // Unknown client UUID returns 200 with empty results (no 500)
            const unknownClientRes = await api.getPending({
                ...period,
                client: ['00000000-0000-4000-8000-000000000001'],
            });
            expect(unknownClientRes.count).toBe(0);
            expect(unknownClientRes.results).toEqual([]);
        });
    }
);

test.describe(
    'DSB Dashboard Pending & Refused API (Positive Lifecycle) — https://redmine.eco-n-tech.co.uk/issues/23591',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@mutating', // creates & refuses real DSB shifts on dev (cleaned up in afterEach)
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

        test('[DSB-DASH-013] Applied shift appears with rejected_by: null; after HR refuse it stays in /pending/ with position="HR", decrements pending_summary.count, and retains funnel apply_not_confirmed', async () => {
            const api = createDashboardApi();
            const period = getWideDashboardPeriod();

            const ctx = await createDsbShiftForRating({
                testId: 'DSB-DASH-013',
                targetStage: 'applied',
                cleanup,
                alwaysCleanup: true,
            });
            const storeFilter = { ...period, client: [ctx.hrProfile.company.id] };

            // 1. Applied state: in /pending/ with rejected_by === null, increments pending_summary.count
            const [pendingApplied, overviewApplied] = await Promise.all([
                api.getPending({ ...storeFilter, limit: 100, offset: 0 }),
                api.getOverview(storeFilter),
            ]);
            const appliedRow = pendingApplied.results.find((r) => r.contractor_shift_id === ctx.contractorShiftId);
            expect(appliedRow, 'Newly applied shift must appear in /v1/tenants/dashboard/pending/').toBeDefined();
            expect(appliedRow!.rejected_by).toBeNull();
            expect(appliedRow!.contractor_id).toBe(ctx.contractorId);
            expect(appliedRow!.client?.id).toBe(ctx.hrProfile.company.id);
            expect(appliedRow!.waiting_days).toBeGreaterThanOrEqual(0);
            expect(overviewApplied.pending_summary?.count ?? 0).toBeGreaterThanOrEqual(1);
            expect(overviewApplied.funnel.leaks?.apply_not_confirmed ?? 0).toBeGreaterThanOrEqual(1);

            // 2. Refuse as HR (store primary contact)
            const reasonId = await ctx.shiftsApi.getFirstActiveRefuseReasonId();
            const beforeRefuseMs = Date.now() - 60_000;
            await ctx.shiftsApi.refuseContractorShift(ctx.contractorId, ctx.contractorShiftId, reasonId, {
                role: 'hr',
            });

            // 3. Refused state: STILL in /pending/ with rejected_by.position === 'HR', pending_summary.count drops
            const [pendingRefused, overviewRefused] = await Promise.all([
                api.getPending({ ...storeFilter, limit: 100, offset: 0 }),
                api.getOverview(storeFilter),
            ]);
            const refusedRow = pendingRefused.results.find((r) => r.contractor_shift_id === ctx.contractorShiftId);
            expect(refusedRow, 'Refused shift must remain in /v1/tenants/dashboard/pending/').toBeDefined();
            expect(refusedRow!.rejected_by).not.toBeNull();
            expect(refusedRow!.rejected_by!.position).toBe('HR');
            expect(refusedRow!.rejected_by!.full_name.trim().length).toBeGreaterThan(0);
            expect(Date.parse(refusedRow!.rejected_by!.rejected_at)).toBeGreaterThanOrEqual(beforeRefuseMs);
            expect(refusedRow!.waiting_days).toBeGreaterThanOrEqual(0);
            assertNoPiiLeakInRejectedBy(refusedRow!.rejected_by);

            // pending_summary.count counts ONLY applied (not refused)
            expect(overviewRefused.pending_summary?.count).toBe((overviewApplied.pending_summary?.count ?? 1) - 1);
            // Funnel leak apply_not_confirmed still counts unconfirmed shift (refused without another confirmed apply)
            expect(overviewRefused.funnel.leaks?.apply_not_confirmed ?? 0).toBeGreaterThanOrEqual(1);
        });

        test('[DSB-DASH-014] Refuse by Agent maps to position="агент", refuse by Tenant Admin maps to position="адміністратор", and assigned shift is excluded from /pending/', async () => {
            const billingEnv = requireDsbBillingApiEnv();
            const api = createDashboardApi();
            const authApi = new ToworkAuthApi(billingEnv.apiUrl);
            const period = getWideDashboardPeriod();

            // Case A: Refuse by Agent -> position "агент"
            const ctxAgent = await createDsbShiftForRating({
                testId: 'DSB-DASH-014-AGENT',
                targetStage: 'applied',
                cleanup,
                alwaysCleanup: true,
            });
            const reasonId = await ctxAgent.shiftsApi.getFirstActiveRefuseReasonId();
            await ctxAgent.shiftsApi.refuseContractorShift(
                ctxAgent.contractorId,
                ctxAgent.contractorShiftId,
                reasonId,
                {
                    role: 'agent',
                }
            );
            const storeFilter = { ...period, client: [ctxAgent.hrProfile.company.id] };
            const afterAgentRefuse = await api.getPending({ ...storeFilter, limit: 100, offset: 0 });
            const agentRow = afterAgentRefuse.results.find((r) => r.contractor_shift_id === ctxAgent.contractorShiftId);
            expect(agentRow, 'Agent-refused shift must appear in /pending/').toBeDefined();
            expect(agentRow!.rejected_by?.position).toBe('агент');
            assertNoPiiLeakInRejectedBy(agentRow!.rejected_by);

            // Case B: Refuse by Tenant Admin -> position "адміністратор"
            const adminAuth = await authApi.loginWithEmail(billingEnv.adminEmail, billingEnv.adminPassword);
            const ctxAdmin = await createDsbShiftForRating({
                testId: 'DSB-DASH-014-ADMIN',
                targetStage: 'applied',
                cleanup,
                alwaysCleanup: true,
            });
            await ctxAdmin.shiftsApi.refuseContractorShift(
                ctxAdmin.contractorId,
                ctxAdmin.contractorShiftId,
                reasonId,
                {
                    token: adminAuth.token,
                }
            );
            const afterAdminRefuse = await api.getPending({ ...storeFilter, limit: 100, offset: 0 });
            const adminRow = afterAdminRefuse.results.find((r) => r.contractor_shift_id === ctxAdmin.contractorShiftId);
            expect(adminRow, 'Admin-refused shift must appear in /pending/').toBeDefined();
            expect(adminRow!.rejected_by?.position).toBe('адміністратор');
            assertNoPiiLeakInRejectedBy(adminRow!.rejected_by);

            // Case C: Assigned shift must NOT appear in /pending/ and counts in funnel.with_confirmed
            const ctxAssigned = await createDsbShiftForRating({
                testId: 'DSB-DASH-014-ASSIGNED',
                targetStage: 'assigned',
                cleanup,
                alwaysCleanup: true,
            });
            const [afterAssign, overviewAfterAssign] = await Promise.all([
                api.getPending({ ...storeFilter, limit: 100, offset: 0 }),
                api.getOverview(storeFilter),
            ]);
            const assignedRow = afterAssign.results.find(
                (r) => r.contractor_shift_id === ctxAssigned.contractorShiftId
            );
            expect(assignedRow, 'Assigned shift must NOT appear in /v1/tenants/dashboard/pending/').toBeUndefined();
            expect(overviewAfterAssign.funnel.with_confirmed).toBeGreaterThanOrEqual(1);
        });

        test('[DSB-DASH-015] /pending/ filters rows by shift start date period and by client[] store UUID', async () => {
            const api = createDashboardApi();
            const period = getWideDashboardPeriod();

            const ctx = await createDsbShiftForRating({
                testId: 'DSB-DASH-015',
                targetStage: 'applied',
                cleanup,
                alwaysCleanup: true,
            });
            const reasonId = await ctx.shiftsApi.getFirstActiveRefuseReasonId();
            await ctx.shiftsApi.refuseContractorShift(ctx.contractorId, ctx.contractorShiftId, reasonId, {
                role: 'agent',
            });

            // 1. Matching client[] includes the row
            const byClient = await api.getPending({
                ...period,
                client: [ctx.hrProfile.company.id],
                limit: 100,
                offset: 0,
            });
            expect(byClient.results.some((r) => r.contractor_shift_id === ctx.contractorShiftId)).toBe(true);
            for (const row of byClient.results) {
                expect(row.client?.id).toBe(ctx.hrProfile.company.id);
            }

            // 2. Historical period that excludes the shift start date must NOT include the row
            const pastFrom = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
            const pastTo = new Date(Date.now() - 370 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
            const byPastPeriod = await api.getPending({ date_from: pastFrom, date_to: pastTo, limit: 100, offset: 0 });
            expect(byPastPeriod.results.some((r) => r.contractor_shift_id === ctx.contractorShiftId)).toBe(false);
        });

        test('[DSB-DASH-028] Refused shift exposes rejected_by.reason matching the selected refuse reason text', async () => {
            test.fixme(
                true,
                'BE feature/23591-rejected-by-reason (2b1f8da) is not yet merged/deployed to dev — https://redmine.eco-n-tech.co.uk/issues/23591'
            );
            const api = createDashboardApi();
            const period = getWideDashboardPeriod();

            const ctx = await createDsbShiftForRating({
                testId: 'DSB-DASH-028',
                targetStage: 'applied',
                cleanup,
                alwaysCleanup: true,
            });
            const reasons = await ctx.shiftsApi.listShiftRefuseReasons();
            const selectedReason = reasons.find((r) => r.is_active && !r.is_system) ?? reasons[0];
            expect(selectedReason, 'At least one active refuse reason must exist').toBeDefined();
            await ctx.shiftsApi.refuseContractorShift(ctx.contractorId, ctx.contractorShiftId, selectedReason!.id, {
                role: 'agent',
            });

            const afterRefuse = await api.getPending({
                ...period,
                client: [ctx.hrProfile.company.id],
                limit: 100,
                offset: 0,
            });
            const row = afterRefuse.results.find((r) => r.contractor_shift_id === ctx.contractorShiftId);
            expect(row?.rejected_by).toBeDefined();
            expect(Object.prototype.hasOwnProperty.call(row!.rejected_by, 'reason')).toBe(true);
            expect(row!.rejected_by!.reason).toBe(selectedReason!.name);
        });
    }
);
