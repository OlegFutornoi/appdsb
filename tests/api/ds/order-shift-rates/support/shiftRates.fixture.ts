import { randomUUID } from 'node:crypto';
import { test as base, expect } from '@playwright/test';
import { z } from 'zod';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { HttpClient, type HttpResponse } from '@shared/api/httpClient.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { getKyivDateOffset } from '@shared/helpers/feedCalendarCases.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';
import { acquireSlotLease, type SlotLease } from '@shared/helpers/slotLease.js';
import { seedContractorShiftStatus } from '@shared/helpers/orderCancelGuardSetup.js';
import { mixedRanges, type RangeCase } from '@tests/api/ds/order-shift-rates/support/shiftRates.cases.js';
import {
    rateOrderSchema,
    rateFeedSchema,
    type RateOrder,
    type RateShift,
} from '@tests/api/ds/order-shift-rates/support/shiftRates.contracts.js';

export type RateActor = 'hr' | 'agent' | 'none' | { token: string };

class StrictCleanupRegistry extends CleanupRegistry {
    readonly errors: unknown[] = [];
    override register(label: string, run: () => Promise<void>): void {
        super.register(label, async () => {
            try {
                await run();
            } catch (error) {
                this.errors.push(error);
                throw error;
            }
        });
    }
}

export class ShiftRatesFixture {
    readonly orders = new OrdersApi();
    readonly client = new HttpClient(getEnv().ADMIN_API_URL!);
    readonly auth = new ToworkAuthApi();
    readonly cleanup = new StrictCleanupRegistry();
    private readonly trackedIds = new Set<string>();
    private readonly leases: SlotLease[] = [];

    constructor() {
        if (getEnv().TEST_ENV !== 'dev') throw new Error('Task 23604 runs on dev only');
    }

    track(id: string): void {
        if (this.trackedIds.has(id)) return;
        this.trackedIds.add(id);
        this.cleanup.register(`23604 order ${id}`, async () => {
            await this.orders.cleanupOrderAsCrm(id);
        });
    }

    async payload(ranges: readonly RangeCase[] = mixedRanges): Promise<Record<string, unknown>> {
        const category = (await new ContractorsApi().getLeafCategories())[0];
        if (!category) throw new Error('No seed category');
        const hr = await this.orders.getHrProfile();
        const periods = new Map<string, { shift_period: [string, string]; shifts: Record<string, unknown>[] }>();
        ranges.forEach((range, index) => {
            const date = range.date ?? getKyivDateOffset(10 + (range.offset ?? index));
            const end = new Date(`${date}T12:00:00Z`);
            end.setUTCDate(end.getUTCDate() + (range.days ?? 1) - 1);
            const endDate = end.toISOString().slice(0, 10);
            const key = `${date}/${endDate}`;
            const period = periods.get(key) ?? { shift_period: [date, endDate], shifts: [] };
            period.shifts.push({
                start: range.start,
                end: range.end,
                amount: 2,
                ...('rate' in range ? { hourly_rate: range.rate } : {}),
                ...('suppliedNight' in range ? { is_night: range.suppliedNight } : {}),
            });
            periods.set(key, period);
        });
        return {
            client: hr.company.id,
            category: category.id,
            name: category.name,
            short_description: `AQATEST 23604 ${randomUUID()}`,
            hourly_rate: '100',
            is_open: true,
            addresses: [{ city: 'Київ', street: 'Хрещатик', house_number: '1' }],
            is_lunch_paid: false,
            lunch_duration: 0,
            is_security_check_required: false,
            order_time: [...periods.values()],
        };
    }

    async createRaw(payload: Record<string, unknown>, actor: RateActor = 'hr'): Promise<HttpResponse<unknown>> {
        const response = await this.orders.createExternalOrderRaw(payload, actor);
        const identity = z.object({ id: z.string().uuid() }).safeParse(response.data);
        if (identity.success) this.track(identity.data.id);
        return response;
    }

    async seed(ranges: readonly RangeCase[] = mixedRanges): Promise<RateOrder> {
        const response = await this.createRaw(await this.payload(ranges));
        expect(response.status).toBe(201);
        const order = rateOrderSchema.parse(response.data);
        return this.read(order.id);
    }

    async read(id: string): Promise<RateOrder> {
        const order = rateOrderSchema.parse(await this.orders.getOrderAsHr(id));
        order.shifts.sort((left, right) => left.date_start.localeCompare(right.date_start));
        return order;
    }

    async feedEntries(orderIds: readonly string[], shiftDate?: string) {
        const matches = [];
        let offset = 0;
        for (let page = 0; page < 20; page++) {
            const response = await this.client.get('/v2/orders/order/open/', {
                query: { limit: 100, offset, shift_date: shiftDate },
            });
            expect(response.status).toBe(200);
            const feed = rateFeedSchema.parse(response.data);
            matches.push(...feed.results.filter((item) => orderIds.includes(item.id)));
            if (feed.next === null) return matches;
            if (!feed.results.length) throw new Error('Feed pagination did not advance');
            offset += feed.results.length;
        }
        throw new Error('Feed pagination exceeded the test page budget');
    }

