import { expect, test } from '@shared/fixtures/apiTest.js';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { assertOrdersScopedToTenant, ShiftControlApi } from '@shared/api/dsb/shiftControlApi.js';
import { ORDER_SHIFT_AUTHORIZED_ACTORS } from '@shared/helpers/shiftControlCases.js';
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

            const todayIso = new Date().toISOString().slice(0, 10);
            const [
                activeBadge,
                archiveBadge,
                activeList,
                archiveList,
                archiveNotWorkedList,
                archiveDateFiltered,
                archivePage0,
                archivePage1,
            ] = await Promise.all([
                api.listOrders({ limit: 1, offset: 0, tab: 'all_active' }),
                api.listOrders({ limit: 1, offset: 0, tab: 'archive' }),
                api.listOrders({ limit: 100, offset: 0, tab: 'all_active' }),
                api.listOrders({ limit: 100, offset: 0, tab: 'archive' }),
                api.listOrders({ limit: 100, offset: 0, tab: 'archive', not_worked: true }),
                api.listOrders({
                    limit: 100,
                    offset: 0,
                    tab: 'archive',
                    created_at_from: todayIso,
                    created_at_to: todayIso,
                }),
                api.listOrders({ limit: 1, offset: 0, tab: 'archive' }),
                api.listOrders({ limit: 1, offset: 1, tab: 'archive' }),
            ]);

            expect(activeBadge.count).toBeGreaterThanOrEqual(1);
            expect(archiveBadge.count).toBeGreaterThanOrEqual(1);
            expect(activeList.results.some((o) => o.id === activeSeed.orderId)).toBe(true);
            expect(activeList.results.some((o) => o.id === archiveSeed.orderId)).toBe(false);
            expect(archiveList.results.some((o) => o.id === archiveSeed.orderId)).toBe(true);
            expect(archiveList.results.some((o) => o.id === activeSeed.orderId)).toBe(false);
            expect(archiveNotWorkedList.results.some((o) => o.id === archiveSeed.orderId)).toBe(true);
            expect(archiveNotWorkedList.results.some((o) => o.id === activeSeed.orderId)).toBe(false);
            expect(archiveDateFiltered.results.some((o) => o.id === archiveSeed.orderId)).toBe(true);
            const archivePageIds = new Set([...archivePage0.results, ...archivePage1.results].map((o) => o.id));
            expect(archivePageIds.size).toBe(archivePage0.results.length + archivePage1.results.length);
            for (const o of archiveList.results) {
                expect(['archived', 'deactivated', 'declined']).toContain(o.status);
            }
        });

        test('[DSB-SHIFTCTRL-003] not_worked=true returns miss_work, rejected, and past-ended working/paused shifts with unclosed metrics and excludes reported/assigned decoys', async ({
            cleanup,
        }) => {
            const api = new ShiftControlApi();
            const [missSeed, rejectedSeed] = await Promise.all([
                seedShiftControlOrder({ testId: '23614-003-MISS', targetStatus: 'miss_work', cleanup }),
                seedShiftControlOrder({
                    testId: '23614-003-REJ',
                    targetStatus: 'rejected',
                    useSecondContractor: true,
                    cleanup,
                }),
            ]);
            const [workingSeed, assignedDecoy] = await Promise.all([
                seedShiftControlOrder({ testId: '23614-003-WORK', targetStatus: 'working', cleanup }),
                seedShiftControlOrder({
                    testId: '23614-003-ASG',
                    targetStatus: 'assigned',
                    backdateWindow: 'future',
                    useSecondContractor: true,
                    cleanup,
                }),
            ]);
            const [pausedSeed, reportedDecoy] = await Promise.all([
                seedShiftControlOrder({ testId: '23614-003-PAUSE', targetStatus: 'paused', cleanup }),
                seedShiftControlOrder({
                    testId: '23614-003-REP',
                    targetStatus: 'reported',
                    useSecondContractor: true,
                    cleanup,
                }),
            ]);

            const res = await api.listOrders({ limit: 100, tab: 'all_active', not_worked: true });
            const byId = new Map(res.results.map((o) => [o.id, o]));

            for (const included of [missSeed, rejectedSeed, workingSeed, pausedSeed]) {
                const order = byId.get(included.orderId);
                expect(
                    order,
                    `Expected ${included.targetStatus} order ${included.orderId} in not_worked=true`
                ).toBeDefined();
                expect(order?.shift_control_metrics.unclosed).toBeGreaterThanOrEqual(1);
            }
            expect(byId.has(assignedDecoy.orderId)).toBe(false);
            expect(byId.has(reportedDecoy.orderId)).toBe(false);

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
            expect(missConfirmed.is_not_worked).toBe(false);
            expect(missConfirmed.confirmation_deadline).toBeNull();

            const rejConfirmed = await api.confirmShift(rejectedSeed.contractorShiftId, {
                status: 'agreed',
                date_start: rejectedSeed.plannedStartIso,
                date_end: rejectedSeed.plannedEndIso,
            });
            expect(rejConfirmed.status).toBe('agreed');
            expect(rejConfirmed.is_started).toBe(true);
            expect(rejConfirmed.is_ended).toBe(true);
            expect(rejConfirmed.is_not_worked).toBe(false);

            const [missFetched, rejFetched, missAfterList, rejAfterList, nwAfter] = await Promise.all([
                api.getShiftDetail(missSeed.contractorShiftId),
                api.getShiftDetail(rejectedSeed.contractorShiftId),
                api.findOrderInList(missSeed.orderId, { tab: 'all_active' }),
                api.findOrderInList(rejectedSeed.orderId, { tab: 'all_active' }),
                api.listOrders({ limit: 100, tab: 'all_active', not_worked: true }),
            ]);
            expect(missFetched.status).toBe('agreed');
            expect(missFetched.is_started).toBe(true);
            expect(missFetched.is_ended).toBe(true);
            expect(missFetched.is_not_worked).toBe(false);
            expect(rejFetched.status).toBe('agreed');
            expect(rejFetched.is_started).toBe(true);
            expect(rejFetched.is_ended).toBe(true);
            expect(rejFetched.is_not_worked).toBe(false);

            expect(missAfterList?.shift_control_metrics).toMatchObject({ worked: 1, unclosed: 0 });
            expect(rejAfterList?.shift_control_metrics).toMatchObject({ worked: 1, unclosed: 0 });
            expect(nwAfter.results.some((o) => o.id === missSeed.orderId || o.id === rejectedSeed.orderId)).toBe(false);
        });

        test('[DSB-SHIFTCTRL-007] Tenant Admin approves past-ended working (Start / no end) and paused shifts with actual time', async ({
            cleanup,
        }) => {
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
                const beforeOrder = await api.findOrderInList(seed.orderId, { tab: 'all_active', not_worked: true });
                expect(beforeOrder?.shift_control_metrics.unclosed).toBe(1);

                const res = await api.confirmShift(seed.contractorShiftId, {
                    status: 'agreed',
                    date_start: seed.plannedStartIso,
                    date_end: seed.plannedEndIso,
                    break_time: '00:05:00',
                });
                expect(res.status).toBe('agreed');
                expect(res.is_started).toBe(true);
                expect(res.is_ended).toBe(true);
                expect(res.is_not_worked).toBe(false);

                const [detail, afterOrder] = await Promise.all([
                    api.getShiftDetail(seed.contractorShiftId),
                    api.findOrderInList(seed.orderId, { tab: 'all_active' }),
                ]);
                expect(detail.status).toBe('agreed');
                expect(detail.is_not_worked).toBe(false);
                expect(afterOrder?.shift_control_metrics).toMatchObject({ worked: 1, unclosed: 0 });
            }
        });

        test('[DSB-SHIFTCTRL-008] Tenant Admin rejects miss_work and past-ended working shifts with status=compliance and updates unclosed metrics', async ({
            cleanup,
        }) => {
            const api = new ShiftControlApi();
            const [missSeed, workingSeed] = await Promise.all([
                seedShiftControlOrder({ testId: '23614-008-MISS', targetStatus: 'miss_work', cleanup }),
                seedShiftControlOrder({
                    testId: '23614-008-WORK',
                    targetStatus: 'working',
                    useSecondContractor: true,
                    cleanup,
                }),
            ]);

            for (const seed of [missSeed, workingSeed]) {
                const res = await api.confirmShift(seed.contractorShiftId, { status: 'compliance' });
                expect(res.status).toBe('compliance');
                expect(res.is_not_worked).toBe(false);

                const [fetched, afterOrder] = await Promise.all([
                    api.getShiftDetail(seed.contractorShiftId),
                    api.findOrderInList(seed.orderId, { tab: 'all_active' }),
                ]);
                expect(fetched.status).toBe('compliance');
                expect(fetched.is_not_worked).toBe(false);
                expect(afterOrder?.shift_control_metrics.unclosed).toBe(0);
            }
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
            expect(res.is_not_worked).toBe(false);
            const fetched = await api.getShiftDetail(seed.contractorShiftId);
            expect(fetched.status).toBe('agreed');
        });

        test('[DSB-SHIFTCTRL-018] RBAC Regression (MR #190): HR and Agent retain POST/PUT/DELETE permissions on /v1/orders/external/{id}/shifts/', async ({
            cleanup,
        }) => {
            const api = new ShiftControlApi();
            const seed = await seedShiftControlOrder({
                testId: '23614-018-RBAC',
                targetStatus: 'assigned',
                backdateWindow: 'future',
                cleanup,
            });

            const baseStartMs = Date.now() + 26 * 60 * 60 * 1000;
            for (const [idx, actor] of ORDER_SHIFT_AUTHORIZED_ACTORS.entries()) {
                const shiftStart = new Date(baseStartMs + idx * 4 * 60 * 60 * 1000);
                const shiftEnd = new Date(shiftStart.getTime() + 2 * 60 * 60 * 1000);
                const updatedEnd = new Date(shiftStart.getTime() + 3 * 60 * 60 * 1000);

                const createRes = await api.probeRaw('POST', `/v1/orders/external/${seed.orderId}/shifts/`, {
                    actor,
                    body: {
                        date_start: shiftStart.toISOString(),
                        date_end: shiftEnd.toISOString(),
                        count_employees: 1,
                    },
                });
                expect(createRes.status, `${actor} POST .../shifts/ expected 201, got ${createRes.status}`).toBe(201);
                const createdShiftId = (createRes.data as { id?: string })?.id;
                expect(createdShiftId, `${actor} POST .../shifts/ returned no shift id`).toBeTruthy();

                const updateRes = await api.probeRaw(
                    'PUT',
                    `/v1/orders/external/${seed.orderId}/shifts/${createdShiftId}/`,
                    {
                        actor,
                        body: {
                            date_start: shiftStart.toISOString(),
                            date_end: updatedEnd.toISOString(),
                            count_employees: 2,
                        },
                    }
                );
                expect(updateRes.status, `${actor} PUT .../shifts/{id}/ expected 200, got ${updateRes.status}`).toBe(
                    200
                );

                const deleteRes = await api.probeRaw(
                    'DELETE',
                    `/v1/orders/external/${seed.orderId}/shifts/${createdShiftId}/`,
                    { actor }
                );
                expect(deleteRes.status, `${actor} DELETE .../shifts/{id}/ expected 204, got ${deleteRes.status}`).toBe(
                    204
                );
            }
        });
    }
);
