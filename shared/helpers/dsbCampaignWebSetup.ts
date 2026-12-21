import { requireDsbBillingWebEnv, type DsbBillingWebEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';
import type { DemoCompanySummary } from '@shared/api/dsb/schemas/demoTenant.schema.js';
import { PromoCampaignsApi, type CreatePromoCampaignPayload } from '@shared/api/dsb/promoCampaignsApi.js';
import type { PromoCampaignDetail } from '@shared/api/dsb/schemas/promoCampaigns.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { formatKyivIsoDate } from '@shared/helpers/dsbCampaignWebCases.js';

export interface CampaignWebContext {
    env: DsbBillingWebEnv;
    adminToken: string;
    agentToken: string;
    promoApi: PromoCampaignsApi;
    demoApi: DemoTenantApi;
    testStore: DemoCompanySummary;
    cleanup: CleanupRegistry;
    runToken: string;
}

export async function createCampaignWebContext(testTag: string): Promise<CampaignWebContext> {
    const env = requireDsbBillingWebEnv();
    const auth = new ToworkAuthApi(env.apiUrl);
    const [{ token: adminToken }, { token: agentToken }] = await Promise.all([
        auth.loginWithEmail(env.adminEmail, env.adminPassword),
        auth.loginWithEmail(env.agentEmail, env.agentPassword),
    ]);
    const promoApi = new PromoCampaignsApi(env.apiUrl);
    const demoApi = new DemoTenantApi(env.apiUrl);
    const storeId = await demoApi.requireCampaignTestStore(adminToken);
    const companies = await demoApi.listCompanies(adminToken);
    const testStore = companies.find((c) => c.id === storeId);
    if (!testStore) {
        throw new Error(`Campaign test store (${storeId}) not found in company list`);
    }
    const runToken = `AQA-${testTag}-${Date.now().toString(36).slice(-5)}`;
    return {
        env,
        adminToken,
        agentToken,
        promoApi,
        demoApi,
        testStore,
        cleanup: new CleanupRegistry(),
        runToken,
    };
}

export async function seedScheduledCampaign(
    ctx: CampaignWebContext,
    overrides: Partial<CreatePromoCampaignPayload> & { offsetFrom?: number; offsetTo?: number } = {}
): Promise<PromoCampaignDetail> {
    const { offsetFrom = 120, offsetTo = 122, ...rest } = overrides;
    const payload: CreatePromoCampaignPayload = {
        name: `${ctx.runToken} camp`,
        description: `Automated CRM verification ${ctx.runToken}`,
        date_from: formatKyivIsoDate(offsetFrom),
        date_to: formatKyivIsoDate(offsetTo),
        reward_type: 'cashback_bonus',
        reward_value: '10',
        badge_text: '+10% бонусів',
        client_ids: [ctx.testStore.id],
        ...rest,
    };
    const created = await ctx.promoApi.createCampaign(ctx.adminToken, payload);
    registerCampaignCleanup(ctx, created.id);
    return created;
}

export function registerCampaignCleanup(ctx: CampaignWebContext, campaignId: string): void {
    ctx.cleanup.register(`promo-campaign:${campaignId}`, async () => {
        const res = await ctx.promoApi.deleteCampaignRaw(ctx.adminToken, campaignId);
        if (res.status === 404 || res.status === 204) return;
        // If campaign cannot be deleted directly (e.g. started), deactivate cleanly.
        await ctx.promoApi.deactivateCampaign(ctx.adminToken, campaignId);
    });
}

export async function findFinishedCampaign(ctx: CampaignWebContext) {
    const list = await ctx.promoApi.listCampaigns(ctx.adminToken, { limit: 100 });
    const target = list.results.find((c) => c.status === 'finished');
    if (!target) {
        throw new Error('Expected at least one finished campaign on dev for read-only verification');
    }
    return target;
}

export async function findActiveCampaign(ctx: CampaignWebContext) {
    const list = await ctx.promoApi.listCampaigns(ctx.adminToken, { limit: 100 });
    const target = list.results.find((c) => c.status === 'active');
    if (!target) {
        throw new Error('Expected at least one active campaign on dev for lock verification');
    }
    return target;
}

export async function findDisabledStartedCampaign(ctx: CampaignWebContext) {
    const todayKyiv = formatKyivIsoDate(0);
    const list = await ctx.promoApi.listCampaigns(ctx.adminToken, { limit: 100 });
    const target = list.results.find((c) => c.status === 'disabled' && c.date_from <= todayKyiv);
    if (!target) {
        throw new Error(`Expected at least one disabled-after-start campaign (date_from <= ${todayKyiv}) on dev`);
    }
    return target;
}

export async function findReportableCampaign(ctx: CampaignWebContext) {
    const list = await ctx.promoApi.listCampaigns(ctx.adminToken, { limit: 100 });
    const target = list.results.find(
        (c) => c.status === 'disabled' || c.status === 'finished' || c.status === 'active'
    );
    if (!target) {
        throw new Error('No disabled/active/finished campaign available for report verification');
    }
    return target;
}

export function getRoleCredentials(
    env: DsbBillingWebEnv,
    role: 'admin' | 'agent'
): { email: string; password: string } {
    return role === 'admin'
        ? { email: env.adminEmail, password: env.adminPassword }
        : { email: env.agentEmail, password: env.agentPassword };
}

export async function findFreeWindowForApi(
    promoApi: PromoCampaignsApi,
    token: string,
    startOffset = 200,
    durationDays = 3
): Promise<{ dateFrom: string; dateTo: string }> {
    const existing = await promoApi.listCampaigns(token, { limit: 100 });
    const blockedRanges = existing.results
        .filter((c) => c.status === 'scheduled' || c.status === 'active')
        .map((c) => ({ from: c.date_from, to: c.date_to }));

    for (let offset = startOffset; offset < startOffset + 600; offset += durationDays + 2) {
        const dateFrom = formatKyivIsoDate(offset);
        const dateTo = formatKyivIsoDate(offset + durationDays);
        const overlaps = blockedRanges.some((r) => !(dateTo < r.from || dateFrom > r.to));
        if (!overlaps) {
            return { dateFrom, dateTo };
        }
    }
    throw new Error('Could not find a free future campaign date window within 600 days');
}

export async function findFreeFutureWindow(
    ctx: CampaignWebContext,
    startOffset = 140,
    durationDays = 2
): Promise<{ offsetFrom: number; offsetTo: number; dateFrom: string; dateTo: string }> {
    const existing = await ctx.promoApi.listCampaigns(ctx.adminToken, { limit: 100 });
    const blockedRanges = existing.results
        .filter((c) => c.status === 'scheduled' || c.status === 'active')
        .map((c) => ({ from: c.date_from, to: c.date_to }));

    for (let offset = startOffset; offset < startOffset + 400; offset += durationDays + 2) {
        const dateFrom = formatKyivIsoDate(offset);
        const dateTo = formatKyivIsoDate(offset + durationDays);
        const overlaps = blockedRanges.some((r) => !(dateTo < r.from || dateFrom > r.to));
        if (!overlaps) {
            return { offsetFrom: offset, offsetTo: offset + durationDays, dateFrom, dateTo };
        }
    }
    throw new Error('Could not find a free future campaign date window within 400 days');
}
