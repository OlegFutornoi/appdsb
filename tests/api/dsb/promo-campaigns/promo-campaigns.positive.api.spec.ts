import { expect, test } from '@playwright/test';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';
import { PromoCampaignsApi } from '@shared/api/dsb/promoCampaignsApi.js';
import { findFreeWindowForApi } from '@shared/helpers/dsbCampaignWebSetup.js';
import {
    getDsbBaseAndAdmin,
    suiteState,
} from '@tests/api/dsb/promo-campaigns/support/promo-campaigns.positive.api.support.js';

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
        let promoApi: PromoCampaignsApi;

        test.afterEach(async () => {
            if (suiteState.createdId && suiteState.adminToken) {
                const cleanup = await promoApi.deleteCampaignRaw(suiteState.adminToken, suiteState.createdId);
                expect(cleanup.status).toBe(204);
                suiteState.createdId = null;
            }
        });

        test('[DSB-PROMO-002] Creates future scheduled campaign, updates, toggles active, checks report/export, and deletes cleanly', async () => {
            const { baseUrl, email, password } = getDsbBaseAndAdmin();
            const auth = new ToworkAuthApi(baseUrl);
            const { token } = await auth.loginWithEmail(email, password);
            suiteState.adminToken = token;
            promoApi = new PromoCampaignsApi(baseUrl);

            const demoApi = new DemoTenantApi(baseUrl);
            const targetCompanyId = await demoApi.requireCampaignTestStore(token);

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
            suiteState.createdId = created.id;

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
            suiteState.createdId = null;
        });
    }
);

test.describe(
    'DSB Promo Campaigns API (Positive Lifecycle Regression) — https://redmine.eco-n-tech.co.uk/issues/23656',
    {
        tag: [
            '@dsb_crm_api', // Product/Layer
            '@mutating', // Safety
            '@regression', // Level
            '@positive', // Type
            '@orders', // Feature
        ],
    },
    () => {
        let createdIds: string[] | undefined;
        let promoApi: PromoCampaignsApi;
        let adminToken: string | undefined;

        test.beforeEach(() => {
            createdIds = [];
        });

        test.afterEach(async () => {
            const ids = createdIds ?? [];
            while (ids.length > 0 && adminToken) {
                const id = ids.pop();
                if (!id) continue;
                const res = await promoApi.deleteCampaignRaw(adminToken, id);
                expect([204, 404]).toContain(res.status);
            }
        });

        test('[DSB-PROMO-005] Pre-start deactivate frees dates, allows disabled edit/reactivate, and delete returns 204 then 404', async () => {
            const { baseUrl, email, password } = getDsbBaseAndAdmin();
            const auth = new ToworkAuthApi(baseUrl);
            const { token } = await auth.loginWithEmail(email, password);
            adminToken = token;
            promoApi = new PromoCampaignsApi(baseUrl);
            const demoApi = new DemoTenantApi(baseUrl);
            const storeId = await demoApi.requireCampaignTestStore(token);

            const stamp = Date.now().toString().slice(-5);
            const win = await findFreeWindowForApi(promoApi, token, 450, 2);
            const primary = await promoApi.createCampaign(token, {
                name: `AQA Lifecycle ${stamp}`,
                description: 'Initial pre-start campaign',
                date_from: win.dateFrom,
                date_to: win.dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% init',
                client_ids: [storeId],
            });
            createdIds?.push(primary.id);
            expect(primary.status).toBe('scheduled');
            expect(primary.is_active).toBe(true);

            // Deactivate before start → frees date window immediately
            const deactivated = await promoApi.deactivateCampaign(token, primary.id);
            expect(deactivated.status).toBe('disabled');
            expect(deactivated.is_active).toBe(false);

            const overlapWhileDisabled = await promoApi.createCampaign(token, {
                name: `AQA OverlapFree ${stamp}`,
                date_from: win.dateFrom,
                date_to: win.dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% free',
                client_ids: [storeId],
            });
            createdIds?.push(overlapWhileDisabled.id);
            expect(overlapWhileDisabled.status).toBe('scheduled');

            // Delete the overlapping campaign so primary can be reactivated cleanly
            expect((await promoApi.deleteCampaignRaw(token, overlapWhileDisabled.id)).status).toBe(204);
            expect((await promoApi.getCampaignRaw(token, overlapWhileDisabled.id)).status).toBe(404);

            // Edit metadata while disabled before start
            const editedDisabled = await promoApi.updateCampaign(token, primary.id, {
                name: `AQA Lifecycle Edit ${stamp}`,
                description: 'Updated while disabled',
                badge_text: '+12% upd',
            });
            expect(editedDisabled.name).toBe(`AQA Lifecycle Edit ${stamp}`);
            expect(editedDisabled.badge_text).toBe('+12% upd');
            expect(editedDisabled.status).toBe('disabled');

            // Reactivate before start
            const reactivated = await promoApi.activateCampaign(token, primary.id);
            expect(reactivated.status).toBe('scheduled');
            expect(reactivated.is_active).toBe(true);

            // Delete scheduled → 204 then 404, dates reusable immediately
            expect((await promoApi.deleteCampaignRaw(token, primary.id)).status).toBe(204);
            expect((await promoApi.getCampaignRaw(token, primary.id)).status).toBe(404);

            const reused = await promoApi.createCampaign(token, {
                name: `AQA Reused ${stamp}`,
                date_from: win.dateFrom,
                date_to: win.dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% reuse',
                client_ids: [storeId],
            });
            createdIds?.push(reused.id);
            expect(reused.status).toBe('scheduled');

            // Deactivate and delete disabled-before-start → 204 then 404
            await promoApi.deactivateCampaign(token, reused.id);
            expect((await promoApi.deleteCampaignRaw(token, reused.id)).status).toBe(204);
            expect((await promoApi.getCampaignRaw(token, reused.id)).status).toBe(404);
        });
    }
);
