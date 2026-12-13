import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { orderLunchFieldsSchema, requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { getKyivDateOffset } from '@shared/helpers/feedCalendarCases.js';
import {
    assertDecimalEquals,
    buildBaseExternalOrderPayload,
    extractCreatedOrderId,
    LUNCH_DURATION_INVALID_BVA_CASES,
    LUNCH_MASS_ASSIGNMENT_CASES,
    LUNCH_PAID_INVALID_BVA_CASES,
    LUNCH_PAID_MISSING_RATE_CASES,
    LUNCH_RATE_STRICT_INVALID_BVA_CASES,
    LUNCH_SECURITY_FUZZ_CASES,
    NON_EXISTENT_LUNCH_ORDER_ID,
} from '@shared/helpers/orderLunchCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function registerSafetyNetOrderCleanup(
    ordersApi: OrdersApi,
    status: number,
    data: unknown,
    cleanup: CleanupRegistry,
    label: string
): void {
    if (status !== 200 && status !== 201) return;
    const orderId = extractCreatedOrderId(data);
    if (orderId) {
        cleanup.register(`safety-net cleanup ${label} order ${orderId}`, async () => {
            await ordersApi.cleanupOrderAsCrm(orderId);
        });
    }
}

async function verifyLunchMassAssignmentIgnoredOrRejected(
    ordersApi: OrdersApi,
    resStatus: number,
    resData: unknown,
    cleanup: CleanupRegistry,
    label: string
): Promise<void> {
    registerSafetyNetOrderCleanup(ordersApi, resStatus, resData, cleanup, label);
    assertNoServerInfoLeak(resData);
    expect([200, 201, 400, 422], `Mass assignment "${label}" returned unexpected ${resStatus}`).toContain(resStatus);

    if (resStatus !== 200 && resStatus !== 201) {
        return;
    }
    const createdId = requireDefined(
        extractCreatedOrderId(resData),
        `2xx response for "${label}" must include order id`
    );
    const detail = await ordersApi.getOrderAsHr(createdId);
    expect(detail.status, `Mass assignment "${label}" must NOT bypass moderation`).not.toBe('active');
}

async function resolveTestCategory(contractorsApi: ContractorsApi): Promise<{ id: string; name: string }> {
    const categories = await contractorsApi.getLeafCategories();
    const first = requireDefined(categories[0], 'Expected at least 1 leaf category for order-lunch negative tests');
    return { id: first.id, name: first.name };
}

