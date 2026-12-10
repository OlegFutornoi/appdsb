import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { WithdrawnApplyRequestsPage } from '@tests/web/ds/crm/pages/WithdrawnApplyRequestsPage.js';

function futureDateStr(daysAhead: number): string {
    return new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);
}

test.describe(
    'DS CRM Withdrawn Apply Requests Web UI (Positive, Hybrid API+UI) — https://redmine.eco-n-tech.co.uk/issues/23571',
    {
        tag: [
            '@ds_crm', // product
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 90_000 });

        test('[CRM-WITHDRAW-001] Full-withdraw card renders "Відгук відкликано" with timestamp and dismiss button removes card in UI and backend', async ({
            page,
        }) => {
            const env = getEnv();
            const cleanup = new CleanupRegistry();
            const authApi = new ToworkAuthApi();
            const contractorsApi = new ContractorsApi();
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();
            const crmPage = new WithdrawnApplyRequestsPage(
                page,
                requireDefined(env.CRM_WEB_URL, 'Missing CRM_WEB_URL')
            );

            try {
                // 1. Seed active order with 2 future shifts and withdraw all via API
                const { token: contractorToken } = await contractorsApi.ensureContractorSession(
                    requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                    requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                    cleanup
                );
                const profile = await authApi.getContractorProfile(contractorToken);
                const category = requireDefined(profile.categories?.[0], 'Contractor 1 must have at least 1 category');
                const marker = `CRM-WITHDRAW-001-${Date.now().toString().slice(-6)}`;

                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: marker,
                    explicitSchedule: { dateStr: futureDateStr(10), startTime: '08:00', endTime: '11:00' },
                    extraShifts: [{ start: '13:00', end: '16:00', amount: 1 }],
                });
                cleanup.register(`cleanup order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

                await shiftsApi.applyToShiftsWithAnalytics(
                    contractorToken,
                    (order.shifts ?? []).map((s) => s.id)
                );
                const myShifts = await shiftsApi.listMyShiftsForOrder(contractorToken, order.id);
                for (const cs of myShifts) {
                    await shiftsApi.withdrawShiftAsContractor(contractorToken, cs.id, 'AQA #23571 UI full withdraw');
                }

                const groupsBefore = await shiftsApi.listApplyRequestsTypedAsCrm({ include_withdrawn: '1' });
                const group = requireDefined(
                    groupsBefore.find((g) => g.order.id === order.id),
                    'Seeded full-withdrawn order must exist in API'
                );
                const applyRequestId = requireDefined(
                    group.contractor_shifts[0]?.apply_request ?? undefined,
                    'Missing apply_request UUID'
                );
                const contractorPhone = requireDefined(profile.phone, 'Missing contractor phone');

                // 2. UI: verify include_withdrawn=1, card rendering, and dismiss button
                crmPage.startRuntimeGuard();
                await crmPage.loginAs(
                    requireDefined(env.CRM_AGENT_EMAIL, 'Missing CRM_AGENT_EMAIL'),
                    requireDefined(env.CRM_AGENT_PASSWORD, 'Missing CRM_AGENT_PASSWORD')
                );
                await crmPage.openApplyRequestsAndVerifyFlag();
                await crmPage.filterByPhone(contractorPhone);
                await crmPage.selectAndDismissFullWithdrawnCard(contractorPhone, marker, applyRequestId);

                // 3. Dual verification via API: card hidden and shift statuses stay withdrawn
                const groupsAfter = await shiftsApi.listApplyRequestsTypedAsCrm({ include_withdrawn: '1' });
                expect(groupsAfter.some((g) => g.order.id === order.id)).toBe(false);
                for (const cs of myShifts) {
                    const detail = await shiftsApi.getContractorShiftDetail(contractorToken, cs.id);
                    expect(detail.status).toBe('withdrawn');
                }

                crmPage.assertZeroRuntimeErrors();
            } finally {
                crmPage.stopRuntimeGuard();
                await cleanup.runAll();
            }
        });

        test('[CRM-WITHDRAW-002] Partial-withdraw card renders "Кандидат змінив відгук" and confirming assigns only remaining applied shifts', async ({
            page,
        }) => {
            const env = getEnv();
            const cleanup = new CleanupRegistry();
            const authApi = new ToworkAuthApi();
            const contractorsApi = new ContractorsApi();
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();
            const crmPage = new WithdrawnApplyRequestsPage(
                page,
                requireDefined(env.CRM_WEB_URL, 'Missing CRM_WEB_URL')
            );

            try {
                // 1. Seed active order with 3 future shifts in 1 apply_request and withdraw 1 via API
                const { token: contractorToken } = await contractorsApi.ensureContractorSession(
                    requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                    requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                    cleanup
                );
                const profile = await authApi.getContractorProfile(contractorToken);
                const category = requireDefined(profile.categories?.[0], 'Contractor 1 must have at least 1 category');
                const marker = `CRM-WITHDRAW-002-${Date.now().toString().slice(-6)}`;

                const { order } = await ordersApi.createVacancyAsHr({
                    categoryId: category.id,
                    categoryName: category.name,
                    testId: marker,
                    explicitSchedule: { dateStr: futureDateStr(12), startTime: '08:00', endTime: '10:00' },
                    extraShifts: [
                        { start: '11:00', end: '13:00', amount: 1 },
                        { start: '14:00', end: '16:00', amount: 1 },
                    ],
                });
                cleanup.register(`cleanup order ${order.id}`, async () => {
                    await ordersApi.cleanupOrderAsCrm(order.id);
                });
                await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);

                await shiftsApi.applyToShiftsWithAnalytics(
                    contractorToken,
                    (order.shifts ?? []).map((s) => s.id)
                );
                const myShifts = await shiftsApi.listMyShiftsForOrder(contractorToken, order.id);
                const withdrawnShiftId = myShifts[0].id;
                const remainingShiftIds = myShifts.slice(1).map((s) => s.id);
                await shiftsApi.withdrawShiftAsContractor(
                    contractorToken,
                    withdrawnShiftId,
                    'AQA #23571 UI partial withdraw'
                );

                // Verify all 3 shifts share a single apply_request UUID (1 withdrawn + 2 applied in the same group)
                const partialGroups = await shiftsApi.listApplyRequestsTypedAsCrm({ include_withdrawn: '1' });
                const partialGroup = requireDefined(
                    partialGroups.find((g) => g.order.id === order.id),
                    'Seeded partial-withdraw order must appear in CRM apply-requests'
                );
                expect(partialGroup.contractor_shifts).toHaveLength(3);
                const uniqueApplyRequestIds = new Set(
                    partialGroup.contractor_shifts.map((s) => s.apply_request).filter(Boolean)
                );
                expect(uniqueApplyRequestIds.size, 'All 3 shifts must belong to one single apply_request').toBe(1);

                // 2. UI: open card, verify partial-withdraw block, and confirm remaining shifts
                crmPage.startRuntimeGuard();
                await crmPage.loginAs(
                    requireDefined(env.CRM_AGENT_EMAIL, 'Missing CRM_AGENT_EMAIL'),
                    requireDefined(env.CRM_AGENT_PASSWORD, 'Missing CRM_AGENT_PASSWORD')
                );
                const contractorPhone = requireDefined(profile.phone, 'Missing contractor phone');
                await crmPage.openApplyRequestsAndVerifyFlag();
                await crmPage.filterByPhone(contractorPhone);
                const fullName = `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim();
                await crmPage.selectPartialWithdrawnCardAndVerify(fullName, marker);

                const approveOutcome = await crmPage.approveRemainingShiftsOnPartialCard();
                expect(approveOutcome.status).toBe(200);
                expect(approveOutcome.assignIds).not.toContain(withdrawnShiftId);
                expect(approveOutcome.assignIds.sort()).toEqual([...remainingShiftIds].sort());

                // 3. Dual verification via API: withdrawn shift stays withdrawn, remaining 2 become assigned
                const withdrawnAfter = await shiftsApi.getContractorShiftDetail(contractorToken, withdrawnShiftId);
                expect(withdrawnAfter.status).toBe('withdrawn');
                for (const remId of remainingShiftIds) {
                    const remAfter = await shiftsApi.getContractorShiftDetail(contractorToken, remId);
                    expect(remAfter.status).toBe('assigned');
                }

                crmPage.assertZeroRuntimeErrors();
            } finally {
                crmPage.stopRuntimeGuard();
                await cleanup.runAll();
            }
        });
    }
);
