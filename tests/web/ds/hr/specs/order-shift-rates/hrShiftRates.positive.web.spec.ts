import { expect, test } from '@playwright/test';
import { requireDsHrWebEnv } from '@config/env.js';
import { ShiftRatesWebSetup } from '@shared/helpers/shiftRatesWebSetup.js';
import { HrShiftRatesPage } from '@tests/web/ds/hr/pages/HrShiftRatesPage.js';

test.describe(
    'DS HR Order Shift Rates (Positive) — https://redmine.eco-n-tech.co.uk/issues/23603',
    {
        tag: [
            '@ds_hr', // Product / Layer
            '@mutating', // Env Safety
            '@regression', // Suite Level
            '@positive', // Type
            '@orders', // Feature
        ],
    },
    () => {
        test(
            '[HR-SHIFTRATE-001] Step 5 removes global rate, renders per-shift rate inputs and day/night icons',
            { tag: ['@smoke'] },
            async ({ page }) => {
                test.setTimeout(90_000);
                const env = requireDsHrWebEnv();
                const hrPage = new HrShiftRatesPage(page, env.businessWebUrl);
                hrPage.startRuntimeGuard();
                try {
                    await hrPage.openCreateOrderStep5(env.hrPhone, env.hrOtp);
                    await hrPage.assertNoGlobalHourlyRateField();
                    await hrPage.pickNextMonthDateRange(5, 6);

                    await hrPage.fillShiftRow(0, { start: '08:00', end: '16:00', amount: '2', rate: '201' });
                    await hrPage.assertShiftIcon(0, 'day');

                    await hrPage.addShiftRow();
                    await hrPage.fillShiftRow(1, { start: '20:00', end: '07:00', amount: '2', rate: '361' });
                    await hrPage.assertShiftIcon(1, 'night');

                    hrPage.assertZeroRuntimeErrors();
                    expect(hrPage.stopRuntimeGuard().pageErrors).toEqual([]);
                } finally {
                    hrPage.stopRuntimeGuard();
                }
            }
        );

        test('[HR-SHIFTRATE-002] Review step edits shift rate, sends min hourly_rate + per-shift rates in POST and persists', async ({
            page,
        }) => {
            test.setTimeout(120_000);
            const env = requireDsHrWebEnv();
            const setup = new ShiftRatesWebSetup(env.apiUrl);
            const hrPage = new HrShiftRatesPage(page, env.businessWebUrl);
            hrPage.startRuntimeGuard();
            try {
                await hrPage.openCreateOrderStep5(env.hrPhone, env.hrOtp);
                await hrPage.pickNextMonthDateRange(7, 7);

                await hrPage.fillShiftRow(0, { start: '08:00', end: '16:00', amount: '2', rate: '201' });
                await hrPage.addShiftRow();
                await hrPage.fillShiftRow(1, { start: '20:00', end: '07:00', amount: '2', rate: '361' });

                await hrPage.submitStep5ToReview();
                await hrPage.editReviewShiftRate(0, 0, '215');

                const created = await hrPage.publishOrderAndCapturePost();
                setup.trackOrder(created.createdOrderId);

                expect(created.status).toBe(201);
                expect(Number(created.requestPayload.hourly_rate)).toBe(215);
                const sentRates = created.requestPayload.order_time
                    .flatMap((p) => p.shifts)
                    .map((s) => Number(s.hourly_rate))
                    .sort((a, b) => a - b);
                expect(sentRates).toEqual([215, 361]);

                const persisted = await setup.readPersistedOrder(created.createdOrderId);
                expect(Number(persisted.hourly_rate)).toBe(215);
                const persistedRates = persisted.shifts.map((s) => Number(s.shift_cost)).sort((a, b) => a - b);
                expect(persistedRates).toEqual([215, 361]);

                hrPage.assertZeroRuntimeErrors();
            } finally {
                hrPage.stopRuntimeGuard();
                await setup.cleanupAll();
            }
        });

        test('[HR-SHIFTRATE-003] Same shift time with different rates stays separate on Repeat (no merging)', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsHrWebEnv();
            const setup = new ShiftRatesWebSetup(env.apiUrl);
            const hrPage = new HrShiftRatesPage(page, env.businessWebUrl);
            const runToken = `Hr003${Date.now().toString(36)}`;
            hrPage.startRuntimeGuard();
            try {
                const d3 = await setup.seedD3SameTimeDiffRateActive(runToken);
                await hrPage.login(env.hrPhone, env.hrOtp);
                await hrPage.openRepeatOrderReview(d3.id);

                await hrPage.assertReviewHourlyRateInputCount(2);
                await hrPage.assertReviewShiftValues(0, 0, { start: '09:00', end: '17:00', rate: '210' });
                await hrPage.assertReviewShiftValues(1, 0, { start: '09:00', end: '17:00', rate: '310' });

                hrPage.assertZeroRuntimeErrors();
                expect(d3.shifts).toHaveLength(2);
            } finally {
                hrPage.stopRuntimeGuard();
                await setup.cleanupAll();
            }
        });

        test('[HR-SHIFTRATE-004] HR Order Details show per-shift rate & Night badge; Repeat preserves shift_cost and fallback on 0', async ({
            page,
        }) => {
            test.setTimeout(120_000);
            const env = requireDsHrWebEnv();
            const setup = new ShiftRatesWebSetup(env.apiUrl);
            const hrPage = new HrShiftRatesPage(page, env.businessWebUrl);
            const runToken = `Hr004${Date.now().toString(36)}`;
            hrPage.startRuntimeGuard();
            try {
                const [d1, d2, d4] = await Promise.all([
                    setup.seedD1MixedActive(runToken),
                    setup.seedD2SingleRateActive(runToken),
                    setup.seedD4ZeroShiftCostActive(runToken),
                ]);

                await hrPage.login(env.hrPhone, env.hrOtp);

                await hrPage.openOrderDetails(d1.id);
                await hrPage.assertOrderDetailShiftContains('08:00 - 16:00 (2 працівників)・201 грн/год');
                await hrPage.assertOrderDetailShiftContains('20:00 - 07:00 (2 працівників)・361 грн/год・Нічна зміна');
                await hrPage.assertOrderDetailNightBadgeCount(1);

                await hrPage.openOrderDetails(d2.id);
                await hrPage.assertOrderDetailShiftContains('09:00 - 17:00 (2 працівників)・250 грн/год');
                await hrPage.assertOrderDetailNightBadgeCount(0);

                await hrPage.openRepeatOrderReview(d1.id);
                await hrPage.assertReviewShiftValues(0, 0, { start: '08:00', end: '16:00', rate: '201' });
                await hrPage.assertReviewShiftValues(1, 0, { start: '20:00', end: '07:00', rate: '361' });

                await hrPage.openRepeatOrderReview(d4.id);
                await hrPage.assertReviewShiftValues(0, 0, { start: '08:00', end: '16:00', rate: '275' });

                hrPage.assertZeroRuntimeErrors();
                expect(d4.hourlyRate).toBe('275.00');
            } finally {
                hrPage.stopRuntimeGuard();
                await setup.cleanupAll();
            }
        });

        test('[HR-SHIFTRATE-005] HR Workspace shows rate column without sorting and displays rates for D1 and D2', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsHrWebEnv();
            const setup = new ShiftRatesWebSetup(env.apiUrl);
            const hrPage = new HrShiftRatesPage(page, env.businessWebUrl);
            const runToken = `Hr005${Date.now().toString(36)}`;
            hrPage.startRuntimeGuard();
            try {
                const [d1, d2] = await Promise.all([
                    setup.seedD1MixedActive(runToken),
                    setup.seedD2SingleRateActive(runToken),
                ]);

                await hrPage.login(env.hrPhone, env.hrOtp);
                await hrPage.gotoWorkspace();

                await hrPage.assertWorkspaceRateColumnNotSortable();
                await hrPage.assertWorkspaceOrderRateText(d2.name, '250 ₴/год');
                // Note: /v1/users/contact-person/orders/ returns hourly_rate (min=201) without shift_price_max on dev
                await hrPage.assertWorkspaceOrderRateText(d1.name, '201 ₴/год');

                hrPage.assertZeroRuntimeErrors();
                expect(d1.hourlyRate).toBe('201.00');
            } finally {
                hrPage.stopRuntimeGuard();
                await setup.cleanupAll();
            }
        });
    }
);