test.describe('DS Order Paid Lunch API (Negative, BVA & Security) — https://redmine.eco-n-tech.co.uk/issues/23601', () => {
    test.describe(
        'Unauthenticated access probes (OWASP API2)',
        {
            tag: [
                '@ds_api', // product
                '@prod_safe', // safety
                '@regression', // level
                '@security', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-LUNCH-011] Anonymous and malformed JWT POST and PATCH /v1/orders/external/ with lunch fields strictly return 401 without server info leak', async () => {
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();

                try {
                    const minimalPayload = {
                        is_lunch_paid: true,
                        lunch_duration: 30,
                        lunch_rate: '150.00',
                    };

                    const [postAnon, postMalformed, patchAnon, patchMalformed] = await Promise.all([
                        ordersApi.createExternalOrderRaw(minimalPayload, 'none'),
                        ordersApi.createExternalOrderRaw(minimalPayload, { token: 'invalid.jwt.token' }),
                        ordersApi.patchExternalOrderRaw(NON_EXISTENT_LUNCH_ORDER_ID, minimalPayload, 'none'),
                        ordersApi.patchExternalOrderRaw(NON_EXISTENT_LUNCH_ORDER_ID, minimalPayload, {
                            token: 'invalid.jwt.token',
                        }),
                    ]);

                    for (const [label, res] of [
                        ['POST anon', postAnon],
                        ['POST malformed JWT', postMalformed],
                        ['PATCH anon', patchAnon],
                        ['PATCH malformed JWT', patchMalformed],
                    ] as const) {
                        registerSafetyNetOrderCleanup(ordersApi, res.status, res.data, cleanup, label);
                        assertNoServerInfoLeak(res.data);
                        expect(res.status, `${label} must return 401`).toBe(401);
                    }
                } finally {
                    await cleanup.runAll();
                }
            });
        }
    );

    test.describe(
        'Validation, BVA & Security Probes (@mutating)',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@regression', // level
                '@negative', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-LUNCH-008] POST /v1/orders/external/ rejects is_lunch_paid=true when lunch_rate is omitted, null, or empty with 400', async () => {
                test.setTimeout(60_000);
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();
                const contractorsApi = new ContractorsApi();

                try {
                    const [hrProfile, category] = await Promise.all([
                        ordersApi.getHrProfile(),
                        resolveTestCategory(contractorsApi),
                    ]);
                    const schedule = { dateStr: getKyivDateOffset(2), startTime: '10:00', endTime: '14:00' };

                    for (const testCase of LUNCH_PAID_MISSING_RATE_CASES) {
                        const payload = buildBaseExternalOrderPayload({
                            clientId: hrProfile.company.id,
                            categoryId: category.id,
                            categoryName: category.name,
                            testId: `API-LUNCH-008-${Date.now()}`,
                            explicitSchedule: schedule,
                            extraFields: testCase.fields,
                        });
                        const res = await ordersApi.createExternalOrderRaw(payload, 'hr');
                        registerSafetyNetOrderCleanup(ordersApi, res.status, res.data, cleanup, testCase.label);
                        assertNoServerInfoLeak(res.data);
                        expect([400, 422], `${testCase.label} must return 400/422, got ${res.status}`).toContain(
                            res.status
                        );
                    }
                } finally {
                    await cleanup.runAll();
                }
            });

            test('[API-LUNCH-009] PATCH /v1/orders/external/{id}/ rejects paid lunch without lunch_rate (omitted/null/empty), clearing rate while paid, and true->false->true without rate', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();
                const contractorsApi = new ContractorsApi();

                try {
                    const category = await resolveTestCategory(contractorsApi);
                    const runTag = `API-LUNCH-009-${Date.now()}`;
                    const schedule = { dateStr: getKyivDateOffset(2), startTime: '10:00', endTime: '14:00' };

                    // Seed unpaid order D2
                    const { order: unpaidOrder } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: `${runTag}-unpaid`,
                        explicitSchedule: schedule,
                    });
                    cleanup.register(`cleanup unpaid order ${unpaidOrder.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(unpaidOrder.id);
                    });

                    // 1. Toggle false -> true with omitted / null / "" lunch_rate
                    for (const testCase of LUNCH_PAID_MISSING_RATE_CASES) {
                        const res = await ordersApi.patchExternalOrderRaw(unpaidOrder.id, testCase.fields, 'agent');
                        assertNoServerInfoLeak(res.data);
                        expect([400, 422], `PATCH ${testCase.label} must return 400/422, got ${res.status}`).toContain(
                            res.status
                        );
                    }
                    const unchangedUnpaid = assertSchema(
                        orderLunchFieldsSchema,
                        await ordersApi.getOrderAsHr(unpaidOrder.id),
                        'GET unpaid order after rejected PATCHes'
                    );
                    expect(unchangedUnpaid.is_lunch_paid).toBe(false);
                    expect(unchangedUnpaid.lunch_rate).toBeNull();

                    // 2. Seed paid order D4, try nulling lunch_rate while paid -> 400
                    const { order: paidOrder } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: `${runTag}-paid`,
                        explicitSchedule: schedule,
                        extraPayloadFields: {
                            is_lunch_paid: true,
                            lunch_duration: 45,
                            lunch_rate: '160.00',
                        },
                    });
                    cleanup.register(`cleanup paid order ${paidOrder.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(paidOrder.id);
                    });

                    for (const invalidNullRate of [{ lunch_rate: null }, { lunch_rate: '' }]) {
                        const res = await ordersApi.patchExternalOrderRaw(paidOrder.id, invalidNullRate, 'agent');
                        assertNoServerInfoLeak(res.data);
                        expect(
                            [400, 422],
                            `PATCH ${JSON.stringify(invalidNullRate)} on paid order must return 400/422, got ${res.status}`
                        ).toContain(res.status);
                    }
                    const stillPaid = assertSchema(
                        orderLunchFieldsSchema,
                        await ordersApi.getOrderAsHr(paidOrder.id),
                        'GET paid order after rejected rate clear'
                    );
                    expect(stillPaid.is_lunch_paid).toBe(true);
                    assertDecimalEquals(stillPaid.lunch_rate, '160.00', 'paid order rate preserved');

                    // 3. Round-trip sequence: true (with rate) -> false (clears rate) -> true (without rate) => 400
                    const toUnpaidRes = await ordersApi.patchExternalOrderRaw(
                        paidOrder.id,
                        { is_lunch_paid: false },
                        'agent'
                    );
                    expect(toUnpaidRes.status, 'PATCH true->false must succeed').toBe(200);
                    const cleared = assertSchema(
                        orderLunchFieldsSchema,
                        await ordersApi.getOrderAsHr(paidOrder.id),
                        'GET after true->false'
                    );
                    expect(cleared.is_lunch_paid).toBe(false);
                    expect(cleared.lunch_rate).toBeNull();

                    const reEnableWithoutRate = await ordersApi.patchExternalOrderRaw(
                        paidOrder.id,
                        { is_lunch_paid: true },
                        'agent'
                    );
                    assertNoServerInfoLeak(reEnableWithoutRate.data);
                    expect([400, 422], 'Round-trip true->false->true without lunch_rate must return 400/422').toContain(
                        reEnableWithoutRate.status
                    );
                } finally {
                    await cleanup.runAll();
                }
            });
        }
    );

    test.describe(
        'Boundary Value Analysis (BVA)',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@regression', // level
                '@boundary', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-LUNCH-010] POST /v1/orders/external/ enforces BVA on lunch_duration, lunch_rate (strict & business bounds), and is_lunch_paid with zero 5xx leaks', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();
                const contractorsApi = new ContractorsApi();

                try {
                    const [hrProfile, category] = await Promise.all([
                        ordersApi.getHrProfile(),
                        resolveTestCategory(contractorsApi),
                    ]);
                    const schedule = { dateStr: getKyivDateOffset(2), startTime: '10:00', endTime: '14:00' };

                    const allBvaCases = [
                        ...LUNCH_DURATION_INVALID_BVA_CASES,
                        ...LUNCH_RATE_STRICT_INVALID_BVA_CASES,
                        ...LUNCH_PAID_INVALID_BVA_CASES,
                    ];

                    for (const testCase of allBvaCases) {
                        const payload = buildBaseExternalOrderPayload({
                            clientId: hrProfile.company.id,
                            categoryId: category.id,
                            categoryName: category.name,
                            testId: `API-LUNCH-010-${Date.now()}`,
                            explicitSchedule: schedule,
                            extraFields: testCase.fields,
                        });
                        const res = await ordersApi.createExternalOrderRaw(payload, 'hr');
                        registerSafetyNetOrderCleanup(ordersApi, res.status, res.data, cleanup, testCase.label);
                        assertNoServerInfoLeak(res.data);
                        expect([400, 422], `BVA "${testCase.label}" must return 400/422, got ${res.status}`).toContain(
                            res.status
                        );
                    }
                } finally {
                    await cleanup.runAll();
                }
            });
        }
    );

    test.describe(
        'OWASP API Security Probes (BFLA, Missing-Object, Mass Assignment, Injection)',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@regression', // level
                '@security', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-LUNCH-012] OWASP API5 & API1: Contractor JWT gets 403 on POST/PATCH external order with lunch fields; HR PATCH on nil UUID gets 404', async () => {
                test.setTimeout(90_000);
                const env = getEnv();
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();
                const contractorsApi = new ContractorsApi();

                try {
                    const [hrProfile, category, contractorSession] = await Promise.all([
                        ordersApi.getHrProfile(),
                        resolveTestCategory(contractorsApi),
                        contractorsApi.ensureContractorSession(
                            requireDefined(env.DS_CONTRACTOR_1_PHONE, 'Missing DS_CONTRACTOR_1_PHONE'),
                            requireDefined(env.DS_CONTRACTOR_1_OTP, 'Missing DS_CONTRACTOR_1_OTP'),
                            cleanup
                        ),
                    ]);

                    const schedule = { dateStr: getKyivDateOffset(2), startTime: '10:00', endTime: '14:00' };
                    const { order } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: `API-LUNCH-012-${Date.now()}`,
                        explicitSchedule: schedule,
                    });
                    cleanup.register(`cleanup BFLA target order ${order.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(order.id);
                    });

                    const payload = buildBaseExternalOrderPayload({
                        clientId: hrProfile.company.id,
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: `API-LUNCH-012-bfla-${Date.now()}`,
                        explicitSchedule: schedule,
                        extraFields: { is_lunch_paid: true, lunch_duration: 30, lunch_rate: '150.00' },
                    });

                    const contractorPost = await ordersApi.createExternalOrderRaw(payload, {
                        token: contractorSession.token,
                    });
                    registerSafetyNetOrderCleanup(
                        ordersApi,
                        contractorPost.status,
                        contractorPost.data,
                        cleanup,
                        'BFLA POST'
                    );
                    assertNoServerInfoLeak(contractorPost.data);
                    expect(
                        [401, 403],
                        `Contractor POST /v1/orders/external/ must return 401/403, got ${contractorPost.status}`
                    ).toContain(contractorPost.status);

                    const contractorPatch = await ordersApi.patchExternalOrderRaw(
                        order.id,
                        { is_lunch_paid: true, lunch_duration: 45, lunch_rate: '200.00' },
                        { token: contractorSession.token }
                    );
                    assertNoServerInfoLeak(contractorPatch.data);
                    expect(
                        [401, 403],
                        `Contractor PATCH /v1/orders/external/{id}/ must return 401/403, got ${contractorPatch.status}`
                    ).toContain(contractorPatch.status);

                    // Verify target order remained untouched
                    const afterBfla = assertSchema(
                        orderLunchFieldsSchema,
                        await ordersApi.getOrderAsHr(order.id),
                        'GET order after contractor BFLA PATCH'
                    );
                    expect(afterBfla.is_lunch_paid).toBe(false);
                    expect(afterBfla.lunch_rate).toBeNull();

                    // Missing-object guard (nil UUID as CRM Agent)
                    const missingRes = await ordersApi.patchExternalOrderRaw(
                        NON_EXISTENT_LUNCH_ORDER_ID,
                        { is_lunch_paid: false, lunch_duration: 30 },
                        'agent'
                    );
                    assertNoServerInfoLeak(missingRes.data);
                    expect(missingRes.status, 'CRM Agent PATCH on nil UUID must return 404').toBe(404);
                } finally {
                    await cleanup.runAll();
                }
            });

            test('[API-LUNCH-013] OWASP API3 (Mass Assignment): Injecting status=active or privileged flags with paid lunch is rejected or never bypasses moderation', async () => {
                test.setTimeout(60_000);
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();
                const contractorsApi = new ContractorsApi();

                try {
                    const [hrProfile, category] = await Promise.all([
                        ordersApi.getHrProfile(),
                        resolveTestCategory(contractorsApi),
                    ]);
                    const schedule = { dateStr: getKyivDateOffset(2), startTime: '10:00', endTime: '14:00' };

                    for (const testCase of LUNCH_MASS_ASSIGNMENT_CASES) {
                        const payload = buildBaseExternalOrderPayload({
                            clientId: hrProfile.company.id,
                            categoryId: category.id,
                            categoryName: category.name,
                            testId: `API-LUNCH-013-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
                            explicitSchedule: schedule,
                            extraFields: testCase.fields,
                        });
                        const res = await ordersApi.createExternalOrderRaw(payload, 'hr');
                        expect(
                            [200, 201, 400, 422],
                            `Mass assignment "${testCase.label}" returned unexpected ${res.status}`
                        ).toContain(res.status);
                        await verifyLunchMassAssignmentIgnoredOrRejected(
                            ordersApi,
                            res.status,
                            res.data,
                            cleanup,
                            testCase.label
                        );
                    }
                } finally {
                    await cleanup.runAll();
                }
            });

            test('[API-LUNCH-014] OWASP API8 (Injection & XSS): SQLi and XSS payloads in lunch_rate and lunch_duration return 400 with zero server info leaks', async () => {
                test.setTimeout(60_000);
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();
                const contractorsApi = new ContractorsApi();

                try {
                    const [hrProfile, category] = await Promise.all([
                        ordersApi.getHrProfile(),
                        resolveTestCategory(contractorsApi),
                    ]);
                    const schedule = { dateStr: getKyivDateOffset(2), startTime: '10:00', endTime: '14:00' };

                    for (const testCase of LUNCH_SECURITY_FUZZ_CASES) {
                        const payload = buildBaseExternalOrderPayload({
                            clientId: hrProfile.company.id,
                            categoryId: category.id,
                            categoryName: category.name,
                            testId: `API-LUNCH-014-${Date.now()}`,
                            explicitSchedule: schedule,
                            extraFields: testCase.fields,
                        });
                        const res = await ordersApi.createExternalOrderRaw(payload, 'hr');
                        registerSafetyNetOrderCleanup(ordersApi, res.status, res.data, cleanup, testCase.label);
                        assertNoServerInfoLeak(res.data);
                        expect(
                            res.status >= 400 && res.status < 500,
                            `Fuzz "${testCase.label}" must return 4xx, got ${res.status}`
                        ).toBe(true);
                    }
                } finally {
                    await cleanup.runAll();
                }
            });
        }
    );
});
