import { expect } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { FeedFiltersApi } from '@shared/api/ds/feedFiltersApi.js';
import type { FeedOpenOrderItem } from '@shared/api/ds/schemas/feedFilters.schema.js';
import { toKyivCalendarDateFromIso } from '@shared/helpers/feedCalendarCases.js';

export function requireContractorCredentials(): { phone: string; otp: string } {
    const env = getEnv();
    const phone = env.DS_CONTRACTOR_1_PHONE ?? env.DS_CONTRACTOR_PHONE;
    const otp = env.DS_CONTRACTOR_1_OTP ?? env.DS_CONTRACTOR_OTP;
    return {
        phone: requireDefined(
            phone,
            `Missing DS_CONTRACTOR_1_PHONE / DS_CONTRACTOR_PHONE for TEST_ENV=${env.TEST_ENV}`
        ),
        otp: requireDefined(otp, `Missing DS_CONTRACTOR_1_OTP / DS_CONTRACTOR_OTP for TEST_ENV=${env.TEST_ENV}`),
    };
}

export function assertAllOrdersMatchShiftDate(
    results: readonly FeedOpenOrderItem[],
    expectedKyivDate: string,
    label: string
): void {
    for (const order of results) {
        if (typeof order.date_start !== 'string') {
            throw new Error(`${label}: order ${order.id} missing string date_start`);
        }
        expect(
            toKyivCalendarDateFromIso(order.date_start),
            `${label}: order ${order.id} date_start "${order.date_start}" must land on Kyiv date ${expectedKyivDate}`
        ).toBe(expectedKyivDate);
    }
}

export function assertCombinedFilterPrecision(
    results: readonly FeedOpenOrderItem[],
    expected: {
        orderId: string;
        excludedOrderIds: readonly string[];
        shiftDate: string;
        tagCode: string;
        brandName: string;
        categoryId: string;
        city: string;
        queryWord: string;
    },
    context: string
): void {
    expect(results.length, `[Recall] ${context}: expected at least 1 matching order`).toBeGreaterThan(0);
    expect(
        results.some((o) => o.id === expected.orderId),
        `[Recall] ${context}: expected seeded order ${expected.orderId}`
    ).toBe(true);

    for (const excludedId of expected.excludedOrderIds) {
        expect(
            results.some((o) => o.id === excludedId),
            `[Exclusion] ${context}: non-matching order ${excludedId} must not be returned`
        ).toBe(false);
    }

    const normalizedQuery = expected.queryWord.toLowerCase();
    const allMatch = results.every((order) => {
        const matchesDate =
            typeof order.date_start === 'string' && toKyivCalendarDateFromIso(order.date_start) === expected.shiftDate;
        const matchesTag = order.feed_tags.some((t) => t.code === expected.tagCode);
        const matchesBrand = order.client.name === expected.brandName;
        const matchesCategory = Boolean(order.categories?.some((c) => c.id === expected.categoryId));
        const matchesCity = order.address_dict?.city === expected.city;
        const matchesQuery =
            order.name.toLowerCase().includes(normalizedQuery) ||
            Boolean(order.categories?.some((c) => c.name.toLowerCase().includes(normalizedQuery)));
        return matchesDate && matchesTag && matchesBrand && matchesCategory && matchesCity && matchesQuery;
    });

    expect(allMatch, `[Precision] ${context}: every returned row must satisfy all AND filter criteria`).toBe(true);
}

function createOpenFeed() {
    const feedApi = new FeedFiltersApi();

    const authApi = new ToworkAuthApi();
    return { authApi, feedApi };
}

export const openFeed = createOpenFeed();

function createSeededFeed() {
    const ordersApi = new OrdersApi();

    const contractorsApi = new ContractorsApi();
    return { contractorsApi, ordersApi };
}

export const seededFeed = createSeededFeed();

function createAuthenticatedFeed() {
    const ordersApi = new OrdersApi();

    const contractorsApi = new ContractorsApi();
    return { contractorsApi, ordersApi };
}

export const authenticatedFeed = createAuthenticatedFeed();
