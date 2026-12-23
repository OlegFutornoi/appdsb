import { expect, test } from '@playwright/test';
import { requireDsCrmWebEnv } from '@config/env.js';
import { ShiftRatesWebSetup } from '@shared/helpers/shiftRatesWebSetup.js';
import { CrmShiftRatesPage } from '@tests/web/ds/crm/pages/CrmShiftRatesPage.js';

test.describe(
    'DS CRM Order Shift Rates (Positive) — https://redmine.eco-n-tech.co.uk/issues/23603',
    {
        tag: [
            '@ds_crm', // Product / Layer
            '@mutating', // Env Safety
            '@regression', // Suite Level
            '@positive', // Type
            '@orders', // Feature
        ],
    },
    () => {
        test(
            '[CRM-SHIFTRATE-001] CRM desktop 1440x900 renders per-interval rates for multi-rate D1 and single-rate D2',
            { tag: ['@smoke'] },
            async ({ page }) => {
                test.setTimeout(90_000);
                const env = requireDsCrmWebEnv();
                const setup = new ShiftRatesWebSetup(env.apiUrl);
                const crmPage = new CrmShiftRatesPage(page, env.crmWebUrl);
                const runToken = `Crm001${Date.now().toString(36)}`;
                crmPage.startRuntimeGuard();
                try {
                    const [d1, d2] = await Promise.all([
                        setup.seedD1MixedActive(runToken),
                        setup.seedD2SingleRateActive(runToken),
                    ]);

                    await page.setViewportSize({ width: 1440, height: 900 });
                    await crmPage.loginAs(env.agentEmail, env.agentPassword);
                    await crmPage.gotoActiveOrdersTab();

                    await crmPage.selectOrder(d1.name, d1.formNumber, d1.id);
                    await crmPage.assertDesktopPaymentIntervals([
                        { interval: '08:00 – 16:00', rateText: '201 ₴/год' },
                        { interval: '20:00 – 07:00', rateText: '361 ₴/год' },
                    ]);

                    await crmPage.selectOrder(d2.name, d2.formNumber, d2.id);
                    await crmPage.assertDesktopPaymentIntervals([
                        { interval: '09:00 – 17:00', rateText: '250 ₴/год' },
                        { interval: '10:00 – 18:00', rateText: '250 ₴/год' },
                    ]);

                    crmPage.assertZeroRuntimeErrors();
                    expect(d1.shifts).toHaveLength(2);
                } finally {
                    crmPage.stopRuntimeGuard();
                    await setup.cleanupAll();
                }
            }
        );

        test('[CRM-SHIFTRATE-002] CRM mobile 390x844 renders same interval rates without horizontal overflow', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsCrmWebEnv();
            const setup = new ShiftRatesWebSetup(env.apiUrl);
            const crmPage = new CrmShiftRatesPage(page, env.crmWebUrl);
            const runToken = `Crm002${Date.now().toString(36)}`;
            crmPage.startRuntimeGuard();
            try {
                const [d1, d2] = await Promise.all([
                    setup.seedD1MixedActive(runToken),
                    setup.seedD2SingleRateActive(runToken),
                ]);

                await page.setViewportSize({ width: 1440, height: 900 });
                await crmPage.loginAs(env.agentEmail, env.agentPassword);
                await crmPage.gotoActiveOrdersTab();

                await crmPage.selectOrder(d1.name, d1.formNumber, d1.id);
                await page.setViewportSize({ width: 390, height: 844 });
                await crmPage.assertMobilePaymentIntervals([
                    { interval: '08:00 – 16:00', rateText: '201 ₴/год' },
                    { interval: '20:00 – 07:00', rateText: '361 ₴/год' },
                ]);

                await page.setViewportSize({ width: 1440, height: 900 });
                await crmPage.selectOrder(d2.name, d2.formNumber, d2.id);
                await page.setViewportSize({ width: 390, height: 844 });
                await crmPage.assertMobilePaymentIntervals([
                    { interval: '09:00 – 17:00', rateText: '250 ₴/год' },
                    { interval: '10:00 – 18:00', rateText: '250 ₴/год' },
                ]);

                crmPage.assertZeroRuntimeErrors();
                expect(d2.shifts).toHaveLength(2);
            } finally {
                crmPage.stopRuntimeGuard();
                await setup.cleanupAll();
            }
        });

        test('[CRM-SHIFTRATE-003] CRM edit updates interval rate, sends shift_cost in PATCH for all shifts of interval and persists', async ({
            page,
        }) => {
            test.setTimeout(120_000);
            const env = requireDsCrmWebEnv();
            const setup = new ShiftRatesWebSetup(env.apiUrl);
            const crmPage = new CrmShiftRatesPage(page, env.crmWebUrl);
            const runToken = `Crm003${Date.now().toString(36)}`;
            crmPage.startRuntimeGuard();
            try {
                const [d1, d3] = await Promise.all([
                    setup.seedD1MixedActive(runToken),
                    setup.seedD3SameTimeDiffRateActive(runToken),
                ]);

                await page.setViewportSize({ width: 1440, height: 900 });
                await crmPage.loginAs(env.agentEmail, env.agentPassword);
                await crmPage.gotoActiveOrdersTab();

                // Update night interval on D1
                await crmPage.selectOrder(d1.name, d1.formNumber, d1.id);
                await crmPage.enterEditMode();
                await crmPage.setIntervalRate('20:00 – 07:00', '395');
                const patchD1 = await crmPage.saveEditAndCapturePatch(d1.id);

                expect(patchD1.status).toBe(200);
                const sentCostsD1 = patchD1.requestPayload.shifts
                    .map((s) => Number(s.shift_cost))
                    .sort((a, b) => a - b);
                expect(sentCostsD1).toEqual([201, 395]);

                await crmPage.assertDesktopPaymentIntervals([
                    { interval: '08:00 – 16:00', rateText: '201 ₴/год' },
                    { interval: '20:00 – 07:00', rateText: '395 ₴/год' },
                ]);

                const persistedD1 = await setup.readPersistedOrder(d1.id);
                expect(persistedD1.shifts.map((s) => Number(s.shift_cost)).sort((a, b) => a - b)).toEqual([201, 395]);

                // Update shared interval on D3 (both 09:00-17:00 shifts get updated shift_cost)
                await crmPage.selectOrder(d3.name, d3.formNumber, d3.id);
                await crmPage.enterEditMode();
                await crmPage.setIntervalRate('09:00 – 17:00', '285');
                const patchD3 = await crmPage.saveEditAndCapturePatch(d3.id);

                expect(patchD3.status).toBe(200);
                expect(patchD3.requestPayload.shifts.map((s) => Number(s.shift_cost))).toEqual([285, 285]);

                const persistedD3 = await setup.readPersistedOrder(d3.id);
                expect(persistedD3.shifts.map((s) => Number(s.shift_cost))).toEqual([285, 285]);

                crmPage.assertZeroRuntimeErrors();
            } finally {
                crmPage.stopRuntimeGuard();
                await setup.cleanupAll();
            }
        });

        test('[CRM-SHIFTRATE-004] CRM edit: adding new shift time adds interval row and saves; Cancel reverts without PATCH', async ({
            page,
        }) => {
            test.setTimeout(120_000);
            const env = requireDsCrmWebEnv();
            const setup = new ShiftRatesWebSetup(env.apiUrl);
            const crmPage = new CrmShiftRatesPage(page, env.crmWebUrl);
            const runToken = `Crm004${Date.now().toString(36)}`;
            crmPage.startRuntimeGuard();
            try {
                const d1 = await setup.seedD1MixedActive(runToken);

                await page.setViewportSize({ width: 1440, height: 900 });
                await crmPage.loginAs(env.agentEmail, env.agentPassword);
                await crmPage.gotoActiveOrdersTab();
                await crmPage.selectOrder(d1.name, d1.formNumber, d1.id);

                // Cancel must revert unsaved edits without PATCH
                await crmPage.enterEditMode();
                await crmPage.setIntervalRate('08:00 – 16:00', '444');
                await crmPage.cancelEditAndAssertZeroPatch(d1.id);

                await crmPage.assertDesktopPaymentIntervals([
                    { interval: '08:00 – 16:00', rateText: '201 ₴/год' },
                    { interval: '20:00 – 07:00', rateText: '361 ₴/год' },
                ]);

                // Adding new shift interval creates a new rate input and persists on Save
                await crmPage.enterEditMode();
                await crmPage.addShiftWithNewInterval('11:00', '19:00');
                await crmPage.setIntervalRate('11:00 – 19:00', '277');
                const patchRes = await crmPage.saveEditAndCapturePatch(d1.id);

                expect(patchRes.status).toBe(200);
                const sentCosts = patchRes.requestPayload.shifts.map((s) => Number(s.shift_cost)).sort((a, b) => a - b);
                expect(sentCosts).toEqual([201, 277, 361]);

                const persisted = await setup.readPersistedOrder(d1.id);
                expect(persisted.shifts.map((s) => Number(s.shift_cost)).sort((a, b) => a - b)).toEqual([
                    201, 277, 361,
                ]);

                crmPage.assertZeroRuntimeErrors();
            } finally {
                crmPage.stopRuntimeGuard();
                await setup.cleanupAll();
            }
        });

        test('[CRM-SHIFTRATE-005] CRM Sidebar shows range for D1 & single rate for D2; Premoderation shows D5 rate without sorting', async ({
            page,
        }) => {
            test.setTimeout(120_000);
            const env = requireDsCrmWebEnv();
            const setup = new ShiftRatesWebSetup(env.apiUrl);
            const crmPage = new CrmShiftRatesPage(page, env.crmWebUrl);
            const runToken = `Crm005${Date.now().toString(36)}`;
            crmPage.startRuntimeGuard();
            try {
                const [d1, d2, d5] = await Promise.all([
                    setup.seedD1MixedActive(runToken),
                    setup.seedD2SingleRateActive(runToken),
                    setup.seedD5PremoderationMultiRate(runToken),
                ]);

                await page.setViewportSize({ width: 1440, height: 900 });
                await crmPage.loginAs(env.agentEmail, env.agentPassword);
                await crmPage.gotoActiveOrdersTab();

                await crmPage.assertSidebarOrderRate(d1.name, /201\s*–\s*361 ₴\/год/);
                await crmPage.assertSidebarOrderRate(d2.name, /250 ₴\/год/);

                await page.setViewportSize({ width: 390, height: 844 });
                await crmPage.assertMobileSidebarOrderRate(d1.name, /201\s*–\s*361 ₴\/год/);

                await page.setViewportSize({ width: 1440, height: 900 });
                await crmPage.gotoPremoderationAndAssertOrderRate(d5.name, /180\s*–\s*420 ₴\/год/);

                crmPage.assertZeroRuntimeErrors();
                expect(d5.hourlyRate).toBe('180.00');
            } finally {
                crmPage.stopRuntimeGuard();
                await setup.cleanupAll();
            }
        });
    }
);
