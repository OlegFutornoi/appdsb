import { expect } from '@playwright/test';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { FeedFiltersApi } from '@shared/api/ds/feedFiltersApi.js';
import { feedOpenOrdersPageSchema } from '@shared/api/ds/schemas/feedFilters.schema.js';
import { type FeedSecurityFuzzCase } from '@shared/helpers/feedFiltersCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

export function assertOpenOrdersNegativeResponse(
    status: number,
    rawData: unknown,
    expectEmpty: boolean,
    label: string
): void {
    expect(status, `${label} returned HTTP ${status}`).toBe(200);
    assertNoServerInfoLeak(rawData);
    const parsed = assertSchema(feedOpenOrdersPageSchema, rawData, label);
    if (expectEmpty) {
        expect(parsed.count, `${label} must return count=0`).toBe(0);
        expect(parsed.results).toEqual([]);
    }
}

export async function runSecurityFuzzProbe(feedApi: FeedFiltersApi, fuzz: FeedSecurityFuzzCase): Promise<void> {
    const query = fuzz.param === 'tags' ? { tags: fuzz.payload, limit: 20 } : { brands: [fuzz.payload], limit: 20 };
    const res = await feedApi.probeOpenOrdersRaw(query);
    expect([200, 400, 422], `[${fuzz.id}] ${fuzz.description} must return 200 or 400/422 (never 5xx)`).toContain(
        res.status
    );
    assertNoServerInfoLeak(res.data);
    if (res.status === 200) {
        const parsed = assertSchema(feedOpenOrdersPageSchema, res.data, `security:${fuzz.id}`);
        expect(
            parsed.results,
            `[${fuzz.id}] ${fuzz.description}: security fuzz payload must never match orders`
        ).toHaveLength(0);
    }
}

function createSuite1() {
    const feedApi = new FeedFiltersApi();
    return { feedApi };
}

export const suite1 = createSuite1();

function createSuite2() {
    const feedApi = new FeedFiltersApi();
    return { feedApi };
}

export const suite2 = createSuite2();
