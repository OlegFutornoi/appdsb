import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';
import { PromoCampaignsApi } from '@shared/api/dsb/promoCampaignsApi.js';

function getDsbBaseAndAdmin(): { baseUrl: string; email: string; password: string } {
    const env = getEnv();
    const baseUrl = (env.DSB_ADMIN_API_URL ?? '').replace(/\/$/, '');
    const email = env.DSB_FORA_ADMIN_EMAIL ?? '';
    const password = env.DSB_FORA_ADMIN_PASSWORD ?? '';
    if (!baseUrl || !email || !password) {
        throw new Error(`Missing DSB_ADMIN_API_URL or DSB_FORA_ADMIN_EMAIL/PASSWORD for TEST_ENV=${env.TEST_ENV}`);
    }
    return { baseUrl, email, password };
}

function resolveTargetCompanyId(companies: Array<{ id: string }>): string {
    const targetCompanyId = process.env.DSB_AQTEST_COMPANY_ID || companies[0]?.id;
    if (!targetCompanyId) {
        throw new Error('No company available to run promo campaign smoke test');
    }
    return targetCompanyId;
}

test.describe(
    'DSB Promo Campaigns API (Positive Read-Only Smoke) — https://redmine.eco-n-tech.co.uk/issues/23656',
    {
        tag: [
            '@dsb_crm_api', // Product/Layer
            '@prod', // Env
            '@prod_safe', // Safety
            '@smoke', // Level
            '@positive', // Type
            '@orders', // Feature
        ],
    },
    () => {
        test('[DSB-PROMO-001] Tenant Admin lists promo campaigns and validates detail/report/export contracts', async () => {
            const { baseUrl, email, password } = getDsbBaseAndAdmin();
            const auth = new ToworkAuthApi(baseUrl);
            const { token } = await auth.loginWithEmail(email, password);
            const promoApi = new PromoCampaignsApi(baseUrl);

            const list = await promoApi.listCampaigns(token, { limit: 10 });
            expect(list.count).toBeGreaterThanOrEqual(list.results.length);

            for (const item of list.results.slice(0, 1)) {
                const detail = await promoApi.getCampaign(token, item.id);
                expect(detail.id).toBe(item.id);
                expect(detail.locations).toHaveLength(detail.locations_count);

                const report = await promoApi.getReport(token, item.id);
                expect(report.totals.shifts).toBeGreaterThanOrEqual(0);

                const exportRes = await promoApi.exportReportRaw(token, item.id);
                expect(exportRes.status).toBe(200);
                expect(exportRes.headers.get('content-type') ?? '').toContain('spreadsheetml.sheet');
                expect(exportRes.headers.get('content-disposition') ?? '').toContain('.xlsx');
            }
        });
    }
);

test.describe(
    'DSB Promo Campaigns API (Positive CRUD Smoke) — https://redmine.eco-n-tech.co.uk/issues/23656',
    {
        tag: [
            '@dsb_crm_api', // Product/Layer
            '@prod', // Env
            '@mutating', // Safety
            '@smoke', // Level
            '@positive', // Type
            '@orders', // Feature
        ],
    },
    () => {
        let createdId: string | null = null;
        let adminToken = '';
        let promoApi: PromoCampaignsApi;

        test.afterEach(async () => {
            if (createdId && adminToken) {
                await promoApi.deleteCampaignRaw(adminToken, createdId);
                createdId = null;
            }
        });

        test('[DSB-PROMO-002] Creates future scheduled campaign, updates, toggles active, checks report/export, and deletes cleanly', async () => {
            const { baseUrl, email, password } = getDsbBaseAndAdmin();
            const auth = new ToworkAuthApi(baseUrl);
            const { token } = await auth.loginWithEmail(email, password);
            adminToken = token;
            promoApi = new PromoCampaignsApi(baseUrl);

            const demoApi = new DemoTenantApi(baseUrl);
            const companies = await demoApi.listCompanies(token);
            const targetCompanyId = resolveTargetCompanyId(companies);

            // Pick a far-future window to avoid colliding with real or existing campaigns
            const stamp = Date.now().toString().slice(-5);
            const created = await promoApi.createCampaign(token, {
                name: `AQTEST Smoke ${stamp}`,
                description: 'Automated smoke verification',
                date_from: '2029-06-01',
                date_to: '2029-06-03',
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% бонус',
                client_ids: [targetCompanyId],
            });
            createdId = created.id;

            expect(created.status).toBe('scheduled');
            expect(created.locations_count).toBe(1);
            expect(created.badge_text).toBe('+10% бонус');

            const updated = await promoApi.updateCampaign(token, created.id, {
                name: `AQTEST Smoke Upd ${stamp}`,
                badge_text: '+15% бонус',
            });
            expect(updated.name).toBe(`AQTEST Smoke Upd ${stamp}`);
            expect(updated.badge_text).toBe('+15% бонус');

            const deactivated = await promoApi.deactivateCampaign(token, created.id);
            expect(deactivated.is_active).toBe(false);

            const reactivated = await promoApi.activateCampaign(token, created.id);
            expect(reactivated.is_active).toBe(true);

            const report = await promoApi.getReport(token, created.id);
            expect(report.totals.shifts).toBe(0);

            const exportRes = await promoApi.exportReportRaw(token, created.id);
            expect(exportRes.status).toBe(200);
            expect(exportRes.headers.get('content-type') ?? '').toContain('spreadsheetml.sheet');

            const delRes = await promoApi.deleteCampaignRaw(token, created.id);
            expect(delRes.status).toBe(204);
            createdId = null;
        });
    }
);
