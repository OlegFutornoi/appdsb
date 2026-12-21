import { expect, test } from '@playwright/test';
import { requireDsHrWebEnv } from '@config/env.js';
import { HrOrderAddressPage } from '@tests/web/ds/hr/pages/HrOrderAddressPage.js';
import {
    ADDRESS_TAB_LABELS,
    ORDER_ADDRESS_DATASETS,
} from '@tests/web/ds/hr/specs/order-address-tab/support/orderAddressFixtures.js';

test.describe(
    'DS HR Order Address Default Tab (Negative & Security) — https://redmine.eco-n-tech.co.uk/issues/23685',
    {
        tag: [
            '@ds_hr', // product
            '@prod_safe', // safety
            '@regression', // level
            '@negative', // type
            '@orders', // feature
        ],
    },
    () => {
        test(
            '[HR-ADDRTAB-007] Addresses API 500 error falls back to "Ввести нову" without uncaught page errors',
            { tag: ['@known_bug'] },
            async ({ page }) => {
                test.setTimeout(90_000);
                const env = requireDsHrWebEnv();
                const hrPage = new HrOrderAddressPage(page, env.businessWebUrl);
                await hrPage.mockAddressesError('status500');
                hrPage.startRuntimeGuard(['/v1/orders/external/addresses/']);
                try {
                    await hrPage.loginWithPhoneOtp(env.hrPhone, env.hrOtp);
                    await hrPage.openCreateOrderAllowingAddressFailure();
                    await hrPage.assertFirstAndSelectedTab(ADDRESS_TAB_LABELS.ENTER_NEW);
                    await hrPage.assertUploadListTabDisabled();
                    expect((await hrPage.getAddressSegmentedState())[0].selected).toBe(true);
                    hrPage.assertZeroPageErrors();
                } finally {
                    hrPage.stopRuntimeGuard();
                }
            }
        );

        test(
            '[HR-ADDRTAB-008] Addresses API network abort falls back to "Ввести нову" without uncaught page errors',
            { tag: ['@known_bug'] },
            async ({ page }) => {
                test.setTimeout(90_000);
                const env = requireDsHrWebEnv();
                const hrPage = new HrOrderAddressPage(page, env.businessWebUrl);
                await hrPage.mockAddressesError('abort');
                hrPage.startRuntimeGuard(['/v1/orders/external/addresses/', 'ERR_FAILED']);
                try {
                    await hrPage.loginWithPhoneOtp(env.hrPhone, env.hrOtp);
                    await hrPage.openCreateOrderAllowingAddressFailure();
                    await hrPage.assertFirstAndSelectedTab(ADDRESS_TAB_LABELS.ENTER_NEW);
                    await hrPage.assertUploadListTabDisabled();
                    expect((await hrPage.getAddressSegmentedState())[0].selected).toBe(true);
                    hrPage.assertZeroPageErrors();
                } finally {
                    hrPage.stopRuntimeGuard();
                }
            }
        );

        test(
            '[HR-ADDRTAB-009] Boundary: mismatched payload { count: 1, results: [] } still defaults to "Ввести нову"',
            { tag: ['@boundary', '@known_bug'] },
            async ({ page }) => {
                test.setTimeout(90_000);
                const env = requireDsHrWebEnv();
                const hrPage = new HrOrderAddressPage(page, env.businessWebUrl);
                await hrPage.mockDatasetRoutes(ORDER_ADDRESS_DATASETS['D6-empty-count-mismatch']);
                hrPage.startRuntimeGuard();
                try {
                    await hrPage.loginWithPhoneOtp(env.hrPhone, env.hrOtp);
                    const addresses = await hrPage.openCreateOrderAndCaptureAddresses();
                    expect(addresses.results).toHaveLength(0);
                    await hrPage.assertFirstAndSelectedTab(ADDRESS_TAB_LABELS.ENTER_NEW);
                    await hrPage.assertUploadListTabDisabled();
                    hrPage.assertZeroRuntimeErrors();
                } finally {
                    hrPage.stopRuntimeGuard();
                }
            }
        );

        test(
            '[HR-ADDRTAB-010] Unauthenticated navigation to /order/:id redirects to /login with zero address data leak',
            { tag: ['@security'] },
            async ({ page }) => {
                const env = requireDsHrWebEnv();
                const hrPage = new HrOrderAddressPage(page, env.businessWebUrl);
                hrPage.startRuntimeGuard();
                try {
                    await hrPage.gotoOrderExpectUnauthenticatedRedirect('00000000-0000-0000-0000-000000000000');
                    await expect(hrPage.addressModeTabs).toBeHidden();
                    hrPage.assertZeroPageErrors();
                } finally {
                    hrPage.stopRuntimeGuard();
                }
            }
        );
    }
);
