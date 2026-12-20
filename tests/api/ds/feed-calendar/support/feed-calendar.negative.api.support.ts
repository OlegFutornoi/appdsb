import { expect } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { FeedFiltersApi } from '@shared/api/ds/feedFiltersApi.js';
import { feedOpenOrdersPageSchema, shiftDateErrorSchema } from '@shared/api/ds/schemas/feedFilters.schema.js';
import type { HttpResponse } from '@shared/api/httpClient.js';
import {
    assertNoHrPiiOrQrShiftLeak,
    buildMr677PublicV2Endpoints,
    type FeedCalendarDateBvaCase,
    type FeedCalendarFuzzCase,
} from '@shared/helpers/feedCalendarCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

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

export function assertShiftDateBvaResponse(res: HttpResponse<unknown>, testCase: FeedCalendarDateBvaCase): void {
    const label = `[${testCase.id}] ${testCase.description}`;
    expect(res.status, `${label}: expected HTTP ${testCase.expectedStatus}, got ${res.status}`).toBe(
        testCase.expectedStatus
    );
    assertNoServerInfoLeak(res.data);

    if (testCase.expectedStatus === 400) {
        const parsedError = assertSchema(shiftDateErrorSchema, res.data, label);
        expect(parsedError.shift_date.length, `${label}: expected non-empty shift_date error list`).toBeGreaterThan(0);
        return;
    }

    const parsedPage = assertSchema(feedOpenOrdersPageSchema, res.data, label);
    if (testCase.expectEmpty) {
        expect(parsedPage.count, `${label}: expected count=0`).toBe(0);
        expect(parsedPage.results, `${label}: expected empty results`).toEqual([]);
    }
}

export function assertShiftDateFuzzRejected(res: HttpResponse<unknown>, fuzz: FeedCalendarFuzzCase): void {
    const label = `[${fuzz.id}] ${fuzz.description}`;
    expect(
        fuzz.expectedStatuses,
        `${label}: expected one of [${fuzz.expectedStatuses.join(', ')}], got ${res.status}`
    ).toContain(res.status);
    assertNoServerInfoLeak(res.data);

    if (res.status === 200) {
        const parsed = assertSchema(feedOpenOrdersPageSchema, res.data, `fuzz:${fuzz.id}`);
        expect(parsed.results, `${label}: fuzz payload must never match orders`).toHaveLength(0);
    }
}

export async function resolveSampleOrderId(
    feedApi: FeedFiltersApi,
    ordersApi: OrdersApi,
    label: string
): Promise<string> {
    const openPage = await feedApi.listOpenOrders({ limit: 1 });
    if (openPage.results[0]?.id) {
        return openPage.results[0].id;
    }
    const activeCrmOrders = await ordersApi.listCrmOrders({ limit: 1, status: 'active' });
    return requireDefined(activeCrmOrders[0]?.id, `Expected at least 1 active order for ${label}`);
}

export function extractPagedOrderIds(payload: unknown): string[] {
    if (typeof payload !== 'object' || payload === null || !('results' in payload)) {
        return [];
    }
    const results = (payload as { results?: unknown }).results;
    if (!Array.isArray(results)) {
        return [];
    }
    return results
        .map((item) =>
            typeof item === 'object' && item !== null && 'id' in item ? (item as { id?: unknown }).id : null
        )
        .filter((id): id is string => typeof id === 'string' && id.length > 0);
}

export function getV2ParityTargets(
    orderId: string,
    shiftDate: string
): Array<{ id: string; description: string; targetPath: string }> {
    return buildMr677PublicV2Endpoints(orderId).map((ep) => ({
        id: ep.id,
        description: ep.description,
        targetPath: ep.id === 'v2-open-orders' ? `${ep.path}?shift_date=${shiftDate}&limit=100` : ep.path,
    }));
}

export function assertV2PublicEndpointPayload(
    endpointId: string,
    payload: unknown,
    seededOrderId: string,
    targetPath: string
): void {
    if (endpointId === 'v2-open-orders') {
        const page = assertSchema(feedOpenOrdersPageSchema, payload, endpointId);
        expect(page.results.length, 'Expected non-empty v2 open orders list').toBeGreaterThan(0);
        expect(
            page.results.some((o) => o.id === seededOrderId),
            `Seeded order ${seededOrderId} must be returned by ${targetPath}`
        ).toBe(true);
    } else if (endpointId === 'v2-order-detail') {
        expect(
            typeof payload === 'object' &&
                payload !== null &&
                'id' in payload &&
                (payload as { id?: unknown }).id === seededOrderId,
            `v2 order detail must match seeded order ${seededOrderId}`
        ).toBe(true);
    } else if (endpointId === 'v2-order-shifts') {
        expect(
            Array.isArray(payload) && payload.length > 0,
            `v2 order shifts for ${seededOrderId} must be non-empty`
        ).toBe(true);
    }
    assertNoHrPiiOrQrShiftLeak(payload, endpointId);
}

function createReadOnlyFilters() {
    const feedApi = new FeedFiltersApi();
    return { feedApi };
}

export const readOnlyFilters = createReadOnlyFilters();

function createMutatingFilters() {
    const ordersApi = new OrdersApi();

    const contractorsApi = new ContractorsApi();
    return { contractorsApi, ordersApi };
}

export const mutatingFilters = createMutatingFilters();
