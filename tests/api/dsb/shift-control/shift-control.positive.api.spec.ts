import { expect, test } from '@shared/fixtures/apiTest.js';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { assertOrdersScopedToTenant, ShiftControlApi } from '@shared/api/dsb/shiftControlApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { seedShiftControlOrder } from '@shared/helpers/shiftControlSetup.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

test.describe(
    'DSB Tenant Admin Shift Control API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23614',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@prod_safe', // env safety (read-only)
            '@smoke', // suite level
            '@regression', // suite level
            '@positive', // test type
            '@orders', // feature
        ],
    },
    () => {
        test('[DSB-SHIFTCTRL-001] Tenant Admin lists orders and cities with strict Zod v4 schema and active-tenant scoping', async () => {
            const api = new ShiftControlApi();
            const ordersApi = new OrdersApi(getEnv().DSB_ADMIN_API_URL, undefined, {
                agent: {
                    email: getEnv().DSB_FORA_AGENT_EMAIL ?? '',
                    password: getEnv().DSB_FORA_AGENT_PASSWORD ?? '',
                },
                hr: {
                    phone: getEnv().DSB_FORA_HR_PHONE ?? '',
                    otp: getEnv().DSB_FORA_HR_OTP ?? '',
                },
            });
            const [hrProfile, page, cities] = await Promise.all([
                ordersApi.getHrProfile(),
                api.listOrders({ limit: 20, offset: 0 }, 'tenantAdmin'),
                api.listCities('tenantAdmin'),
            ]);

            assertNoServerInfoLeak(page);
            assertNoServerInfoLeak(cities);
            expect(Array.isArray(cities)).toBe(true);
            assertOrdersScopedToTenant(page.results, new Set([hrProfile.company.id]), 'DSB-SHIFTCTRL-001');
        });
    }
);

