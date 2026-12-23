import { expect, test } from '@playwright/test';
import { requireDsCrmWebEnv } from '@config/env.js';
import {
    CRM_RATE_INVALID_BVA_CASES,
    CRM_RATE_VALID_BVA_CASES,
    CRM_SHIFT_RATE_XSS_PAYLOAD,
} from '@shared/helpers/shiftRatesWebCases.js';
import { ShiftRatesWebSetup } from '@shared/helpers/shiftRatesWebSetup.js';
import { CrmShiftRatesPage } from '@tests/web/ds/crm/pages/CrmShiftRatesPage.js';

test.describe(
    'DS CRM Order Shift Rates (Negative & Boundary) — https://redmine.eco-n-tech.co.uk/issues/23603',
    {
        tag: [
            '@ds_crm', // Product / Layer
            '@mutating', // Env Safety
            '@regression', // Suite Level
            '@negative', // Type
            '@orders', // Feature
        ],
    },
    () => {
        test(
            '[CRM-SHIFTRATE-006] CRM rate BVA: 1 and 9999 succeed; 10000, 200.5, abc and 0 block save',
            { tag: ['@boundary'] },
            async ({ page }) => {
                test.setTimeout(120_000);
                const env = requireDsCrmWebEnv();
                const setup = new ShiftRatesWebSetup(env.apiUrl);
                const crmPage = new CrmShiftRatesPage(page, env.crmWebUrl);
                const runToken = `Crm006${Date.now().toString(36)}`;
                crmPage.startRuntimeGuard();
                try {
                    const d1 = await setup.seedD1MixedActive(runToken);

                    await page.setViewportSize({ width: 1440, height: 900 });
                    await crmPage.loginAs(env.agentEmail, env.agentPassword);
                    await crmPage.gotoActiveOrdersTab();
                    await crmPage.selectOrder(d1.name, d1.formNumber, d1.id);

                    for (const validCase of CRM_RATE_VALID_BVA_CASES) {
                        await crmPage.enterEditMode();
                        await crmPage.setIntervalRate('08:00 – 16:00', validCase.input);
                        const patch = await crmPage.saveEditAndCapturePatch(d1.id);
                        expect(patch.status).toBe(200);
                        const persisted = await setup.readPersistedOrder(d1.id);
                        expect(persisted.shifts.some((s) => Number(s.shift_cost) === validCase.expectedNumeric)).toBe(
                            true
                        );
                    }

                    await crmPage.enterEditMode();
                    for (const invalidCase of CRM_RATE_INVALID_BVA_CASES) {
                        await crmPage.assertInvalidRateRejectedOrBlocksSave('08:00 – 16:00', invalidCase.input, d1.id);
                    }

                    await crmPage.cancelEditAndAssertZeroPatch(d1.id);
                    crmPage.assertZeroRuntimeErrors();
                } finally {
                    crmPage.stopRuntimeGuard();
                    await setup.cleanupAll();
                }
            }
        );

        test('[CRM-SHIFTRATE-007] CRM edit blocks PATCH when newly added shift interval has empty rate and leaves DB unchanged', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsCrmWebEnv();
            const setup = new ShiftRatesWebSetup(env.apiUrl);
            const crmPage = new CrmShiftRatesPage(page, env.crmWebUrl);
            const runToken = `Crm007${Date.now().toString(36)}`;
            crmPage.startRuntimeGuard();
            try {
                const d1 = await setup.seedD1MixedActive(runToken);

                await page.setViewportSize({ width: 1440, height: 900 });
                await crmPage.loginAs(env.agentEmail, env.agentPassword);
                await crmPage.gotoActiveOrdersTab();
                await crmPage.selectOrder(d1.name, d1.formNumber, d1.id);

                await crmPage.enterEditMode();
                await crmPage.addShiftWithNewInterval('12:00', '20:00');
                await crmPage.assertSaveBlockedWithZeroPatch(d1.id);

                const persisted = await setup.readPersistedOrder(d1.id);
                expect(persisted.shifts).toHaveLength(2);
                expect(persisted.shifts.map((s) => Number(s.shift_cost)).sort((a, b) => a - b)).toEqual([201, 361]);

                crmPage.assertZeroRuntimeErrors();
            } finally {
                crmPage.stopRuntimeGuard();
                await setup.cleanupAll();
            }
        });
    }
);

test.describe(
    'DS CRM Order Shift Rates (Security & Route Guard) — https://redmine.eco-n-tech.co.uk/issues/23603',
    {
        tag: [
            '@ds_crm', // Product / Layer
            '@prod_safe', // Env Safety
            '@regression', // Suite Level
            '@security', // Type
            '@orders', // Feature
        ],
    },
    () => {
        test('[CRM-SHIFTRATE-008] Guest on CRM /activeOrders redirects to /login; XSS in search does not execute', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsCrmWebEnv();
            const crmPage = new CrmShiftRatesPage(page, env.crmWebUrl);

            await crmPage.gotoActiveOrdersExpectUnauthenticatedRedirect();

            crmPage.startRuntimeGuard();
            try {
                await crmPage.loginAs(env.agentEmail, env.agentPassword);
                await crmPage.gotoActiveOrdersTab();
                await crmPage.searchXssAndAssertSafe(CRM_SHIFT_RATE_XSS_PAYLOAD);
                crmPage.assertZeroRuntimeErrors();
                expect(crmPage.stopRuntimeGuard().pageErrors).toEqual([]);
            } finally {
                crmPage.stopRuntimeGuard();
            }
        });
    }
);
