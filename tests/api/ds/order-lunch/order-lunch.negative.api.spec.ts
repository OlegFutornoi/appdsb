import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { orderLunchFieldsSchema, requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { getKyivDateOffset } from '@shared/helpers/feedCalendarCases.js';
import {
    buildBaseExternalOrderPayload,
    LUNCH_DURATION_INVALID_BVA_CASES,
    LUNCH_MASS_ASSIGNMENT_CASES,
    LUNCH_PAID_INVALID_BVA_CASES,
    LUNCH_SECURITY_FUZZ_CASES,
    NON_EXISTENT_LUNCH_ORDER_ID,
} from '@shared/helpers/orderLunchCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';
import {
    registerSafetyNetOrderCleanup,
    verifyLunchMassAssignmentIgnoredOrRejected,
    resolveTestCategory,
} from '@tests/api/ds/order-lunch/support/order-lunch.negative.api.support.js';

test.describe('DS Order Paid Lunch API (Negative, BVA & Security) — https://redmine.eco-n-tech.co.uk/issues/23601 https://redmine.eco-n-tech.co.uk/issues/23602', () => {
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
            test('[API-LUNCH-008] PATCH rejects invalid lunch fields and preserves the stored order', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();
                const contractorsApi = new ContractorsApi();
                try {
                    const category = await resolveTestCategory(contractorsApi);
                    const { order } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: `API-LUNCH-008-${Date.now()}`,
                        explicitSchedule: { dateStr: getKyivDateOffset(2), startTime: '10:00', endTime: '14:00' },
                        extraPayloadFields: { is_lunch_paid: true, lunch_duration: 30 },
                    });
                    cleanup.register(`cleanup lunch order ${order.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(order.id);
                    });

                    const below = await ordersApi.patchExternalOrderRaw(order.id, { lunch_duration: -1 }, 'agent');
                    assertNoServerInfoLeak(below.data);
                    expect(below.status).toBe(400);
                    expect(below.data).toHaveProperty('lunch_duration');
                    const belowDetail = await ordersApi.getOrderAsHr(order.id);
                    expect(belowDetail.is_lunch_paid).toBe(true);
                    expect(belowDetail.lunch_duration).toBe(30);

                    const above = await ordersApi.patchExternalOrderRaw(order.id, { lunch_duration: 32768 }, 'agent');
                    assertNoServerInfoLeak(above.data);
                    expect(above.status).toBe(400);
                    expect(above.data).toHaveProperty('lunch_duration');
                    const aboveDetail = await ordersApi.getOrderAsHr(order.id);
                    expect(aboveDetail.is_lunch_paid).toBe(true);
                    expect(aboveDetail.lunch_duration).toBe(30);

                    const large = await ordersApi.patchExternalOrderRaw(order.id, { lunch_duration: 999999 }, 'agent');
                    assertNoServerInfoLeak(large.data);
                    expect(large.status).toBe(400);
                    expect(large.data).toHaveProperty('lunch_duration');
                    const largeDetail = await ordersApi.getOrderAsHr(order.id);
                    expect(largeDetail.is_lunch_paid).toBe(true);
                    expect(largeDetail.lunch_duration).toBe(30);

                    const invalidDuration = await ordersApi.patchExternalOrderRaw(
                        order.id,
                        { lunch_duration: 'abc' },
                        'agent'
                    );
                    assertNoServerInfoLeak(invalidDuration.data);
                    expect(invalidDuration.status).toBe(400);
                    expect(invalidDuration.data).toHaveProperty('lunch_duration');
                    const invalidDurationDetail = await ordersApi.getOrderAsHr(order.id);
                    expect(invalidDurationDetail.is_lunch_paid).toBe(true);
                    expect(invalidDurationDetail.lunch_duration).toBe(30);

                    const invalidPaid = await ordersApi.patchExternalOrderRaw(
                        order.id,
                        { is_lunch_paid: 'notabool' },
                        'agent'
                    );
                    assertNoServerInfoLeak(invalidPaid.data);
                    expect(invalidPaid.status).toBe(400);
                    expect(invalidPaid.data).toHaveProperty('is_lunch_paid');
                    const invalidPaidDetail = await ordersApi.getOrderAsHr(order.id);
                    expect(invalidPaidDetail.is_lunch_paid).toBe(true);
                    expect(invalidPaidDetail.lunch_duration).toBe(30);
                } finally {
                    await cleanup.runAll();
                }
            });

            test('[API-LUNCH-010] POST /v1/orders/external/ enforces BVA on lunch_duration and is_lunch_paid with zero 5xx leaks', async () => {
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

                    const allBvaCases = [...LUNCH_DURATION_INVALID_BVA_CASES, ...LUNCH_PAID_INVALID_BVA_CASES];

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
                        extraFields: { is_lunch_paid: true, lunch_duration: 30 },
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
                        { is_lunch_paid: true, lunch_duration: 45 },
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
                    expect(afterBfla).not.toHaveProperty('lunch_rate');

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

            test('[API-LUNCH-014] OWASP API8 (Injection & XSS): SQLi and XSS payloads in lunch_duration return 400 with zero server info leaks', async () => {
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