test.describe(
    'DSB Tenant Admin Shift Control API (Positive Mutating) — https://redmine.eco-n-tech.co.uk/issues/23614',
    {
        tag: [
            '@dsb_crm_api', // product / layer
            '@mutating', // env safety
            '@smoke', // suite level
            '@regression', // suite level
            '@positive', // test type
            '@orders', // feature
        ],
    },
    () => {
        test('[DSB-SHIFTCTRL-002] tab=all_active vs tab=archive isolates active and archived orders with accurate limit=1 count and pagination', async ({
            cleanup,
        }) => {
            const api = new ShiftControlApi();
            const [activeSeed, archiveSeed] = await Promise.all([
                seedShiftControlOrder({
                    testId: '23614-002-ACT',
                    targetStatus: 'miss_work',
                    cleanup,
                }),
                seedShiftControlOrder({
                    testId: '23614-002-ARC',
                    targetStatus: 'miss_work',
                    archiveOrder: true,
                    useSecondContractor: true,
                    cleanup,
                }),
            ]);

            const [activeBadge, archiveBadge, activeList, archiveList] = await Promise.all([
                api.listOrders({ limit: 1, offset: 0, tab: 'all_active' }),
                api.listOrders({ limit: 1, offset: 0, tab: 'archive' }),
                api.listOrders({ limit: 100, offset: 0, tab: 'all_active' }),
                api.listOrders({ limit: 100, offset: 0, tab: 'archive' }),
            ]);

            expect(activeBadge.count).toBeGreaterThanOrEqual(1);
            expect(archiveBadge.count).toBeGreaterThanOrEqual(1);
            expect(activeList.results.some((o) => o.id === activeSeed.orderId)).toBe(true);
            expect(activeList.results.some((o) => o.id === archiveSeed.orderId)).toBe(false);
            expect(archiveList.results.some((o) => o.id === archiveSeed.orderId)).toBe(true);
            expect(archiveList.results.some((o) => o.id === activeSeed.orderId)).toBe(false);
            for (const o of archiveList.results) {
                expect(['archived', 'deactivated', 'declined']).toContain(o.status);
            }
        });

        test('[DSB-SHIFTCTRL-003] not_worked=true returns miss_work, rejected, and past-ended working/paused shifts and excludes reported/assigned decoys', async ({
            cleanup,
        }) => {
            test.fail(
                true,
                'Known dev bug (Redmine #23614): past-ended working (Start / no end) shift is omitted by not_worked=true'
            );
            const api = new ShiftControlApi();
            const [missSeed, rejectedSeed, workingSeed, assignedDecoy] = await Promise.all([
                seedShiftControlOrder({ testId: '23614-003-MISS', targetStatus: 'miss_work', cleanup }),
                seedShiftControlOrder({
                    testId: '23614-003-REJ',
                    targetStatus: 'rejected',
                    useSecondContractor: true,
                    cleanup,
                }),
                seedShiftControlOrder({ testId: '23614-003-WORK', targetStatus: 'working', cleanup }),
                seedShiftControlOrder({
                    testId: '23614-003-ASG',
                    targetStatus: 'assigned',
                    backdateWindow: 'future',
                    useSecondContractor: true,
                    cleanup,
                }),
            ]);
            const pausedSeed = await seedShiftControlOrder({
                testId: '23614-003-PAUSE',
                targetStatus: 'paused',
                cleanup,
            });
            const reportedDecoy = await seedShiftControlOrder({
                testId: '23614-003-REP',
                targetStatus: 'reported',
                useSecondContractor: true,
                cleanup,
            });

            const res = await api.listOrders({ limit: 100, tab: 'all_active', not_worked: true });
            const ids = new Set(res.results.map((o) => o.id));

            expect(ids.has(missSeed.orderId)).toBe(true);
            expect(ids.has(rejectedSeed.orderId)).toBe(true);
            expect(ids.has(workingSeed.orderId)).toBe(true);
            expect(ids.has(pausedSeed.orderId)).toBe(true);
            expect(ids.has(assignedDecoy.orderId)).toBe(false);
            expect(ids.has(reportedDecoy.orderId)).toBe(false);

            for (const order of res.results) {
                expect(order.contractor_shifts.some((s) => s.is_not_worked === true)).toBe(true);
            }
        });

        test('[DSB-SHIFTCTRL-004] confirmation=pending and confirmation=overdue filter reported shifts and combine with not_worked=true via AND semantics', async ({
            cleanup,
        }) => {
            const api = new ShiftControlApi();
            const [reportedSeed, missSeed] = await Promise.all([
                seedShiftControlOrder({ testId: '23614-004-REP', targetStatus: 'reported', cleanup }),
                seedShiftControlOrder({
                    testId: '23614-004-MISS',
                    targetStatus: 'miss_work',
                    useSecondContractor: true,
                    cleanup,
                }),
            ]);
            const assignedDecoy = await seedShiftControlOrder({
                testId: '23614-004-ASG',
                targetStatus: 'assigned',
                backdateWindow: 'future',
                cleanup,
            });

            const [pendingRes, overdueRes, andComboRes] = await Promise.all([
                api.listOrders({ limit: 100, confirmation: 'pending' }),
                api.listOrders({ limit: 100, confirmation: 'overdue' }),
                api.listOrders({ limit: 100, not_worked: true, confirmation: 'pending' }),
            ]);

            const pendingIds = new Set(pendingRes.results.map((o) => o.id));
            expect(pendingIds.has(reportedSeed.orderId)).toBe(true);
            expect(pendingIds.has(missSeed.orderId)).toBe(false);
            expect(pendingIds.has(assignedDecoy.orderId)).toBe(false);

            for (const order of pendingRes.results) {
                expect(order.contractor_shifts.some((s) => s.status === 'reported')).toBe(true);
            }
            for (const order of overdueRes.results) {
                expect(order.contractor_shifts.some((s) => s.status === 'reported')).toBe(true);
            }
            for (const order of andComboRes.results) {
                expect(order.contractor_shifts.some((s) => s.is_not_worked)).toBe(true);
                expect(order.contractor_shifts.some((s) => s.status === 'reported')).toBe(true);
            }
        });

        test('[DSB-SHIFTCTRL-005] List and Detail endpoints expose confirmation_deadline/reported_at and is_not_worked consistently', async ({
            cleanup,
        }) => {
            test.fail(
                true,
                'Known dev bug (Redmine #23614): GET /v1/users/agent/orders/contractor-shift/{id}/ omits reported_at, confirmation_deadline, and is_not_worked'
            );
            const api = new ShiftControlApi();
            const [missSeed, reportedSeed] = await Promise.all([
                seedShiftControlOrder({ testId: '23614-005-MISS', targetStatus: 'miss_work', cleanup }),
                seedShiftControlOrder({
                    testId: '23614-005-REP',
                    targetStatus: 'reported',
                    useSecondContractor: true,
                    cleanup,
                }),
            ]);

            const [missOrder, reportedOrder, missDetail, reportedDetail] = await Promise.all([
                api.findOrderInList(missSeed.orderId, { not_worked: true }),
                api.findOrderInList(reportedSeed.orderId, { confirmation: 'pending' }),
                api.getShiftDetail(missSeed.contractorShiftId),
                api.getShiftDetail(reportedSeed.contractorShiftId),
            ]);

            const missListShift = missOrder?.contractor_shifts.find((s) => s.id === missSeed.contractorShiftId);
            const repListShift = reportedOrder?.contractor_shifts.find((s) => s.id === reportedSeed.contractorShiftId);

            expect(missListShift?.is_not_worked).toBe(true);
            expect(missListShift?.confirmation_deadline).toBeNull();
            expect(repListShift?.is_not_worked).toBe(false);
            expect(repListShift?.confirmation_deadline ?? repListShift?.reported_at).toBeTruthy();

            expect(missDetail.is_not_worked).toBe(true);
            expect(reportedDetail.is_not_worked).toBe(false);
            expect(reportedDetail.confirmation_deadline ?? reportedDetail.reported_at).toBeTruthy();
        });

        test('[DSB-SHIFTCTRL-006] Tenant Admin approves miss_work and rejected shifts with actual time and break_time, marking is_started=true, is_ended=true', async ({
            cleanup,
        }) => {
            const api = new ShiftControlApi();
            const [missSeed, rejectedSeed] = await Promise.all([
                seedShiftControlOrder({ testId: '23614-006-MISS', targetStatus: 'miss_work', cleanup }),
                seedShiftControlOrder({
                    testId: '23614-006-REJ',
                    targetStatus: 'rejected',
                    useSecondContractor: true,
                    cleanup,
                }),
            ]);

            const missConfirmed = await api.confirmShift(missSeed.contractorShiftId, {
                status: 'agreed',
                date_start: missSeed.plannedStartIso,
                date_end: missSeed.plannedEndIso,
                break_time: '00:15:00',
            });
            expect(missConfirmed.status).toBe('agreed');
            expect(missConfirmed.is_started).toBe(true);
            expect(missConfirmed.is_ended).toBe(true);

            const rejConfirmed = await api.confirmShift(rejectedSeed.contractorShiftId, {
                status: 'agreed',
                date_start: rejectedSeed.plannedStartIso,
                date_end: rejectedSeed.plannedEndIso,
            });
            expect(rejConfirmed.status).toBe('agreed');
            expect(rejConfirmed.is_started).toBe(true);
            expect(rejConfirmed.is_ended).toBe(true);

            const [missFetched, rejFetched] = await Promise.all([
                api.getShiftDetail(missSeed.contractorShiftId),
                api.getShiftDetail(rejectedSeed.contractorShiftId),
            ]);
            expect(missFetched.status).toBe('agreed');
            expect(missFetched.is_started).toBe(true);
            expect(missFetched.is_ended).toBe(true);
            expect(rejFetched.status).toBe('agreed');
            expect(rejFetched.is_started).toBe(true);
            expect(rejFetched.is_ended).toBe(true);
        });

        test('[DSB-SHIFTCTRL-007] Tenant Admin approves past-ended working (Start / no end) and paused shifts with actual time', async ({
            cleanup,
        }) => {
            test.fail(
                true,
                'Known dev bug (Redmine #23614): past-ended working (Start / no end) shift returns 400 "Shift must be in reported status to change status."'
            );
            const api = new ShiftControlApi();
            const [workingSeed, pausedSeed] = await Promise.all([
                seedShiftControlOrder({ testId: '23614-007-WORK', targetStatus: 'working', cleanup }),
                seedShiftControlOrder({
                    testId: '23614-007-PAUSE',
                    targetStatus: 'paused',
                    useSecondContractor: true,
                    cleanup,
                }),
            ]);

            for (const seed of [workingSeed, pausedSeed]) {
                const res = await api.confirmShift(seed.contractorShiftId, {
                    status: 'agreed',
                    date_start: seed.plannedStartIso,
                    date_end: seed.plannedEndIso,
                    break_time: '00:05:00',
                });
                expect(res.status).toBe('agreed');
                expect(res.is_started).toBe(true);
                expect(res.is_ended).toBe(true);
            }
        });

        test('[DSB-SHIFTCTRL-008] Tenant Admin rejects not-worked shift with status=compliance and change persists', async ({
            cleanup,
        }) => {
            const api = new ShiftControlApi();
            const seed = await seedShiftControlOrder({
                testId: '23614-008-COMP',
                targetStatus: 'miss_work',
                cleanup,
            });

            const res = await api.confirmShift(seed.contractorShiftId, { status: 'compliance' });
            expect(res.status).toBe('compliance');

            const fetched = await api.getShiftDetail(seed.contractorShiftId);
            expect(fetched.status).toBe('compliance');
        });

        test('[DSB-SHIFTCTRL-009] Regression: Tenant Admin confirms standard reported shift with optional new_time adjustment', async ({
            cleanup,
        }) => {
            const api = new ShiftControlApi();
            const seed = await seedShiftControlOrder({
                testId: '23614-009-REP',
                targetStatus: 'reported',
                cleanup,
            });

            const res = await api.confirmShift(seed.contractorShiftId, {
                status: 'agreed',
                new_time: '01:50:00',
            });
            expect(res.status).toBe('agreed');
            const fetched = await api.getShiftDetail(seed.contractorShiftId);
            expect(fetched.status).toBe('agreed');
            void TenantsApi;
        });
    }
);
