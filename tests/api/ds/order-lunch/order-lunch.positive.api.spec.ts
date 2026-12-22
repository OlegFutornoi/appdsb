import { expect, test } from '@playwright/test';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { orderLunchFieldsSchema, requireDefined } from '@shared/api/common/schemas/order.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertDecimalEquals, LUNCH_DURATION_VALID_BOUNDARIES } from '@shared/helpers/orderLunchCases.js';
import { pollUntil } from '@shared/helpers/polling.js';
import {
    resolveTestCategory,
    buildPinnedSchedule,
} from '@tests/api/ds/order-lunch/support/order-lunch.positive.api.support.js';

test.describe
    .serial('DS Order Paid Lunch API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23601 https://redmine.eco-n-tech.co.uk/issues/23602', () => {
    test.describe(
        'Smoke positive paid lunch flows',
        {
            tag: [
                '@ds_api', // product
                '@mutating', // safety
                '@smoke', // level
                '@positive', // type
                '@orders', // feature
            ],
        },
        () => {
            test('[API-LUNCH-001] POST /v1/orders/external/ defaults is_lunch_paid=false and persists unpaid lunch_duration', async () => {
                test.setTimeout(60_000);
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();
                const contractorsApi = new ContractorsApi();

                try {
                    const category = await resolveTestCategory(contractorsApi);
                    const runTag = `API-LUNCH-001-${Date.now()}`;
                    const schedule = buildPinnedSchedule(2);

                    // 1. Omitted lunch fields -> defaults
                    const { order: defaultOrder } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: `${runTag}-default`,
                        explicitSchedule: schedule,
                    });
                    cleanup.register(`cleanup default order ${defaultOrder.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(defaultOrder.id);
                    });

                    const defaultPost = assertSchema(
                        orderLunchFieldsSchema,
                        defaultOrder,
                        'POST default order lunch fields'
                    );
                    expect(defaultPost.is_lunch_paid).toBe(false);
                    expect(defaultPost.lunch_duration).toBeNull();
                    expect(defaultPost).not.toHaveProperty('lunch_rate');

                    const defaultHrGet = assertSchema(
                        orderLunchFieldsSchema,
                        await ordersApi.getOrderAsHr(defaultOrder.id),
                        'GET HR default order lunch fields'
                    );
                    expect(defaultHrGet.is_lunch_paid).toBe(false);
                    expect(defaultHrGet.lunch_duration).toBeNull();
                    expect(defaultHrGet).not.toHaveProperty('lunch_rate');

                    // 2. Unpaid lunch retains its duration.
                    const { order: unpaidOrder } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: `${runTag}-unpaid-strip`,
                        explicitSchedule: schedule,
                        extraPayloadFields: {
                            is_lunch_paid: false,
                            lunch_duration: 30,
                        },
                    });
                    cleanup.register(`cleanup unpaid-strip order ${unpaidOrder.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(unpaidOrder.id);
                    });

                    const unpaidPost = assertSchema(
                        orderLunchFieldsSchema,
                        unpaidOrder,
                        'POST unpaid+rate order lunch fields'
                    );
                    expect(unpaidPost.is_lunch_paid).toBe(false);
                    expect(unpaidPost.lunch_duration).toBe(30);
                    expect(unpaidPost).not.toHaveProperty('lunch_rate');

                    const unpaidHrGet = assertSchema(
                        orderLunchFieldsSchema,
                        await ordersApi.getOrderAsHr(unpaidOrder.id),
                        'GET HR unpaid+rate order lunch fields'
                    );
                    expect(unpaidHrGet.is_lunch_paid).toBe(false);
                    expect(unpaidHrGet.lunch_duration).toBe(30);
                    expect(unpaidHrGet).not.toHaveProperty('lunch_rate');

                    const unpaidCrmGet = assertSchema(
                        orderLunchFieldsSchema,
                        await ordersApi.getCrmOrderDetail(unpaidOrder.id),
                        'GET CRM unpaid+rate order lunch fields'
                    );
                    expect(unpaidCrmGet.is_lunch_paid).toBe(false);
                    expect(unpaidCrmGet.lunch_duration).toBe(30);
                    expect(unpaidCrmGet).not.toHaveProperty('lunch_rate');
                } finally {
                    await cleanup.runAll();
                }
            });

            test('[API-LUNCH-002] POST /v1/orders/external/ persists paid lunch fields identically across POST, HR detail, CRM detail, and filtered CRM list', async () => {
                test.setTimeout(60_000);
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();
                const contractorsApi = new ContractorsApi();

                try {
                    const category = await resolveTestCategory(contractorsApi);
                    const uniqueToken = `LUNCH002T${Date.now()}`;
                    const schedule = buildPinnedSchedule(2);

                    const { order } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: uniqueToken,
                        explicitSchedule: schedule,
                        extraPayloadFields: {
                            is_lunch_paid: true,
                            lunch_duration: 30,
                        },
                    });
                    cleanup.register(`cleanup paid order ${order.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(order.id);
                    });

                    // 1. POST response
                    const postLunch = assertSchema(orderLunchFieldsSchema, order, 'POST paid order lunch fields');
                    expect(postLunch.is_lunch_paid).toBe(true);
                    expect(postLunch.lunch_duration).toBe(30);
                    expect(postLunch).not.toHaveProperty('lunch_rate');

                    // 2. GET /v1/orders/external/{id}/
                    const hrDetail = assertSchema(
                        orderLunchFieldsSchema,
                        await ordersApi.getOrderAsHr(order.id),
                        'GET HR paid order lunch fields'
                    );
                    expect(hrDetail.is_lunch_paid).toBe(true);
                    expect(hrDetail.lunch_duration).toBe(30);
                    expect(hrDetail).not.toHaveProperty('lunch_rate');

                    // 3. GET /v1/orders/order/{id}/
                    const crmDetail = assertSchema(
                        orderLunchFieldsSchema,
                        await ordersApi.getCrmOrderDetail(order.id),
                        'GET CRM paid order lunch fields'
                    );
                    expect(crmDetail.is_lunch_paid).toBe(true);
                    expect(crmDetail.lunch_duration).toBe(30);
                    expect(crmDetail).not.toHaveProperty('lunch_rate');

                    // 4. GET /v1/orders/order/?search=<name>&status=<status> (Recall + Precision)
                    const crmList = await ordersApi.listCrmOrders({
                        search: category.name,
                        status: order.status,
                        limit: 50,
                    });
                    expect(crmList.length, 'Filtered CRM list must return >= 1 order').toBeGreaterThan(0);
                    for (const item of crmList) {
                        expect(
                            item.status,
                            `Precision guard: every CRM list item must have status=${order.status}`
                        ).toBe(order.status);
                    }
                    const found = crmList.find((item) => item.id === order.id);
                    const matchedItem = requireDefined(found, `Created paid order ${order.id} not found in CRM list`);
                    const listLunch = assertSchema(
                        orderLunchFieldsSchema,
                        matchedItem,
                        'GET CRM list paid order lunch fields'
                    );
                    expect(listLunch.is_lunch_paid).toBe(true);
                    expect(listLunch.lunch_duration).toBe(30);
                    expect(listLunch).not.toHaveProperty('lunch_rate');
                } finally {
                    await cleanup.runAll();
                }
            });

            test('[API-LUNCH-004] PATCH /v1/orders/external/{id}/ persists lunch transitions, partial updates, and clearing across moderation and active statuses', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();
                const contractorsApi = new ContractorsApi();

                try {
                    const category = await resolveTestCategory(contractorsApi);
                    const runTag = `API-LUNCH-004-${Date.now()}`;
                    const schedule = buildPinnedSchedule(2);

                    const { order } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: runTag,
                        explicitSchedule: schedule,
                    });
                    cleanup.register(`cleanup patched order ${order.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(order.id);
                    });

                    const unpaid = await ordersApi.patchExternalOrderRaw(
                        order.id,
                        { is_lunch_paid: false, lunch_duration: 45 },
                        'agent'
                    );
                    expect(unpaid.status).toBe(200);
                    const unpaidResponse = assertSchema(orderLunchFieldsSchema, unpaid.data, 'PATCH unpaid response');
                    expect(unpaidResponse.is_lunch_paid).toBe(false);
                    expect(unpaidResponse.lunch_duration).toBe(45);
                    expect(unpaidResponse).not.toHaveProperty('lunch_rate');
                    expect(unpaidResponse).toHaveProperty('id', order.id);

                    const unpaidDetail = await ordersApi.getOrderAsHr(order.id);
                    expect(unpaidDetail.is_lunch_paid).toBe(false);
                    expect(unpaidDetail.lunch_duration).toBe(45);

                    const paid = await ordersApi.patchExternalOrderRaw(
                        order.id,
                        { is_lunch_paid: true, lunch_duration: 30 },
                        'agent'
                    );
                    expect(paid.status).toBe(200);
                    const paidResponse = assertSchema(orderLunchFieldsSchema, paid.data, 'PATCH paid response');
                    expect(paidResponse.is_lunch_paid).toBe(true);
                    expect(paidResponse.lunch_duration).toBe(30);
                    expect(paidResponse).not.toHaveProperty('lunch_rate');
                    expect(paidResponse).toHaveProperty('id', order.id);

                    const paidDetail = await ordersApi.getOrderAsHr(order.id);
                    expect(paidDetail.is_lunch_paid).toBe(true);
                    expect(paidDetail.lunch_duration).toBe(30);

                    const idempotent = await ordersApi.patchExternalOrderRaw(
                        order.id,
                        { is_lunch_paid: true },
                        'agent'
                    );
                    expect(idempotent.status).toBe(200);
                    const idempotentResponse = assertSchema(
                        orderLunchFieldsSchema,
                        idempotent.data,
                        'PATCH idempotent response'
                    );
                    expect(idempotentResponse.is_lunch_paid).toBe(true);
                    expect(idempotentResponse.lunch_duration).toBe(30);
                    expect(idempotentResponse).not.toHaveProperty('lunch_rate');
                    expect(idempotentResponse).toHaveProperty('id', order.id);

                    const sameDetail = await ordersApi.getOrderAsHr(order.id);
                    expect(sameDetail.is_lunch_paid).toBe(true);
                    expect(sameDetail.lunch_duration).toBe(30);

                    const duration = await ordersApi.patchExternalOrderRaw(order.id, { lunch_duration: 90 }, 'agent');
                    expect(duration.status).toBe(200);
                    const durationResponse = assertSchema(
                        orderLunchFieldsSchema,
                        duration.data,
                        'PATCH duration response'
                    );
                    expect(durationResponse.is_lunch_paid).toBe(true);
                    expect(durationResponse.lunch_duration).toBe(90);
                    expect(durationResponse).not.toHaveProperty('lunch_rate');
                    expect(durationResponse).toHaveProperty('id', order.id);

                    const durationDetail = await ordersApi.getOrderAsHr(order.id);
                    expect(durationDetail.is_lunch_paid).toBe(true);
                    expect(durationDetail.lunch_duration).toBe(90);

                    await ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
                    const toUnpaid = await ordersApi.patchExternalOrderRaw(
                        order.id,
                        { is_lunch_paid: false, lunch_duration: 30 },
                        'agent'
                    );
                    expect(toUnpaid.status).toBe(200);
                    const toUnpaidResponse = assertSchema(
                        orderLunchFieldsSchema,
                        toUnpaid.data,
                        'PATCH toUnpaid response'
                    );
                    expect(toUnpaidResponse.is_lunch_paid).toBe(false);
                    expect(toUnpaidResponse.lunch_duration).toBe(30);
                    expect(toUnpaidResponse).not.toHaveProperty('lunch_rate');
                    expect(toUnpaidResponse).toHaveProperty('id', order.id);

                    const activeDetail = await ordersApi.getCrmOrderDetail(order.id);
                    expect(activeDetail.is_lunch_paid).toBe(false);
                    expect(activeDetail.lunch_duration).toBe(30);

                    const clear = await ordersApi.patchExternalOrderRaw(
                        order.id,
                        { is_lunch_paid: false, lunch_duration: null },
                        'agent'
                    );
                    expect(clear.status).toBe(200);
                    const clearResponse = assertSchema(orderLunchFieldsSchema, clear.data, 'PATCH clear response');
                    expect(clearResponse.is_lunch_paid).toBe(false);
                    expect(clearResponse.lunch_duration).toBeNull();
                    expect(clearResponse).not.toHaveProperty('lunch_rate');
                    expect(clearResponse).toHaveProperty('id', order.id);

                    const cleared = await ordersApi.getOrderAsHr(order.id);
                    expect(cleared.is_lunch_paid).toBe(false);
                    expect(cleared.lunch_duration).toBeNull();
                } finally {
                    await cleanup.runAll();
                }
            });

            test('[API-LUNCH-005] Auto-activation (unpaid active baseline): identical order auto-activates while orders differing only by is_lunch_paid or lunch_duration stay in moderation', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();
                const contractorsApi = new ContractorsApi();

                try {
                    const category = await resolveTestCategory(contractorsApi);
                    // Per-test unique token prevents any cross-test active-baseline collision with API-LUNCH-006
                    const perTestToken = `API-LUNCH-005-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
                    const pinnedSchedule = buildPinnedSchedule(3);

                    // Seed unpaid active baseline D7
                    const { order: baseline } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: perTestToken,
                        explicitSchedule: pinnedSchedule,
                        hourlyRate: '200',
                        extraPayloadFields: {
                            is_lunch_paid: false,
                            lunch_duration: 30,
                        },
                    });
                    cleanup.register(`cleanup unpaid baseline ${baseline.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(baseline.id);
                    });
                    await ordersApi.changeOrderStatusAsCrm(baseline.id, 'active', true);

                    // Control: identical order (same non-lunch fields AND same lunch fields) -> must auto-activate
                    const { order: identicalControl } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: perTestToken,
                        explicitSchedule: pinnedSchedule,
                        hourlyRate: '200',
                        extraPayloadFields: {
                            is_lunch_paid: false,
                            lunch_duration: 30,
                        },
                    });
                    cleanup.register(`cleanup unpaid identical control ${identicalControl.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(identicalControl.id);
                    });

                    const resolvedControl = await pollUntil(
                        async () => {
                            const detail = await ordersApi.getOrderAsHr(identicalControl.id);
                            return detail.status === 'active' ? detail : null;
                        },
                        { timeoutMs: 8_000, intervalMs: 1_000, description: 'identical unpaid order auto-activation' }
                    );
                    expect(
                        resolvedControl.status,
                        'Control order identical to active unpaid baseline must auto-activate'
                    ).toBe('active');

                    // Diff 1: differs ONLY by is_lunch_paid (false -> true) -> must stay moderation
                    const { order: diffPaid } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: perTestToken,
                        explicitSchedule: pinnedSchedule,
                        hourlyRate: '200',
                        extraPayloadFields: {
                            is_lunch_paid: true,
                            lunch_duration: 30,
                        },
                    });
                    cleanup.register(`cleanup diff-paid order ${diffPaid.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(diffPaid.id);
                    });
                    expect(diffPaid.status, 'Order differing only by is_lunch_paid must NOT auto-activate').toBe(
                        'moderation'
                    );
                    expect((await ordersApi.getOrderAsHr(diffPaid.id)).status).toBe('moderation');

                    // Diff 2: differs ONLY by lunch_duration (30 -> 60) -> must stay moderation
                    const { order: diffDuration60 } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: perTestToken,
                        explicitSchedule: pinnedSchedule,
                        hourlyRate: '200',
                        extraPayloadFields: {
                            is_lunch_paid: false,
                            lunch_duration: 60,
                        },
                    });
                    cleanup.register(`cleanup diff-duration-60 order ${diffDuration60.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(diffDuration60.id);
                    });
                    expect(
                        diffDuration60.status,
                        'Order differing only by lunch_duration (30->60) must NOT auto-activate'
                    ).toBe('moderation');
                    expect((await ordersApi.getOrderAsHr(diffDuration60.id)).status).toBe('moderation');

                    // Diff 3: differs ONLY by lunch_duration (30 -> null) -> must stay moderation
                    const { order: diffDurationNull } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: perTestToken,
                        explicitSchedule: pinnedSchedule,
                        hourlyRate: '200',
                        extraPayloadFields: {
                            is_lunch_paid: false,
                            lunch_duration: null,
                        },
                    });
                    cleanup.register(`cleanup diff-duration-null order ${diffDurationNull.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(diffDurationNull.id);
                    });
                    expect(
                        diffDurationNull.status,
                        'Order differing only by lunch_duration (30->null) must NOT auto-activate'
                    ).toBe('moderation');
                    expect((await ordersApi.getOrderAsHr(diffDurationNull.id)).status).toBe('moderation');
                } finally {
                    await cleanup.runAll();
                }
            });
        }
    );

    test.describe(
        'Regression positive paid lunch flows',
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
            test('[API-LUNCH-003] Paid lunch supports null duration, valid duration boundaries (0, 32767), and checks clone behavior', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();
                const contractorsApi = new ContractorsApi();

                try {
                    const category = await resolveTestCategory(contractorsApi);
                    const runTag = `API-LUNCH-003-${Date.now()}`;
                    const schedule = buildPinnedSchedule(2);

                    // 1. Paid lunch with lunch_duration: null
                    const { order: nullDurationOrder } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: `${runTag}-null-dur`,
                        explicitSchedule: schedule,
                        extraPayloadFields: {
                            is_lunch_paid: true,
                            lunch_duration: null,
                        },
                    });
                    cleanup.register(`cleanup null-duration order ${nullDurationOrder.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(nullDurationOrder.id);
                    });

                    const nullDurDetail = assertSchema(
                        orderLunchFieldsSchema,
                        await ordersApi.getOrderAsHr(nullDurationOrder.id),
                        'GET HR null-duration paid order'
                    );
                    expect(nullDurDetail.is_lunch_paid).toBe(true);
                    expect(nullDurDetail.lunch_duration).toBeNull();

                    // 2. Valid boundary durations: 0 and 32767
                    for (const boundaryDuration of LUNCH_DURATION_VALID_BOUNDARIES) {
                        const { order: boundaryOrder } = await ordersApi.createVacancyAsHr({
                            categoryId: category.id,
                            categoryName: category.name,
                            testId: `${runTag}-dur-${boundaryDuration}`,
                            explicitSchedule: schedule,
                            extraPayloadFields: {
                                is_lunch_paid: true,
                                lunch_duration: boundaryDuration,
                            },
                        });
                        cleanup.register(`cleanup boundary-${boundaryDuration} order ${boundaryOrder.id}`, async () => {
                            await ordersApi.cleanupOrderAsCrm(boundaryOrder.id);
                        });

                        const boundaryDetail = assertSchema(
                            orderLunchFieldsSchema,
                            await ordersApi.getOrderAsHr(boundaryOrder.id),
                            `GET HR boundary duration=${boundaryDuration}`
                        );
                        expect(boundaryDetail.is_lunch_paid).toBe(true);
                        expect(boundaryDetail.lunch_duration).toBe(boundaryDuration);
                    }

                    // 3. Clone paid lunch order and verify cloned order lunch fields
                    const { order: sourceForClone } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: `${runTag}-clone-src`,
                        explicitSchedule: schedule,
                        extraPayloadFields: {
                            is_lunch_paid: true,
                            lunch_duration: 45,
                        },
                    });
                    cleanup.register(`cleanup clone source order ${sourceForClone.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(sourceForClone.id);
                    });

                    const cloned = await ordersApi.cloneOrderAsCrm(sourceForClone.id);
                    cleanup.register(`cleanup cloned order ${cloned.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(cloned.id);
                    });

                    const clonedDetail = assertSchema(
                        orderLunchFieldsSchema,
                        await ordersApi.getCrmOrderDetail(cloned.id),
                        'GET CRM cloned paid lunch order'
                    );
                    expect(clonedDetail.is_lunch_paid, 'Cloned order should preserve is_lunch_paid=true').toBe(true);
                    expect(clonedDetail.lunch_duration, 'Cloned order should preserve lunch_duration=45').toBe(45);
                } finally {
                    await cleanup.runAll();
                }
            });

            test('[API-LUNCH-006] Auto-activation (paid active baseline): identical paid order auto-activates while an unpaid order remains in moderation', async () => {
                test.setTimeout(90_000);
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();
                const contractorsApi = new ContractorsApi();

                try {
                    const category = await resolveTestCategory(contractorsApi);
                    // Per-test unique token prevents any cross-test active-baseline collision with API-LUNCH-005
                    const perTestToken = `API-LUNCH-006-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
                    const pinnedSchedule = buildPinnedSchedule(4);

                    // Seed paid active baseline D7
                    const { order: paidBaseline } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: perTestToken,
                        explicitSchedule: pinnedSchedule,
                        hourlyRate: '200',
                        extraPayloadFields: {
                            is_lunch_paid: true,
                            lunch_duration: 30,
                        },
                    });
                    cleanup.register(`cleanup paid baseline ${paidBaseline.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(paidBaseline.id);
                    });
                    await ordersApi.changeOrderStatusAsCrm(paidBaseline.id, 'active', true);

                    // Control: identical paid order -> must auto-activate
                    const { order: identicalPaidControl } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: perTestToken,
                        explicitSchedule: pinnedSchedule,
                        hourlyRate: '200',
                        extraPayloadFields: {
                            is_lunch_paid: true,
                            lunch_duration: 30,
                        },
                    });
                    cleanup.register(`cleanup identical paid control ${identicalPaidControl.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(identicalPaidControl.id);
                    });

                    const resolvedControl = await pollUntil(
                        async () => {
                            const detail = await ordersApi.getOrderAsHr(identicalPaidControl.id);
                            return detail.status === 'active' ? detail : null;
                        },
                        { timeoutMs: 8_000, intervalMs: 1_000, description: 'identical paid order auto-activation' }
                    );
                    expect(
                        resolvedControl.status,
                        'Control order identical to active paid baseline must auto-activate'
                    ).toBe('active');

                    // Diff 2 (mirror): differs ONLY by is_lunch_paid (true -> false) -> must stay moderation
                    const { order: diffMirrorUnpaid } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: perTestToken,
                        explicitSchedule: pinnedSchedule,
                        hourlyRate: '200',
                        extraPayloadFields: {
                            is_lunch_paid: false,
                            lunch_duration: 30,
                        },
                    });
                    cleanup.register(`cleanup diff-mirror-unpaid order ${diffMirrorUnpaid.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(diffMirrorUnpaid.id);
                    });
                    expect(
                        diffMirrorUnpaid.status,
                        'Order differing only by mirror is_lunch_paid (true->false) must NOT auto-activate'
                    ).toBe('moderation');
                    expect((await ordersApi.getOrderAsHr(diffMirrorUnpaid.id)).status).toBe('moderation');
                } finally {
                    await cleanup.runAll();
                }
            });

            test('[API-LUNCH-007] Paid lunch parameters do not alter shift_cost or hourly_rate compared to an identical unpaid order', async () => {
                test.setTimeout(60_000);
                const cleanup = new CleanupRegistry();
                const ordersApi = new OrdersApi();
                const contractorsApi = new ContractorsApi();

                try {
                    const category = await resolveTestCategory(contractorsApi);
                    const runTag = `API-LUNCH-007-${Date.now()}`;
                    const schedule = buildPinnedSchedule(2);

                    const { order: unpaidOrder } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: `${runTag}-unpaid`,
                        explicitSchedule: schedule,
                        hourlyRate: '200',
                        extraPayloadFields: {
                            is_lunch_paid: false,
                            lunch_duration: null,
                        },
                    });
                    cleanup.register(`cleanup shift-cost unpaid order ${unpaidOrder.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(unpaidOrder.id);
                    });

                    const { order: paidOrder } = await ordersApi.createVacancyAsHr({
                        categoryId: category.id,
                        categoryName: category.name,
                        testId: `${runTag}-paid`,
                        explicitSchedule: schedule,
                        hourlyRate: '200',
                        extraPayloadFields: {
                            is_lunch_paid: true,
                            lunch_duration: 60,
                        },
                    });
                    cleanup.register(`cleanup shift-cost paid order ${paidOrder.id}`, async () => {
                        await ordersApi.cleanupOrderAsCrm(paidOrder.id);
                    });

                    const unpaidShift = requireDefined(unpaidOrder.shifts?.[0], 'Unpaid order must have shift[0]');
                    const paidShift = requireDefined(paidOrder.shifts?.[0], 'Paid order must have shift[0]');

                    expect(unpaidOrder.hourly_rate, 'Unpaid order hourly_rate must be truthy').toBeTruthy();
                    assertDecimalEquals(paidOrder.hourly_rate, unpaidOrder.hourly_rate!, 'hourly_rate parity');

                    expect(unpaidShift.shift_cost, 'Unpaid shift_cost must be truthy').toBeTruthy();
                    assertDecimalEquals(paidShift.shift_cost, unpaidShift.shift_cost!, 'shift_cost parity');
                } finally {
                    await cleanup.runAll();
                }
            });
        }
    );
});