    async patch(
        order: RateOrder,
        rate: unknown,
        actor: RateActor = 'agent',
        omit = false
    ): Promise<HttpResponse<unknown>> {
        return this.orders.patchExternalOrderRaw(
            order.id,
            {
                shifts: order.shifts.map((shift, index) => ({
                    id: shift.id,
                    date_start: shift.date_start,
                    date_end: shift.date_end,
                    count_employees: shift.count_employees,
                    ...(index === 0 ? (omit ? {} : { shift_cost: rate }) : { shift_cost: shift.shift_cost }),
                })),
            },
            actor
        );
    }

    async put(
        order: RateOrder,
        shift: RateShift,
        body: Record<string, unknown>,
        actor: RateActor = 'agent'
    ): Promise<HttpResponse<unknown>> {
        const headers =
            typeof actor === 'object'
                ? { Authorization: `Bearer ${actor.token}` }
                : actor === 'none'
                  ? {}
                  : await (
                        actor === 'hr' ? this.auth.createHrAuthManager() : this.auth.createRoleAuthManager('agent')
                    ).getAuthHeader();
        return this.client.request(`/v1/orders/external/${order.id}/shifts/${shift.id}/`, {
            method: 'PUT',
            headers,
            body: {
                date_start: shift.date_start,
                date_end: shift.date_end,
                count_employees: shift.count_employees,
                ...body,
            },
        });
    }

    async rejected(
        response: HttpResponse<unknown>,
        expectedField: 'hourly_rate' | 'shift_cost',
        order?: RateOrder
    ): Promise<void> {
        expect(response.status).toBe(400);
        assertNoServerInfoLeak(response.data);
        expect(JSON.stringify(response.data)).toContain(expectedField);
        if (order) expect(await this.read(order.id)).toEqual(order);
    }

    async findOrdersByStreet(street: string): Promise<string[]> {
        const orders = await this.orders.listCrmOrders({ search: street });
        const ids = orders
            .filter((order) => order.addresses?.some((address) => address.street === street))
            .map((order) => order.id);
        for (const id of ids) this.track(id);
        return ids;
    }

    async finish(): Promise<void> {
        try {
            await this.cleanup.runAll();
        } finally {
            for (const lease of this.leases.reverse()) await lease.release();
        }
        if (this.cleanup.errors.length) throw new AggregateError(this.cleanup.errors, 'Task 23604 cleanup failed');
    }

    private async contractorSession(slot: 1 | 2) {
        const env = getEnv();
        const phone = slot === 1 ? env.DS_CONTRACTOR_1_PHONE : env.DS_CONTRACTOR_2_PHONE;
        const otp = slot === 1 ? env.DS_CONTRACTOR_1_OTP : env.DS_CONTRACTOR_2_OTP;
        if (!phone || !otp || phone === env.DS_CONTRACTOR_PHONE)
            throw new Error(`Unavailable isolated contractor slot ${slot}`);
        this.leases.push(await acquireSlotLease(`ds-contractor-${slot}`));
        return new ContractorsApi().ensureContractorSession(phone, otp, this.cleanup);
    }

    async contractorHeaders(): Promise<Record<string, string>> {
        const session = await this.contractorSession(2);
        return { Authorization: `Bearer ${session.token}` };
    }

    async assignTwoContractors(order: RateOrder, checkAssigned: (count: number) => Promise<void>) {
        const env = getEnv();
        if (env.DS_CONTRACTOR_1_PHONE === env.DS_CONTRACTOR_2_PHONE)
            throw new Error('Contractor slots must be distinct');
        const actors = [await this.contractorSession(1), await this.contractorSession(2)];
        const shifts = new ShiftsApi();
        for (const [index, actor] of actors.entries()) {
            await seedContractorShiftStatus({
                shiftsApi: shifts,
                contractorToken: actor.token,
                contractorId: actor.contractorId,
                orderId: order.id,
                shiftId: order.shifts[0].id,
                targetStatus: 'assigned',
            });
            await checkAssigned(index + 1);
        }
    }

    async settle(order: RateOrder, headers: Record<string, string>) {
        const token = headers.Authorization.replace('Bearer ', '');
        const profile = await this.auth.getContractorProfile(token);
        if (!profile.id) throw new Error('Missing contractor identity');
        const shifts = new ShiftsApi();
        const now = Date.now();
        const moved = await this.put(order, order.shifts[0], {
            date_start: new Date(now + 8 * 60_000).toISOString(),
            date_end: new Date(now + 2 * 3600_000).toISOString(),
        });
        expect(moved.status).toBe(200);
        const id = await seedContractorShiftStatus({
            shiftsApi: shifts,
            contractorToken: token,
            contractorId: String(profile.id),
            orderId: order.id,
            shiftId: order.shifts[0].id,
            targetStatus: 'reported',
        });
        await shifts.rateShiftAsHr(id, 5, 'AQATEST 23604 decimal shift rate');
        const confirmed = await shifts.confirmShiftAsHr(id, 'agreed', '01:30:00');
        const persisted = await shifts.getHrShiftDetail(id);
        return { confirmed, persisted };
    }
}

export const test = base.extend<{ rates: ShiftRatesFixture }>({
    rates: async ({}, use) => {
        const fixture = new ShiftRatesFixture();
        try {
            await use(fixture);
        } finally {
            await fixture.finish();
        }
    },
});
export { expect };
