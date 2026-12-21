import { expect, test } from '@playwright/test';
import { requireDsHrWebEnv } from '@config/env.js';
import { HrOrderAddressPage } from '@tests/web/ds/hr/pages/HrOrderAddressPage.js';
import {
    ADDRESS_TAB_LABELS,
    ORDER_ADDRESS_DATASETS,
} from '@tests/web/ds/hr/specs/order-address-tab/support/orderAddressFixtures.js';

test.describe(
    'DS HR Order Address Default Tab (Positive) — https://redmine.eco-n-tech.co.uk/issues/23685',
    {
        tag: [
            '@ds_hr', // product
            '@prod_safe', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test(
            '[HR-ADDRTAB-001] Live company with 0 saved addresses defaults to "Ввести нову" as first and selected tab',
            { tag: ['@smoke'] },
            async ({ page }) => {
                test.setTimeout(90_000);
                const env = requireDsHrWebEnv();
                const hrPage = new HrOrderAddressPage(page, env.businessWebUrl);
                hrPage.startRuntimeGuard();
                try {
                    await hrPage.loginWithPhoneOtp(env.hrPhone, env.hrOtp);
                    const addresses = await hrPage.openCreateOrderAndCaptureAddresses();
                    expect(addresses.count, 'Expected live HR company to have 0 saved addresses').toBe(0);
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
            '[HR-ADDRTAB-002] Company with 0 orders and 0 addresses (D2) shows "Ввести нову" first and selected',
            { tag: ['@smoke'] },
            async ({ page }) => {
                test.setTimeout(90_000);
                const env = requireDsHrWebEnv();
                const hrPage = new HrOrderAddressPage(page, env.businessWebUrl);
                await hrPage.mockDatasetRoutes(ORDER_ADDRESS_DATASETS.D2);
                hrPage.startRuntimeGuard();
                try {
                    await hrPage.loginWithPhoneOtp(env.hrPhone, env.hrOtp);
                    const addresses = await hrPage.openCreateOrderAndCaptureAddresses();
                    expect(addresses.count).toBe(0);
                    await hrPage.assertFirstAndSelectedTab(ADDRESS_TAB_LABELS.ENTER_NEW);
                    await hrPage.assertUploadListTabDisabled();
                    hrPage.assertZeroRuntimeErrors();
                } finally {
                    hrPage.stopRuntimeGuard();
                }
            }
        );

        test('[HR-ADDRTAB-003] Company with orders and 2 saved addresses (D3) shows "Обрати збережену" first and selected', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsHrWebEnv();
            const hrPage = new HrOrderAddressPage(page, env.businessWebUrl);
            await hrPage.mockDatasetRoutes(ORDER_ADDRESS_DATASETS.D3);
            hrPage.startRuntimeGuard();
            try {
                await hrPage.loginWithPhoneOtp(env.hrPhone, env.hrOtp);
                const addresses = await hrPage.openCreateOrderAndCaptureAddresses();
                expect(addresses.count).toBe(2);
                await hrPage.assertFirstAndSelectedTab(ADDRESS_TAB_LABELS.SELECT_SAVED);
                await hrPage.assertStep4TextContains('Збережені локації');
                await hrPage.assertUploadListTabDisabled();
                hrPage.assertZeroRuntimeErrors();
            } finally {
                hrPage.stopRuntimeGuard();
            }
        });

        test(
            '[HR-ADDRTAB-004] Boundary: company with archive orders but 0 addresses (D4) defaults to "Ввести нову"',
            { tag: ['@boundary'] },
            async ({ page }) => {
                test.setTimeout(90_000);
                const env = requireDsHrWebEnv();
                const hrPage = new HrOrderAddressPage(page, env.businessWebUrl);
                await hrPage.mockDatasetRoutes(ORDER_ADDRESS_DATASETS.D4);
                hrPage.startRuntimeGuard();
                try {
                    await hrPage.loginWithPhoneOtp(env.hrPhone, env.hrOtp);
                    const addresses = await hrPage.openCreateOrderAndCaptureAddresses();
                    expect(addresses.count).toBe(0);
                    await hrPage.assertFirstAndSelectedTab(ADDRESS_TAB_LABELS.ENTER_NEW);
                    await hrPage.switchAddressTabAndVerifySelected(ADDRESS_TAB_LABELS.SELECT_SAVED);
                    hrPage.assertZeroRuntimeErrors();
                } finally {
                    hrPage.stopRuntimeGuard();
                }
            }
        );

        test(
            '[HR-ADDRTAB-005] Boundary: company with 0 orders but 1 saved address (D5) shows "Обрати збережену" first and selected',
            { tag: ['@boundary'] },
            async ({ page }) => {
                test.setTimeout(90_000);
                const env = requireDsHrWebEnv();
                const hrPage = new HrOrderAddressPage(page, env.businessWebUrl);
                await hrPage.mockDatasetRoutes(ORDER_ADDRESS_DATASETS.D5);
                hrPage.startRuntimeGuard();
                try {
                    await hrPage.loginWithPhoneOtp(env.hrPhone, env.hrOtp);
                    const addresses = await hrPage.openCreateOrderAndCaptureAddresses();
                    expect(addresses.count).toBe(1);
                    await hrPage.assertFirstAndSelectedTab(ADDRESS_TAB_LABELS.SELECT_SAVED);
                    await hrPage.assertStep4TextContains('Збережені локації');
                    hrPage.assertZeroRuntimeErrors();
                } finally {
                    hrPage.stopRuntimeGuard();
                }
            }
        );

        test('[HR-ADDRTAB-006] Manual switching between "Обрати збережену" and "Ввести нову" updates active tab cleanly', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsHrWebEnv();
            const hrPage = new HrOrderAddressPage(page, env.businessWebUrl);
            await hrPage.mockDatasetRoutes(ORDER_ADDRESS_DATASETS.D3);
            hrPage.startRuntimeGuard();
            try {
                await hrPage.loginWithPhoneOtp(env.hrPhone, env.hrOtp);
                const addresses = await hrPage.openCreateOrderAndCaptureAddresses();
                expect(addresses.results).toHaveLength(2);
                await hrPage.assertFirstAndSelectedTab(ADDRESS_TAB_LABELS.SELECT_SAVED);
                await hrPage.switchAddressTabAndVerifySelected(ADDRESS_TAB_LABELS.ENTER_NEW);
                await hrPage.switchAddressTabAndVerifySelected(ADDRESS_TAB_LABELS.SELECT_SAVED);
                hrPage.assertZeroRuntimeErrors();
            } finally {
                hrPage.stopRuntimeGuard();
            }
        });
    }
);
