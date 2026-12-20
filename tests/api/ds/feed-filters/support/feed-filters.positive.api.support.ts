import { expect } from '@playwright/test';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { FeedFiltersApi } from '@shared/api/ds/feedFiltersApi.js';
import type {
    ExperienceRequirementItem,
    FeedFilterBrand,
    FeedOpenOrderItem,
    FeedOpenOrdersPage,
    KeyRequirementItem,
    OrderAdvantageItem,
} from '@shared/api/ds/schemas/feedFilters.schema.js';
import { type CanonicalFeedTagSpec } from '@shared/helpers/feedFiltersCases.js';

export function assertTagRecallAndPrecision(
    results: FeedOpenOrderItem[],
    expectedOrderId: string,
    requiredTagCodes: readonly string[],
    context: string
): void {
    const matched = results.find((o) => o.id === expectedOrderId);
    expect(matched, `[Recall] ${context}: expected order ${expectedOrderId} in filtered results`).toBeDefined();
    for (const code of requiredTagCodes) {
        expect(
            matched?.feed_tags.some((t) => t.code === code),
            `[Recall] ${context}: order ${expectedOrderId} feed_tags must include "${code}"`
        ).toBe(true);
    }

    const precisionViolations = results.filter(
        (order) => !requiredTagCodes.every((code) => order.feed_tags.some((t) => t.code === code))
    );
    expect(
        precisionViolations.map((o) => `${o.id} (feed_tags=${JSON.stringify(o.feed_tags.map((t) => t.code))})`),
        `[Precision] ${context}: every returned order must carry all requested tags [${requiredTagCodes.join(', ')}]`
    ).toEqual([]);
}

export function assertBrandPrecision(
    results: FeedOpenOrderItem[],
    allowedBrandNames: readonly string[],
    context: string
): void {
    const allowed = new Set(allowedBrandNames);
    const mismatches = results.filter((o) => !allowed.has(o.client.name));
    expect(
        mismatches.map((o) => `${o.id} (client="${o.client.name}")`),
        `[Precision] ${context}: every returned order must belong to one of [${allowedBrandNames.join(', ')}]`
    ).toEqual([]);
}

export function assertBrandsParityWithCatalog(brands: FeedFilterBrand[], openCatalog: FeedOpenOrdersPage): void {
    const catalogBrands = new Set(openCatalog.results.map((o) => o.client.name));
    for (const brand of brands) {
        expect(brand.name.trim().length).toBeGreaterThan(0);
        if (brand.logo !== null) {
            expect(brand.logo).toMatch(/^https?:\/\//);
        }
        if (openCatalog.count <= 100) {
            expect(
                catalogBrands.has(brand.name),
                `Brand "${brand.name}" from feed-filters should have at least one active open order`
            ).toBe(true);
        }
    }
}

export function buildPayloadForAllAvailableTags(
    availableTags: readonly CanonicalFeedTagSpec[],
    advantages: OrderAdvantageItem[],
    keyReqs: KeyRequirementItem[],
    expReqs: ExperienceRequirementItem[]
): { order_advantages: string[]; key_requirements: string[]; experience_requirements2?: string } {
    const advByTitle = new Map(advantages.map((a) => [a.title, a.id]));
    const keyReqByTitle = new Map(keyReqs.map((k) => [k.title, k.id]));
    const expByTitle = new Map(expReqs.map((e) => [e.title, e.id]));

    const allAdvantageIds: string[] = [];
    const allKeyReqIds: string[] = [];
    let expId: string | undefined;

    for (const tagSpec of availableTags) {
        if (tagSpec.sourceDictionary === 'order_advantages' && tagSpec.dictionaryTitle) {
            const id = advByTitle.get(tagSpec.dictionaryTitle);
            expect(id, `Missing order_advantages UUID for "${tagSpec.dictionaryTitle}"`).toBeTruthy();
            allAdvantageIds.push(id as string);
        } else if (tagSpec.sourceDictionary === 'key_requirements' && tagSpec.dictionaryTitle) {
            const id = keyReqByTitle.get(tagSpec.dictionaryTitle);
            expect(id, `Missing key_requirements UUID for "${tagSpec.dictionaryTitle}"`).toBeTruthy();
            allKeyReqIds.push(id as string);
        } else if (tagSpec.sourceDictionary === 'experience_requirements2' && tagSpec.dictionaryTitle) {
            const id = expByTitle.get(tagSpec.dictionaryTitle);
            expect(id, `Missing expirience-requirements UUID for "${tagSpec.dictionaryTitle}"`).toBeTruthy();
            expId = id;
        }
    }

    return {
        order_advantages: allAdvantageIds,
        key_requirements: allKeyReqIds,
        experience_requirements2: expId,
    };
}

export async function verifyMultiBrandUnionIfAvailable(
    feedApi: FeedFiltersApi,
    brands: FeedFilterBrand[]
): Promise<void> {
    if (brands.length < 2) return;
    const brandA = brands[0].name;
    const brandB = brands[1].name;
    const [pageA, pageB, pageUnion] = await Promise.all([
        feedApi.listOpenOrders({ brands: [brandA], limit: 100 }),
        feedApi.listOpenOrders({ brands: [brandB], limit: 100 }),
        feedApi.listOpenOrders({ brands: [brandA, brandB], limit: 100 }),
    ]);
    assertBrandPrecision(pageA.results, [brandA], `brand=${brandA}`);
    assertBrandPrecision(pageB.results, [brandB], `brand=${brandB}`);
    assertBrandPrecision(pageUnion.results, [brandA, brandB], `brand=${brandA}&brand=${brandB}`);
    expect(pageUnion.count).toBe(pageA.count + pageB.count);
}

function createReadOnlyFilters() {
    const feedApi = new FeedFiltersApi();
    return { feedApi };
}

export const readOnlyFilters = createReadOnlyFilters();

function createMutatingFilters() {
    const feedApi = new FeedFiltersApi();

    const ordersApi = new OrdersApi();

    const contractorsApi = new ContractorsApi();
    return { feedApi, contractorsApi, ordersApi };
}

export const mutatingFilters = createMutatingFilters();
