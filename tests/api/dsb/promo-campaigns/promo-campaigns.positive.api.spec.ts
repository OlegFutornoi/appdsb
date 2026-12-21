import { requireDsbBillingWebEnv } from '@config/env.js';
import { expect, test } from '@shared/fixtures/apiTest.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { HttpClient } from '@shared/api/httpClient.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';
import { PromoCampaignsApi } from '@shared/api/dsb/promoCampaignsApi.js';
import { assertPromoFields } from '@shared/helpers/dsbBadgeCases.js';
import { createDsbBadgeSetup } from '@shared/helpers/dsbBadgeSetup.js';
import { formatKyivIsoDate } from '@shared/helpers/dsbCampaignWebCases.js';
import { findFreeWindowForApi } from '@shared/helpers/dsbCampaignWebSetup.js';
import {
    extractOpenFeedItems,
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

        test('[DSB-PROMO-011] Positive BVA: same-day range, 40-char badge, 255-char name/desc, default reward_type, and client_ids replace', async () => {
            const { baseUrl, email, password } = getDsbBaseAndAdmin();
            const { token } = await new ToworkAuthApi(baseUrl).loginWithEmail(email, password);
            adminToken = token;
            promoApi = new PromoCampaignsApi(baseUrl);
            const demoApi = new DemoTenantApi(baseUrl);
            const storeId = await demoApi.requireCampaignTestStore(token);
            const companies = await demoApi.listCompanies(token);
            const otherStore = companies.find((c) => c.is_active && c.id !== storeId);
            const win = await findFreeWindowForApi(promoApi, token, 700, 0);

            const stamp = Date.now().toString(36).slice(-5);
            const maxName = `A${stamp}${'Б'.repeat(255 - 1 - stamp.length)}`;
            const maxDesc = `D${stamp}${'В'.repeat(255 - 1 - stamp.length)}`;
            const maxBadge = `${'Я'.repeat(39)}!`;
            expect(maxName).toHaveLength(255);
            expect(maxDesc).toHaveLength(255);
            expect(maxBadge).toHaveLength(40);

            // Omit reward_type to verify server default ('cashback_bonus')
            const rawRes = await promoApi.createCampaignRaw(token, {
                name: maxName,
                description: maxDesc,
                date_from: win.dateFrom,
                date_to: win.dateFrom,
                reward_value: '10',
                badge_text: maxBadge,
                client_ids: [storeId],
            });
            expect(rawRes.status).toBe(201);
            const created = rawRes.data as { id: string; reward_type: string; locations_count: number };
            createdIds?.push(created.id);
            expect(created.reward_type).toBe('cashback_bonus');
            expect(created.locations_count).toBe(1);

            const detail = await promoApi.getCampaign(token, created.id);
            expect(detail.name).toBe(maxName);
            expect(detail.description).toBe(maxDesc);
            expect(detail.badge_text).toBe(maxBadge);
            expect(detail.date_from).toBe(win.dateFrom);
            expect(detail.date_to).toBe(win.dateFrom);

            expect(otherStore, 'Expected at least two active stores for client_ids replacement').toBeDefined();
            const otherId = (otherStore as NonNullable<typeof otherStore>).id;
            const replaced = await promoApi.updateCampaign(token, created.id, { client_ids: [otherId] });
            expect(replaced.locations.map((l) => l.id)).toEqual([otherId]);
            const restored = await promoApi.updateCampaign(token, created.id, { client_ids: [storeId] });
            expect(restored.locations.map((l) => l.id)).toEqual([storeId]);
        });

        test('[DSB-PROMO-013] List search (name/desc/literal punctuation), status filter, and limit=1 disjoint pagination', async () => {
            const { baseUrl, email, password } = getDsbBaseAndAdmin();
            const { token } = await new ToworkAuthApi(baseUrl).loginWithEmail(email, password);
            adminToken = token;
            promoApi = new PromoCampaignsApi(baseUrl);
            const storeId = await new DemoTenantApi(baseUrl).requireCampaignTestStore(token);
            const win1 = await findFreeWindowForApi(promoApi, token, 740, 1);
            const win2 = await findFreeWindowForApi(promoApi, token, 760, 1);

            const tokenTag = `SRCH${Date.now().toString(36).slice(-5)}`;
            const c1 = await promoApi.createCampaign(token, {
                name: `${tokenTag} NameHit`,
                description: 'plain text',
                date_from: win1.dateFrom,
                date_to: win1.dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% s1',
                client_ids: [storeId],
            });
            createdIds?.push(c1.id);

            const c2 = await promoApi.createCampaign(token, {
                name: `Other ${tokenTag}`,
                description: `UniqueDesc_${tokenTag}`,
                date_from: win2.dateFrom,
                date_to: win2.dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% s2',
                client_ids: [storeId],
            });
            createdIds?.push(c2.id);

            const byName = await promoApi.listCampaigns(token, { search: `${tokenTag} NameHit` });
            expect(byName.results.map((r) => r.id)).toEqual([c1.id]);

            const byDesc = await promoApi.listCampaigns(token, { search: `UniqueDesc_${tokenTag}` });
            expect(byDesc.results.map((r) => r.id)).toEqual([c2.id]);

            const byStatusAndSearch = await promoApi.listCampaigns(token, {
                status: 'scheduled',
                search: tokenTag,
            });
            expect(byStatusAndSearch.results.map((r) => r.id).sort()).toEqual([c1.id, c2.id].sort());

            // Literal punctuation must not broaden result set
            const punct = await promoApi.listCampaigns(token, { search: `%_'"${tokenTag}` });
            expect(punct.results).toEqual([]);

            // limit=1 disjoint pagination + past-last empty page
            const p1 = await promoApi.listCampaigns(token, { limit: 1, offset: 0, search: tokenTag });
            const p2 = await promoApi.listCampaigns(token, { limit: 1, offset: 1, search: tokenTag });
            const pPast = await promoApi.listCampaigns(token, { limit: 1, offset: 99, search: tokenTag });
            expect(p1.results).toHaveLength(1);
            expect(p2.results).toHaveLength(1);
            expect(p1.results[0]?.id).not.toBe(p2.results[0]?.id);
            expect(pPast.results).toEqual([]);
        });

        test('[DSB-PROMO-014] Adjacent non-overlapping date ranges on the same location both succeed (201)', async () => {
            const { baseUrl, email, password } = getDsbBaseAndAdmin();
            const { token } = await new ToworkAuthApi(baseUrl).loginWithEmail(email, password);
            adminToken = token;
            promoApi = new PromoCampaignsApi(baseUrl);
            const storeId = await new DemoTenantApi(baseUrl).requireCampaignTestStore(token);
            const win = await findFreeWindowForApi(promoApi, token, 800, 6);
            const baseMs = Date.parse(`${win.dateFrom}T12:00:00Z`);

            const d1From = win.dateFrom;
            const d1To = formatKyivIsoDate(2, baseMs);
            const d2From = formatKyivIsoDate(3, baseMs);
            const d2To = formatKyivIsoDate(5, baseMs);
            const a = await promoApi.createCampaign(token, {
                name: `AQA AdjA ${Date.now().toString(36).slice(-4)}`,
                date_from: d1From,
                date_to: d1To,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% adj1',
                client_ids: [storeId],
            });
            createdIds?.push(a.id);

            const b = await promoApi.createCampaign(token, {
                name: `AQA AdjB ${Date.now().toString(36).slice(-4)}`,
                date_from: d2From,
                date_to: d2To,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% adj2',
                client_ids: [storeId],
            });
            createdIds?.push(b.id);

            expect(a.status).toBe('scheduled');
            expect(b.status).toBe('scheduled');
        });

        test('[DSB-PROMO-015] Mobile API feed/detail/shifts/invites reflect scheduled badge, clear on deactivate, and restore on activate', async ({
            cleanup,
        }) => {
            const setup = await createDsbBadgeSetup(cleanup);
            const badgeText = `+10% api ${setup.token}`;
            const camp = await setup.campaign(badgeText);
            const order = await setup.order();
            const invited = await setup.invite(order);
            const mobileClient = new HttpClient(setup.ctx.env.apiUrl);
            const mobileHeaders = { Authorization: `Bearer ${setup.ctx.contractorToken}` };

            // 1. Invite surface
            assertPromoFields(invited.order, { id: camp.id, badge: badgeText });

            // 2. Open feed surface (/v2/orders/order/open/)
            const feedRes = await mobileClient.get<{ results?: Array<{ id: string }> }>('/v2/orders/order/open/', {
                headers: mobileHeaders,
                query: { limit: 100 },
            });
            expect(feedRes.status).toBe(200);
            const feedItems = extractOpenFeedItems(feedRes.data);
            const feedOrder = feedItems.find((item: { id: string }) => item.id === order.id);
            expect(feedOrder, `Expected order ${order.id} in mobile open feed`).toBeDefined();
            assertPromoFields(feedOrder, { id: camp.id, badge: badgeText });

            // 3. Detail & shifts surfaces
            assertPromoFields(await setup.getOrderPromo(order.id), { id: camp.id, badge: badgeText });
            const shiftsOn = await setup.listShiftPromos(order.id);
            expect(shiftsOn.length).toBeGreaterThan(0);
            for (const s of shiftsOn) {
                assertPromoFields(s, { id: camp.id, badge: badgeText });
            }

            // 4. Deactivate clears badge on detail & invites
            await setup.ctx.promoCampaignsApi.deactivateCampaign(setup.ctx.adminToken, camp.id);
            assertPromoFields(await setup.getOrderPromo(order.id), null);
            const invitesOff = await setup.ctx.invitesApi.listMobileInviteOrders(setup.ctx.contractorToken);
            const invitedOff = invitesOff.find((row) => row.invite_id === invited.id);
            expect(invitedOff, `Expected invite ${invited.id} after deactivation`).toBeDefined();
            assertPromoFields((invitedOff as NonNullable<typeof invitedOff>).order, null);

            // 5. Reactivate restores badge
            await setup.ctx.promoCampaignsApi.activateCampaign(setup.ctx.adminToken, camp.id);
            assertPromoFields(await setup.getOrderPromo(order.id), { id: camp.id, badge: badgeText });
        });

        test('[DSB-PROMO-016] Report & XLSX export return valid ZIP workbook for Agent/Admin and 404 for unknown ID', async () => {
            const env = requireDsbBillingWebEnv();
            const auth = new ToworkAuthApi(env.apiUrl);
            const [{ token }, { token: agentToken }] = await Promise.all([
                auth.loginWithEmail(env.adminEmail, env.adminPassword),
                auth.loginWithEmail(env.agentEmail, env.agentPassword),
            ]);
            adminToken = token;
            promoApi = new PromoCampaignsApi(env.apiUrl);
            const storeId = await new DemoTenantApi(env.apiUrl).requireCampaignTestStore(token);
            const win = await findFreeWindowForApi(promoApi, token, 840, 2);

            const camp = await promoApi.createCampaign(token, {
                name: `AQA Export ${Date.now().toString(36).slice(-4)}`,
                date_from: win.dateFrom,
                date_to: win.dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% xls',
                client_ids: [storeId],
            });
            createdIds?.push(camp.id);

            for (const roleToken of [token, agentToken]) {
                const report = await promoApi.getReport(roleToken, camp.id);
                expect(report.totals.shifts).toBe(0);
                expect(report.results).toEqual([]);

                const exportRes = await promoApi.exportReportRaw(roleToken, camp.id);
                expect(exportRes.status).toBe(200);
                expect(exportRes.headers.get('content-type') ?? '').toContain('spreadsheetml.sheet');
                const bytes = new Uint8Array(await exportRes.arrayBuffer());
                // Valid XLSX is a ZIP archive starting with PK\x03\x04
                expect(bytes.byteLength).toBeGreaterThan(100);
                expect([bytes[0], bytes[1], bytes[2], bytes[3]]).toEqual([0x50, 0x4b, 0x03, 0x04]);
            }

            const unknownId = '00000000-0000-4000-8000-000000000099';
            expect((await promoApi.getCampaignRaw(token, unknownId)).status).toBe(404);
            expect((await promoApi.getReportRaw(token, unknownId)).status).toBe(404);
        });
    }
);
