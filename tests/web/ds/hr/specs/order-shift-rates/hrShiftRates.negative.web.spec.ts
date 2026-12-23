import { expect, test } from '@playwright/test';
import { requireDsHrWebEnv } from '@config/env.js';
import { SHIFT_RATE_NIGHT_BOUNDARY_CASES } from '@shared/helpers/shiftRatesWebCases.js';
import { HrShiftRatesPage } from '@tests/web/ds/hr/pages/HrShiftRatesPage.js';

test.describe(
    'DS HR Order Shift Rates (Negative & Boundary) — https://redmine.eco-n-tech.co.uk/issues/23603',
    {
        tag: [
            '@ds_hr', // Product / Layer
            '@prod_safe', // Env Safety
            '@regression', // Suite Level
            '@negative', // Type
            '@orders', // Feature
        ],
    },
    () => {
        test(
            '[HR-SHIFTRATE-006] Step 5 enforces exact 03:00 night boundary (sun vs moon icons)',
            { tag: ['@boundary'] },
            async ({ page }) => {
                test.setTimeout(90_000);
                const env = requireDsHrWebEnv();
                const hrPage = new HrShiftRatesPage(page, env.businessWebUrl);
                hrPage.startRuntimeGuard();
                try {
                    await hrPage.openCreateOrderStep5(env.hrPhone, env.hrOtp);
                    await hrPage.pickNextMonthDateRange(5, 6);

                    for (const boundaryCase of SHIFT_RATE_NIGHT_BOUNDARY_CASES) {
                        await hrPage.fillShiftRow(0, {
                            start: boundaryCase.start,
                            end: boundaryCase.end,
                            amount: '2',
                            rate: String(boundaryCase.rate),
                        });
                        await hrPage.assertShiftIcon(0, boundaryCase.expectedNight ? 'night' : 'day');
                    }

                    hrPage.assertZeroRuntimeErrors();
                    expect(hrPage.stopRuntimeGuard().pageErrors).toEqual([]);
                } finally {
                    hrPage.stopRuntimeGuard();
                }
            }
        );

        test('[HR-SHIFTRATE-007] Step 5 blocks advancing when shift rate is empty or invalid with zero runtime errors', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsHrWebEnv();
            const hrPage = new HrShiftRatesPage(page, env.businessWebUrl);
            hrPage.startRuntimeGuard();
            try {
                await hrPage.openCreateOrderStep5(env.hrPhone, env.hrOtp);
                await hrPage.pickNextMonthDateRange(5, 6);

                await hrPage.fillShiftRow(0, { start: '08:00', end: '16:00', amount: '2', rate: '' });
                await hrPage.assertStep5BlocksSubmitWithInvalidRate();

                await hrPage.fillShiftRow(0, { start: '08:00', end: '16:00', amount: '2', rate: '0' });
                await hrPage.assertStep5BlocksSubmitWithInvalidRate();

                hrPage.assertZeroRuntimeErrors();
                expect(hrPage.stopRuntimeGuard().pageErrors).toEqual([]);
            } finally {
                hrPage.stopRuntimeGuard();
            }
        });

        test(
            '[HR-SHIFTRATE-008] Unauthenticated guest on HR /workspace redirects to /login with zero data leak',
            { tag: ['@security'] },
            async ({ page }) => {
                test.setTimeout(45_000);
                const env = requireDsHrWebEnv();
                const hrPage = new HrShiftRatesPage(page, env.businessWebUrl);
                await hrPage.gotoWorkspaceExpectUnauthenticatedRedirect();
                await expect(page).toHaveURL(/\/login/);
            }
        );
    }
);
