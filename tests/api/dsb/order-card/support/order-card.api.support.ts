import assert from 'node:assert/strict';
import { z } from 'zod';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { contractorShiftDetailSchema } from '@shared/api/common/schemas/shift.schema.js';
import type { prepareDsbOrderCard } from '@shared/helpers/dsbOrderCardSetup.js';

type OrderCardFixture = Awaited<ReturnType<typeof prepareDsbOrderCard>>;

export const orderPath = '/v2/orders/order/';
export const contractorShiftsPath = '/v1/orders/contractor/shifts/';

const mobileOrderSchema = z.looseObject({
    id: z.uuid(),
    name: z.string().min(1),
    hourly_rate: z.number().nonnegative(),
    rate_label: z.string().nullable(),
    address_dict: z.looseObject({
        city: z.string().min(1),
        street: z.string().min(1),
        house_number: z.string().min(1),
    }),
    client: z.looseObject({ id: z.uuid(), name: z.string().min(1) }),
    date_start: z.iso.datetime({ offset: true }),
    date_end: z.iso.datetime({ offset: true }),
    is_campaign_promo: z.boolean(),
    promo_badge_text: z.string().nullable(),
});

const feedPageSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    next: z.string().nullable(),
    previous: z.string().nullable(),
    results: z.array(z.looseObject({ id: z.uuid() })),
});

const mobileSlotsSchema = z.array(
    z.looseObject({
        id: z.uuid(),
        date_start: z.iso.datetime({ offset: true }),
        date_end: z.iso.datetime({ offset: true }),
        is_campaign_promo: z.boolean(),
    })
);

const applicationSchema = contractorShiftDetailSchema.extend({
    id: z.uuid(),
    shift: z.looseObject({ id: z.uuid() }),
    apply_request: z.uuid(),
});

export const applyErrorSchema = z.looseObject({
    shifts: z.union([z.array(z.string().min(1)).min(1), z.record(z.string(), z.array(z.string().min(1)).min(1))]),
});
export const detailErrorSchema = z.looseObject({ detail: z.string().min(1) });
export const emptyApplySchema = z.looseObject({ detail: z.tuple([]) });

export const invalidApplyBodies = [
    { name: 'missing shifts', body: {} },
    { name: 'null shifts', body: { shifts: null } },
    { name: 'scalar shifts', body: { shifts: 'invalid' } },
    { name: 'invalid identifier', body: { shifts: ['invalid'] } },
    { name: 'unknown identifier', body: { shifts: ['00000000-0000-0000-0000-000000000000'] } },
];

export function getSeededSlots(order: { shifts?: Array<{ id: string; date_start: string; date_end: string }> }) {
    assert.ok(order.shifts?.length, 'Expected persisted shifts from seed');
    return [...order.shifts].sort((left, right) => left.date_start.localeCompare(right.date_start));
}

export async function readFeed(fixture: OrderCardFixture, query: Record<string, string | number> = {}) {
    const response = await fixture.client.get(orderPath + 'open/', {
        query: { limit: 100, category: fixture.category.id, ...query },
    });
    assert.equal(response.status, 200);
    return assertSchema(feedPageSchema, response.data, 'DSB open order feed');
}

export function parseCard(data: unknown) {
    return assertSchema(mobileOrderSchema, data, 'DSB mobile order');
}

export async function readOrder(fixture: OrderCardFixture, orderId: string) {
    const response = await fixture.client.get(`${orderPath}${orderId}/`);
    assert.equal(response.status, 200);
    return parseCard(response.data);
}

export async function readSlots(
    fixture: OrderCardFixture,
    orderId: string,
    query: Record<string, string | boolean> = {}
) {
    const response = await fixture.client.get(`${orderPath}${orderId}/shifts/`, { query });
    assert.equal(response.status, 200);
    return assertSchema(mobileSlotsSchema, response.data, 'DSB mobile order slots');
}

export async function readApplications(fixture: OrderCardFixture, orderId: string) {
    const applications = await fixture.shifts.listMyShiftsForOrder(fixture.actor.token, orderId);
    return assertSchema(z.array(applicationSchema), applications, 'Persisted applications for seeded order');
}

export async function activeApplications(fixture: OrderCardFixture, orderId: string) {
    const applications = await readApplications(fixture, orderId);
    return applications.filter(({ status }) => status === 'applied');
}

export async function activeSlotIds(fixture: OrderCardFixture, orderId: string) {
    const applications = await activeApplications(fixture, orderId);
    return applications.map(({ shift }) => shift.id).sort();
}
