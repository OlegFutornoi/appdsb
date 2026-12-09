import { expect, test } from '@playwright/test';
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
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    AVAILABLE_FEED_TAGS,
    CANONICAL_FEED_TAGS,
    REQUIRED_HR_STEP2_ADVANTAGE_TITLES,
    REQUIRED_HR_STEP3_EXPERIENCE_TITLES,
    REQUIRED_HR_STEP3_KEY_REQUIREMENT_TITLES,
    type CanonicalFeedTagSpec,
} from '@shared/helpers/feedFiltersCases.js';

function assertTagRecallAndPrecision(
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

function assertBrandPrecision(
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

function assertBrandsParityWithCatalog(brands: FeedFilterBrand[], openCatalog: FeedOpenOrdersPage): void {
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

function buildPayloadForAllAvailableTags(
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

async function verifyMultiBrandUnionIfAvailable(feedApi: FeedFiltersApi, brands: FeedFilterBrand[]): Promise<void> {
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

test.describe(
    'DS Feed Quick Filters API (Positive — Read-Only) — https://redmine.eco-n-tech.co.uk/issues/23553',
    {
        tag: [
            '@ds_api', // product
            '@prod_safe', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        const feedApi = new FeedFiltersApi();

        test(
            '[API-FEEDFILTER-001] GET /v2/orders/order/feed-filters/ returns canonical 8 tags in exact order and live brands',
            { tag: ['@smoke'] },
            async () => {
                const [filters, openCatalog] = await Promise.all([
                    feedApi.getFeedFilters(),
                    feedApi.listOpenOrders({ limit: 100 }),
                ]);

                expect(
                    filters.tags.map((t) => ({ code: t.code, title: t.title, is_available: t.is_available })),
                    'GET /v2/orders/order/feed-filters/ must return the exact 8 canonical tags in order'
                ).toEqual(
                    CANONICAL_FEED_TAGS.map((t) => ({
                        code: t.code,
                        title: t.title,
                        is_available: t.isAvailable,
                    }))
                );

                assertBrandsParityWithCatalog(filters.brands, openCatalog);
            }
        );

        test('[API-FEEDFILTER-002] HR order dictionaries contain all required #23553 criteria chips', async () => {
            const [advantages, keyReqs, expReqs] = await Promise.all([
                feedApi.listOrderAdvantages('crm'),
                feedApi.listKeyRequirements('crm'),
                feedApi.listExperienceRequirements('crm'),
            ]);

            const advTitles = new Set(advantages.map((a) => a.title));
            for (const title of REQUIRED_HR_STEP2_ADVANTAGE_TITLES) {
                expect(
                    advTitles.has(title),
                    `GET /v1/orders/order-advantages/ missing required #23553 chip "${title}"`
                ).toBe(true);
            }

            const visibleKeyReqTitles = new Set(keyReqs.filter((k) => k.is_visible !== false).map((k) => k.title));
            for (const title of REQUIRED_HR_STEP3_KEY_REQUIREMENT_TITLES) {
                expect(
                    visibleKeyReqTitles.has(title),
                    `GET /v1/orders/key-requirements/ missing required visible #23553 chip "${title}"`
                ).toBe(true);
            }

            const expTitles = new Set(expReqs.map((e) => e.title));
            for (const title of REQUIRED_HR_STEP3_EXPERIENCE_TITLES) {
                expect(
                    expTitles.has(title),
                    `GET /v1/orders/expirience-requirements/ missing required #23553 option "${title}"`
                ).toBe(true);
            }
        });
    }
);

test.describe(
    'DS Feed Quick Filters API (Positive — Mutating) — https://redmine.eco-n-tech.co.uk/issues/23553',
    {
        tag: [
            '@ds_api', // product
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        const feedApi = new FeedFiltersApi();
        const ordersApi = new OrdersApi();
        const contractorsApi = new ContractorsApi();
        let cleanup: CleanupRegistry;

        test.beforeEach(() => {
            cleanup = new CleanupRegistry();
        });

        test.afterEach(async () => {
            await cleanup.runAll();
        });

        test('[API-FEEDFILTER-003] All 7 available feed tags filter active orders with full recall, precision, and feed_tags echo', async () => {
            test.setTimeout(120_000);

            const [advantages, keyReqs, expReqs, leafCategories] = await Promise.all([
                feedApi.listOrderAdvantages('crm'),
                feedApi.listKeyRequirements('crm'),
                feedApi.listExperienceRequirements('crm'),
                contractorsApi.getLeafCategories(),
            ]);
            expect(leafCategories.length).toBeGreaterThan(0);
            const category = leafCategories[0];

            const allTagsPayload = buildPayloadForAllAvailableTags(AVAILABLE_FEED_TAGS, advantages, keyReqs, expReqs);

            const taggedOrder = await ordersApi.createVacancyAsHr({
                categoryId: category.id,
                categoryName: category.name,
                testId: `FEEDFILTER-003-ALL-${Date.now()}`,
                extraPayloadFields: allTagsPayload,
            });
            cleanup.register(`cleanup tagged order ${taggedOrder.order.id}`, async () => {
                await ordersApi.cleanupOrderAsCrm(taggedOrder.order.id);
            });
            await ordersApi.changeOrderStatusAsCrm(taggedOrder.order.id, 'active');

            const plainOrder = await ordersApi.createVacancyAsHr({
                categoryId: category.id,
                categoryName: category.name,
                testId: `FEEDFILTER-003-PLAIN-${Date.now()}`,
                extraPayloadFields: {
                    order_advantages: [],
                    key_requirements: [],
                    experience_requirements2: null,
                },
            });
            cleanup.register(`cleanup plain order ${plainOrder.order.id}`, async () => {
                await ordersApi.cleanupOrderAsCrm(plainOrder.order.id);
            });
            await ordersApi.changeOrderStatusAsCrm(plainOrder.order.id, 'active');

            for (const tagSpec of AVAILABLE_FEED_TAGS) {
                const page = await feedApi.listOpenOrders({ tags: [tagSpec.code], limit: 100 });
                assertTagRecallAndPrecision(page.results, taggedOrder.order.id, [tagSpec.code], `tag=${tagSpec.code}`);
                expect(
                    page.results.some((o) => o.id === plainOrder.order.id),
                    `Plain order ${plainOrder.order.id} without criteria must NOT match ?tags=${tagSpec.code}`
                ).toBe(false);
            }
        });

        test('[API-FEEDFILTER-004] Multi-tag AND intersection, multi-brand OR union, and combined filters work together', async () => {
            test.setTimeout(120_000);

            const [advantages, leafCategories, hrProfile] = await Promise.all([
                feedApi.listOrderAdvantages('crm'),
                contractorsApi.getLeafCategories(),
                ordersApi.getHrProfile(),
            ]);
            const category = leafCategories[0];
            const housingId = advantages.find((a) => a.title === 'З проживанням')?.id;
            const nightShiftId = advantages.find((a) => a.title === 'Нічні зміни')?.id;
            expect(housingId, 'Missing "З проживанням" UUID').toBeTruthy();
            expect(nightShiftId, 'Missing "Нічні зміни" UUID').toBeTruthy();

            const uniqueCity = 'Київ';
            const bothOrder = await ordersApi.createVacancyAsHr({
                categoryId: category.id,
                categoryName: category.name,
                city: uniqueCity,
                testId: `FEEDFILTER-004-BOTH-${Date.now()}`,
                extraPayloadFields: { order_advantages: [housingId, nightShiftId] },
            });
            cleanup.register(`cleanup bothOrder ${bothOrder.order.id}`, async () => {
                await ordersApi.cleanupOrderAsCrm(bothOrder.order.id);
            });
            await ordersApi.changeOrderStatusAsCrm(bothOrder.order.id, 'active');

            const housingOnlyOrder = await ordersApi.createVacancyAsHr({
                categoryId: category.id,
                categoryName: category.name,
                city: uniqueCity,
                testId: `FEEDFILTER-004-HOUSING-${Date.now()}`,
                extraPayloadFields: { order_advantages: [housingId] },
            });
            cleanup.register(`cleanup housingOnlyOrder ${housingOnlyOrder.order.id}`, async () => {
                await ordersApi.cleanupOrderAsCrm(housingOnlyOrder.order.id);
            });
            await ordersApi.changeOrderStatusAsCrm(housingOnlyOrder.order.id, 'active');

            const andPage = await feedApi.listOpenOrders({ tags: ['housing', 'night_shift'], limit: 100 });
            assertTagRecallAndPrecision(
                andPage.results,
                bothOrder.order.id,
                ['housing', 'night_shift'],
                'tags=housing,night_shift'
            );
            expect(
                andPage.results.some((o) => o.id === housingOnlyOrder.order.id),
                'Order with only "housing" must NOT appear when filtering by tags=housing,night_shift'
            ).toBe(false);

            const hrCompanyName = hrProfile.company.name;
            expect(hrCompanyName, 'HR company name must be present').toBeTruthy();
            const combinedPage = await feedApi.listOpenOrders({
                tags: ['housing', 'night_shift'],
                brands: [hrCompanyName as string],
                city: uniqueCity,
                category: category.id,
                limit: 100,
            });
            assertTagRecallAndPrecision(
                combinedPage.results,
                bothOrder.order.id,
                ['housing', 'night_shift'],
                'combined tags+brand+city+category'
            );
            assertBrandPrecision(combinedPage.results, [hrCompanyName as string], 'combined brand filter');

            const liveFilters = await feedApi.getFeedFilters();
            expect(
                liveFilters.brands.some((b) => b.name === hrCompanyName),
                `Active HR company "${hrCompanyName}" must appear in GET /v2/orders/order/feed-filters/ brands`
            ).toBe(true);
            await verifyMultiBrandUnionIfAvailable(feedApi, liveFilters.brands);
        });

        test('[API-FEEDFILTER-005] Combined tag + q text search narrows feed results accurately', async () => {
            test.setTimeout(90_000);

            const [keyReqs, leafCategories] = await Promise.all([
                feedApi.listKeyRequirements('crm'),
                contractorsApi.getLeafCategories(),
            ]);
            const category = leafCategories[0];
            const ownCarId = keyReqs.find((k) => k.title === 'Своє авто')?.id;
            expect(ownCarId, 'Missing "Своє авто" UUID').toBeTruthy();

            const created = await ordersApi.createVacancyAsHr({
                categoryId: category.id,
                categoryName: category.name,
                testId: `FEEDFILTER-005-CAR-${Date.now()}`,
                extraPayloadFields: { key_requirements: [ownCarId] },
            });
            cleanup.register(`cleanup ownCar order ${created.order.id}`, async () => {
                await ordersApi.cleanupOrderAsCrm(created.order.id);
            });
            await ordersApi.changeOrderStatusAsCrm(created.order.id, 'active');

            const queryWord = category.name.trim().split(/\s+/)[0];
            const page = await feedApi.listOpenOrders({
                tags: ['own_car'],
                q: queryWord,
                limit: 100,
            });
            assertTagRecallAndPrecision(page.results, created.order.id, ['own_car'], `tags=own_car&q=${queryWord}`);

            const emptyPage = await feedApi.listOpenOrders({
                tags: ['own_car'],
                q: '__NO_SUCH_SPECIALIZATION_23553__',
                limit: 100,
            });
            expect(emptyPage.count).toBe(0);
            expect(emptyPage.results).toEqual([]);
        });
    }
);
