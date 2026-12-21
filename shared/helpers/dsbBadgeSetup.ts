import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { getEnv, requireDsbShiftApiEnv, requireDsbBillingApiEnv } from '@config/env.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { TenantsApi } from '@shared/api/dsb/tenantsApi.js';
import { PromoCampaignsApi } from '@shared/api/dsb/promoCampaignsApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { z } from 'zod';
import { badgeFieldsSchema, formatKyivIsoDate } from '@shared/helpers/dsbBadgeCases.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { pollUntil } from '@shared/helpers/polling.js';

export interface BadgeOrder {
    id: string;
    category: string;
    location: string;
    date: string;
}

export async function createDsbBadgeSetup(cleanup: CleanupRegistry) {
    const env = requireDsbBillingApiEnv();
    assert.notEqual(env.envName, 'prod');
    const overrides = {
        hr: { phone: env.hrPhone, otp: env.hrOtp },
        agent: { email: env.agentEmail, password: env.agentPassword },
    };
    const auth = new ToworkAuthApi(env.apiUrl);
    const [admin, contractorAuth] = await Promise.all([
        auth.loginWithEmail(env.adminEmail, env.adminPassword),
        auth.loginContractorWithOtp(env.contractorPhone, env.contractorOtp),
    ]);
    const api = new HttpClient(env.apiUrl);
    const ctx = {
        env,
        adminToken: admin.token,
        contractorToken: contractorAuth.token,
        ordersApi: new OrdersApi(env.apiUrl, undefined, overrides),
        invitesApi: new InvitesApi(env.apiUrl, undefined, overrides),
        tenantsApi: new TenantsApi(env.apiUrl, undefined, overrides),
        promoCampaignsApi: new PromoCampaignsApi(env.apiUrl),
    };
    const mobileHeaders = { Authorization: `Bearer ${ctx.contractorToken}` };
    const shiftSchema = badgeFieldsSchema.extend({ id: z.uuid(), date_start: z.iso.datetime({ offset: true }) });

    async function getOrderPromo(id: string) {
        const response = await api.get<unknown>(`/v2/orders/order/${id}/`, { headers: mobileHeaders });
        assert.equal(response.status, 200, 'Read order campaign badge');
        return assertSchema(badgeFieldsSchema, response.data, 'Mobile order campaign badge');
    }

    async function listShiftPromos(id: string) {
        const response = await api.get<unknown>(`/v2/orders/order/${id}/shifts/`, { headers: mobileHeaders });
        assert.equal(response.status, 200, 'Read shift campaign badges');
        return assertSchema(z.array(shiftSchema), response.data, 'Mobile shift campaign badges');
    }
    const [hr, contractor, tenants] = await Promise.all([
        ctx.ordersApi.getHrProfile(),
        ctx.tenantsApi.getContractorByPhoneAsAgent(ctx.env.contractorPhone),
        ctx.tenantsApi.listTenantsForToken(ctx.adminToken),
    ]);
    const [category] = await ctx.tenantsApi.resolveStoreMatchingCategories(contractor.categories, hr.company.id);
    const tenant = tenants.find((item) => item.is_current);
    assert.ok(category && tenant, 'Test contractor and HR need a matching role and tenant');

    const anchor = new Date();
    const token = randomUUID().slice(0, 6);
    const page = await ctx.promoCampaignsApi.listCampaigns(ctx.adminToken, { limit: 100 });
    const available = (offset: number) => {
        const date = formatKyivIsoDate(offset, anchor);
        return !page.results.some((item) => item.is_active && item.date_from <= date && item.date_to >= date);
    };
    const offset = [1, 3, 5, 7, 9, 11].find((candidate) => available(candidate) && available(candidate + 1));
    assert.ok(offset, 'No unoccupied two-day QA window');
    const date = formatKyivIsoDate(offset, anchor);
    const controlDate = formatKyivIsoDate(offset + 1, anchor);

    async function campaign(badgeText: string, start = date, end = date) {
        const result = await ctx.promoCampaignsApi.createCampaign(ctx.adminToken, {
            name: `AQATEST #23671 ${token}`,
            date_from: start,
            date_to: end,
            reward_type: 'cashback_bonus',
            reward_value: '10',
            badge_text: badgeText,
            client_ids: [hr.company.id],
        });
        cleanup.register(`Delete scheduled badge campaign ${result.id}`, async () => {
            const response = await ctx.promoCampaignsApi.deleteCampaignRaw(ctx.adminToken, result.id);
            assert.ok(
                response.status === 204 || response.status === 404,
                `Campaign cleanup returned ${response.status}`
            );
        });
        return result;
    }

    async function order(
        start = date,
        extraDays: readonly string[] = [],
        ordersApi: OrdersApi = ctx.ordersApi,
        location = hr.company.name
    ): Promise<BadgeOrder> {
        const dates = [start, ...extraDays];
        const created = await ordersApi.createVacancyAsHr({
            categoryId: category.id,
            categoryName: category.name,
            hourlyRate: category.hourlyRate,
            omitAddresses: true,
            testId: `23671-${token}-${randomUUID().slice(0, 5)}`,
            explicitSchedule: { dateStr: start, startTime: '09:40', endTime: '13:40' },
            extraPayloadFields: extraDays.length
                ? {
                      order_time: dates.map((day) => ({
                          shift_period: [day, day],
                          shifts: [{ start: '09:40', end: '13:40', amount: 1 }],
                          hourly_rate: category.hourlyRate,
                      })),
                  }
                : undefined,
        });
        cleanup.register(`Cleanup badge order ${created.order.id}`, async () => {
            await ctx.ordersApi.cleanupOrderAsCrm(created.order.id);
        });
        return { id: created.order.id, category: category.name, location, date: start };
    }

    async function invite(target: BadgeOrder, recipient = contractor.id, tokenOverride = ctx.contractorToken) {
        const { invite_id: id } = await ctx.invitesApi.createInviteAsCrm(target.id, recipient);
        const invited = await pollUntil(
            async () =>
                (await ctx.invitesApi.listMobileInviteOrders(tokenOverride)).find((row) => row.invite_id === id) ??
                null,
            { timeoutMs: 15000, intervalMs: 1000, description: 'Matching QA invitation' }
        );
        assert.equal(invited.order.id, target.id);
        return { id, order: invited.order };
    }

    async function orderAtDifferentLocation(): Promise<BadgeOrder> {
        const env = getEnv();
        const phone = env.DSB_FORA_DESTINATION_HR_PHONE;
        const otp = env.DSB_FORA_DESTINATION_HR_OTP;
        assert.ok(phone && otp, 'Missing second test HR credentials');
        const other = new OrdersApi(ctx.env.apiUrl, undefined, { hr: { phone, otp } });
        const destination = await other.getHrProfile();
        assert.notEqual(destination.company.id, hr.company.id);
        const matching = await ctx.tenantsApi.resolveStoreMatchingCategories(
            contractor.categories,
            destination.company.id
        );
        assert.ok(
            matching.some((item) => item.id === category.id),
            'Second test HR location needs the seeded category'
        );
        return order(date, [], other, destination.company.name);
    }

    async function actorB() {
        const env = requireDsbShiftApiEnv(2);
        assert.notEqual(env.contractorPhone, ctx.env.contractorPhone);
        const actor = await ctx.tenantsApi.getContractorByPhoneAsAgent(env.contractorPhone);
        const auth = await new ToworkAuthApi(env.apiUrl).loginContractorWithOtp(env.contractorPhone, env.contractorOtp);
        assert.notEqual(actor.id, contractor.id);
        return { id: actor.id, token: auth.token, phone: env.contractorPhone, otp: env.contractorOtp };
    }

    return {
        ctx,
        hr,
        tenant,
        token,
        date,
        controlDate,
        campaign,
        order,
        orderAtDifferentLocation,
        invite,
        actorB,
        getOrderPromo,
        listShiftPromos,
    };
}

export type DsbBadgeSetup = Awaited<ReturnType<typeof createDsbBadgeSetup>>;
