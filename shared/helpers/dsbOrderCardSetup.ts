import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { requireDsbShiftApiEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { formatKyivIsoDate } from '@shared/helpers/dsbBadgeCases.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

export async function prepareDsbOrderCard(cleanup: CleanupRegistry) {
    const env = requireDsbShiftApiEnv(1);
    assert.ok(env.envName === 'dev' || env.envName === 'staging', 'Order card fixtures require dev or staging');

    const overrides = {
        hr: { phone: env.hrPhone, otp: env.hrOtp },
        agent: { email: env.agentEmail, password: env.agentPassword },
    };
    const auth = new ToworkAuthApi(env.apiUrl);
    const orders = new OrdersApi(env.apiUrl, undefined, overrides);
    const shifts = new ShiftsApi(env.apiUrl, undefined, overrides);
    const tenants = new TenantsApi(env.apiUrl, undefined, overrides);
    const invites = new InvitesApi(env.apiUrl, undefined, overrides);
    const [actor, hr, contractor] = await Promise.all([
        auth.loginContractorWithOtp(env.contractorPhone, env.contractorOtp),
        orders.getHrProfile(),
        tenants.getContractorByPhoneAsAgent(env.contractorPhone),
    ]);
    assert.equal(contractor.location?.id, hr.company.id, 'Contractor and HR must share the test location');
    const contractorTenants = await tenants.listTenantsForToken(actor.token);
    const currentTenant = contractorTenants.find(({ is_current }) => is_current);
    assert.ok(currentTenant, 'Expected an active tenant for the test contractor');
    const [category] = await tenants.resolveStoreMatchingCategories(contractor.categories, hr.company.id);
    assert.ok(category, 'A matching store category is required to make the seeded order visible');
    const client = new HttpClient(env.apiUrl, { defaultHeaders: { Authorization: `Bearer ${actor.token}` } });
    const publicClient = new HttpClient(env.apiUrl);
    const anchor = new Date();
    const dates = [1, 2, 3].map((offset) => formatKyivIsoDate(offset, anchor));

    async function loginSecondActor() {
        const secondary = requireDsbShiftApiEnv(2);
        assert.ok(secondary.contractorPhone !== env.contractorPhone, 'Expected distinct A and B accounts');
        return auth.loginContractorWithOtp(secondary.contractorPhone, secondary.contractorOtp);
    }

    async function createOrder(options: { emptyFirstDay?: boolean; hourlyRate?: string } = {}) {
        const [first, second, third] = dates;
        const rate = options.hourlyRate ?? category.hourlyRate;
        const schedule = [
            { date: first, start: '09:00', end: '12:00' },
            { date: first, start: '13:00', end: '16:00' },
            { date: second, start: '20:00', end: '00:00' },
            { date: third, start: '09:00', end: '12:00' },
        ].filter((slot) => !options.emptyFirstDay || slot.date !== first);
        const [{ date: dateStr, start: startTime, end: endTime }] = schedule;
        const testId = `23703-${randomUUID().slice(0, 12)}`;
        const { order } = await orders.createVacancyAsHr({
            categoryId: category.id,
            categoryName: category.name,
            hourlyRate: rate,
            omitAddresses: true,
            testId,
            explicitSchedule: { dateStr, startTime, endTime },
            extraPayloadFields: {
                job_responsibilities: `Перевірка ордера ${testId}. ${'Робота з товаром у залі та підготовка до викладки. '.repeat(12)}`,
                order_time: [...new Set(schedule.map((slot) => slot.date))].map((date) => ({
                    shift_period: [date, date],
                    shifts: schedule
                        .filter((slot) => slot.date === date)
                        .map(({ start, end }) => ({ start, end, amount: 1 })),
                    hourly_rate: rate,
                })),
            },
        });
        let deactivated = false;
        cleanup.register(`Remove order ${order.id}`, async () => {
            if (deactivated) {
                const response = await orders.probeCrmOrderRaw(`/v1/orders/order/${order.id}/`);
                assert.equal(response.status, 200);
                const stored = assertSchema(
                    z.object({
                        client: z.union([z.uuid(), z.object({ id: z.uuid() })]),
                        short_description: z.string(),
                    }),
                    response.data,
                    'Ownership of deactivated DSB test order'
                );
                assert.equal(typeof stored.client === 'string' ? stored.client : stored.client.id, hr.company.id);
                assert.equal(stored.short_description, `AQATEST ${testId}`);
            }
            await orders.cleanupOrderAsCrm(order.id, { softOnly: !deactivated });
        });
        assert.equal(order.status, 'active', 'Expected an auto-published DSB order');
        assert.equal(order.shifts?.length, schedule.length, 'All planned slots should be seeded');
        return {
            order,
            schedule,
            rate,
            testId,
            async deactivate() {
                await orders.changeOrderStatusAsCrm(order.id, 'deactivated', true);
                deactivated = true;
            },
        };
    }

    return {
        env,
        actor,
        client,
        publicClient,
        shifts,
        invites,
        contractorId: contractor.id,
        tenantName: currentTenant.name,
        category,
        createOrder,
        loginSecondActor,
        dates,
    };
}
