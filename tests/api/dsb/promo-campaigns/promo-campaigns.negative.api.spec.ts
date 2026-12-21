import { expect, test } from '@playwright/test';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';
import { randomUUID } from 'node:crypto';
import { requireDsbBillingWebEnv } from '@config/env.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';
import { PromoCampaignsApi } from '@shared/api/dsb/promoCampaignsApi.js';
import { formatKyivIsoDate } from '@shared/helpers/dsbCampaignWebCases.js';
import { findFreeWindowForApi } from '@shared/helpers/dsbCampaignWebSetup.js';
import {
    getBaseUrl,
    getAdminCreds,
    getContractorCreds,
    trackUnexpectedCreatedId,
} from '@tests/api/dsb/promo-campaigns/support/promo-campaigns.negative.api.support.js';

test.describe(
    'DSB Promo Campaigns API (Negative Security Smoke) — https://redmine.eco-n-tech.co.uk/issues/23656',
    {
        tag: [
            '@dsb_crm_api', // Product/Layer
            '@prod', // Env
            '@prod_safe', // Safety
            '@smoke', // Level
            '@negative', // Type
            '@security', // Type
            '@orders', // Feature
        ],
    },
    () => {
        test('[DSB-PROMO-003] Blocks unauthenticated (401) and contractor (403) access to promo campaigns', async () => {
            const baseUrl = getBaseUrl();
            const promoApi = new PromoCampaignsApi(baseUrl);

            const anonRes = await promoApi.listCampaignsRaw();
            expect(anonRes.status).toBe(401);

            const invalidRes = await promoApi.listCampaignsRaw('invalid.jwt.token');
            expect(invalidRes.status).toBe(401);

            const contractor = getContractorCreds();
            const auth = new ToworkAuthApi(baseUrl);
            const { token: contractorToken } = await auth.loginContractorWithOtp(contractor.phone, contractor.otp);
            const contractorRes = await promoApi.listCampaignsRaw(contractorToken);
            expect(contractorRes.status).toBe(403);
        });
    }
);

test.describe(
    'DSB Promo Campaigns API (Negative Boundary Smoke) — https://redmine.eco-n-tech.co.uk/issues/23656',
    {
        tag: [
            '@dsb_crm_api', // Product/Layer
            '@prod', // Env
            '@mutating', // Safety
            '@smoke', // Level
            '@negative', // Type
            '@boundary', // Type
            '@orders', // Feature
        ],
    },
    () => {
        let smokeCreatedIds: string[] | undefined;
        let smokePromoApi: PromoCampaignsApi | undefined;
        let smokeAdminToken: string | undefined;

        test.beforeEach(() => {
            smokeCreatedIds = [];
        });

        test.afterEach(async () => {
            const ids = smokeCreatedIds ?? [];
            while (ids.length > 0 && smokeAdminToken && smokePromoApi) {
                const id = ids.pop();
                if (!id) continue;
                const res = await smokePromoApi.deleteCampaignRaw(smokeAdminToken, id);
                expect([204, 404]).toContain(res.status);
            }
        });

        test('[DSB-PROMO-004] Rejects badge_text > 40 chars, empty client_ids, and reversed date range with 400', async () => {
            const baseUrl = getBaseUrl();
            const admin = getAdminCreds();

            const auth = new ToworkAuthApi(baseUrl);
            const { token } = await auth.loginWithEmail(admin.email, admin.password);
            smokeAdminToken = token;
            const demoApi = new DemoTenantApi(baseUrl);
            const companyId = await demoApi.requireCampaignTestStore(token);

            const promoApi = new PromoCampaignsApi(baseUrl);
            smokePromoApi = promoApi;

            const longBadgeRes = await promoApi.createCampaignRaw(token, {
                name: 'Invalid Badge Length',
                date_from: '2029-07-01',
                date_to: '2029-07-03',
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: 'A'.repeat(41),
                client_ids: [companyId],
            });
            trackUnexpectedCreatedId(longBadgeRes, smokeCreatedIds);
            expect(longBadgeRes.status).toBe(400);

            const emptyClientsRes = await promoApi.createCampaignRaw(token, {
                name: 'Invalid Empty Clients',
                date_from: '2029-07-01',
                date_to: '2029-07-03',
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% бонус',
                client_ids: [],
            });
            trackUnexpectedCreatedId(emptyClientsRes, smokeCreatedIds);
            expect(emptyClientsRes.status).toBe(400);

            const reversedDatesRes = await promoApi.createCampaignRaw(token, {
                name: 'Invalid Reversed Dates',
                date_from: '2029-07-10',
                date_to: '2029-07-01',
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% бонус',
                client_ids: [companyId],
            });
            trackUnexpectedCreatedId(reversedDatesRes, smokeCreatedIds);
            expect(reversedDatesRes.status).toBe(400);
        });
    }
);

test.describe(
    'DSB Promo Campaigns API (Negative Conflicts & Locks) — https://redmine.eco-n-tech.co.uk/issues/23656',
    {
        tag: [
            '@dsb_crm_api', // Product/Layer
            '@mutating', // Safety
            '@regression', // Level
            '@negative', // Type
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

        test('[DSB-PROMO-006] Rejects overlapping dates on same location with 400 conflict details and preserves original', async () => {
            const baseUrl = getBaseUrl();
            const admin = getAdminCreds();
            const { token } = await new ToworkAuthApi(baseUrl).loginWithEmail(admin.email, admin.password);
            adminToken = token;
            promoApi = new PromoCampaignsApi(baseUrl);
            const storeId = await new DemoTenantApi(baseUrl).requireCampaignTestStore(token);

            const stamp = Date.now().toString().slice(-5);
            const win = await findFreeWindowForApi(promoApi, token, 500, 4);
            const original = await promoApi.createCampaign(token, {
                name: `AQA ConflictBase ${stamp}`,
                date_from: win.dateFrom,
                date_to: win.dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% base',
                client_ids: [storeId],
            });
            createdIds?.push(original.id);

            const overlapRes = await promoApi.createCampaignRaw(token, {
                name: `AQA ConflictAttempt ${stamp}`,
                date_from: win.dateFrom,
                date_to: win.dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% dup',
                client_ids: [storeId],
            });
            trackUnexpectedCreatedId(overlapRes, createdIds);
            expect(overlapRes.status).toBe(400);
            const body = overlapRes.data as {
                conflicts?: Array<{ client_id: string; campaign_id: string }>;
            };
            expect(body.conflicts).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        client_id: storeId,
                        campaign_id: original.id,
                    }),
                ])
            );

            const after = await promoApi.getCampaign(token, original.id);
            expect(after.name).toBe(original.name);
            expect(after.date_from).toBe(win.dateFrom);
            expect(after.date_to).toBe(win.dateTo);
        });

        test('[DSB-PROMO-007] Finished campaign rejects DELETE, PATCH, activate, and deactivate with 400 and stays unchanged', async () => {
            const baseUrl = getBaseUrl();
            const admin = getAdminCreds();
            const { token } = await new ToworkAuthApi(baseUrl).loginWithEmail(admin.email, admin.password);
            adminToken = token;
            promoApi = new PromoCampaignsApi(baseUrl);

            const list = await promoApi.listCampaigns(token, { limit: 100 });
            const finished = list.results.find((c) => c.status === 'finished');
            expect(finished, 'Expected at least one finished campaign on dev').toBeDefined();
            const targetId = (finished as NonNullable<typeof finished>).id;
            const before = await promoApi.getCampaign(token, targetId);

            expect((await promoApi.deleteCampaignRaw(token, targetId)).status).toBe(400);
            expect((await promoApi.updateCampaignRaw(token, targetId, { name: 'Forbidden Edit' })).status).toBe(400);
            expect((await promoApi.activateCampaignRaw(token, targetId)).status).toBe(400);
            expect((await promoApi.deactivateCampaignRaw(token, targetId)).status).toBe(400);

            const after = await promoApi.getCampaign(token, targetId);
            expect(after.name).toBe(before.name);
            expect(after.status).toBe('finished');
            expect(after.is_active).toBe(before.is_active);
        });

        test('[DSB-PROMO-008] Agent can read campaigns/report but receives 403 on all mutations', async () => {
            const env = requireDsbBillingWebEnv();
            const auth = new ToworkAuthApi(env.apiUrl);
            const [{ token: aToken }, { token: agentToken }] = await Promise.all([
                auth.loginWithEmail(env.adminEmail, env.adminPassword),
                auth.loginWithEmail(env.agentEmail, env.agentPassword),
            ]);
            adminToken = aToken;
            promoApi = new PromoCampaignsApi(env.apiUrl);
            const storeId = await new DemoTenantApi(env.apiUrl).requireCampaignTestStore(aToken);
            const win = await findFreeWindowForApi(promoApi, aToken, 560, 2);

            const seeded = await promoApi.createCampaign(aToken, {
                name: `AQA AgentRBAC ${Date.now().toString().slice(-5)}`,
                date_from: win.dateFrom,
                date_to: win.dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% ro',
                client_ids: [storeId],
            });
            createdIds?.push(seeded.id);

            expect((await promoApi.listCampaignsRaw(agentToken, { limit: 10 })).status).toBe(200);
            expect((await promoApi.getCampaignRaw(agentToken, seeded.id)).status).toBe(200);

            const agentCreateRes = await promoApi.createCampaignRaw(agentToken, {
                name: 'Agent Forbidden Create',
                date_from: win.dateFrom,
                date_to: win.dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% no',
                client_ids: [storeId],
            });
            trackUnexpectedCreatedId(agentCreateRes, createdIds);
            expect(agentCreateRes.status).toBe(403);
            expect((await promoApi.updateCampaignRaw(agentToken, seeded.id, { name: 'Forbidden' })).status).toBe(403);
            expect((await promoApi.deactivateCampaignRaw(agentToken, seeded.id)).status).toBe(403);
            expect((await promoApi.activateCampaignRaw(agentToken, seeded.id)).status).toBe(403);
            expect((await promoApi.deleteCampaignRaw(agentToken, seeded.id)).status).toBe(403);

            const after = await promoApi.getCampaign(aToken, seeded.id);
            expect(after.name).toBe(seeded.name);
        });

        test('[DSB-PROMO-009] Disabled-after-start campaign rejects DELETE, reactivate, and locked-field PATCH with 400', async () => {
            const baseUrl = getBaseUrl();
            const admin = getAdminCreds();
            const { token } = await new ToworkAuthApi(baseUrl).loginWithEmail(admin.email, admin.password);
            adminToken = token;
            promoApi = new PromoCampaignsApi(baseUrl);

            const todayKyiv = formatKyivIsoDate(0);
            const list = await promoApi.listCampaigns(token, { limit: 100 });
            const disabledStarted = list.results.find((c) => c.status === 'disabled' && c.date_from <= todayKyiv);
            expect(
                disabledStarted,
                `Expected at least one disabled-after-start campaign (date_from <= ${todayKyiv}) on dev`
            ).toBeDefined();
            const targetId = (disabledStarted as NonNullable<typeof disabledStarted>).id;
            const before = await promoApi.getCampaign(token, targetId);

            const delRes = await promoApi.deleteCampaignRaw(token, targetId);
            expect(delRes.status).toBe(400);
            expect(JSON.stringify(delRes.data)).toContain('cannot be deleted');

            expect((await promoApi.activateCampaignRaw(token, targetId)).status).toBe(400);
            expect((await promoApi.updateCampaignRaw(token, targetId, { badge_text: '+99% blocked' })).status).toBe(
                400
            );
            expect((await promoApi.updateCampaignRaw(token, targetId, { date_from: '2029-12-01' })).status).toBe(400);

            const after = await promoApi.getCampaign(token, targetId);
            expect(after.status).toBe('disabled');
            expect(after.is_active).toBe(false);
            expect(after.badge_text).toBe(before.badge_text);
            expect(after.date_from).toBe(before.date_from);
            expect(after.date_to).toBe(before.date_to);
            expect(after.name).toBe(before.name);
        });

        test('[DSB-PROMO-010] Active campaign locks DELETE/immutable fields (400), name>255 rejected (400), and HR blocked (403)', async () => {
            const env = requireDsbBillingWebEnv();
            const auth = new ToworkAuthApi(env.apiUrl);
            const { token } = await auth.loginWithEmail(env.adminEmail, env.adminPassword);
            adminToken = token;
            promoApi = new PromoCampaignsApi(env.apiUrl);
            const storeId = await new DemoTenantApi(env.apiUrl).requireCampaignTestStore(token);
            const win = await findFreeWindowForApi(promoApi, token, 620, 2);

            // 1. Name > 255 chars rejected with 400 (with AP-007 cleanup guard)
            const longNameRes = await promoApi.createCampaignRaw(token, {
                name: 'N'.repeat(256),
                date_from: win.dateFrom,
                date_to: win.dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% bva',
                client_ids: [storeId],
            });
            trackUnexpectedCreatedId(longNameRes, createdIds);
            expect(longNameRes.status).toBe(400);

            // 2. Active campaign rejects DELETE and immutable-field PATCH (date_from, badge_text, reward_value)
            const list = await promoApi.listCampaigns(token, { limit: 100 });
            const active = list.results.find((c) => c.status === 'active');
            expect(active, 'Expected at least one active campaign on dev').toBeDefined();
            const activeId = (active as NonNullable<typeof active>).id;
            const before = await promoApi.getCampaign(token, activeId);

            expect((await promoApi.deleteCampaignRaw(token, activeId)).status).toBe(400);
            expect((await promoApi.updateCampaignRaw(token, activeId, { date_from: '2029-12-01' })).status).toBe(400);
            expect((await promoApi.updateCampaignRaw(token, activeId, { badge_text: '+99% lock' })).status).toBe(400);
            expect((await promoApi.updateCampaignRaw(token, activeId, { reward_value: '99' })).status).toBe(400);

            const after = await promoApi.getCampaign(token, activeId);
            expect(after.status).toBe('active');
            expect(after.date_from).toBe(before.date_from);
            expect(after.badge_text).toBe(before.badge_text);
            expect(after.reward_value).toBe(before.reward_value);

            // 3. HR role blocked (403) on list and create
            const { token: hrToken } = await auth.loginHrWithOtp(env.hrPhone, env.hrOtp);
            expect((await promoApi.listCampaignsRaw(hrToken, { limit: 5 })).status).toBe(403);
            const hrCreateRes = await promoApi.createCampaignRaw(hrToken, {
                name: 'HR Forbidden Create',
                date_from: win.dateFrom,
                date_to: win.dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% hr',
                client_ids: [storeId],
            });
            trackUnexpectedCreatedId(hrCreateRes, createdIds);
            expect(hrCreateRes.status).toBe(403);
        });

        test('[DSB-PROMO-012] Negative BVA: empty required fields, desc>255, bad reward_type/value, malformed/nil/101 client_ids return 400', async () => {
            const baseUrl = getBaseUrl();
            const admin = getAdminCreds();
            const { token } = await new ToworkAuthApi(baseUrl).loginWithEmail(admin.email, admin.password);
            adminToken = token;
            promoApi = new PromoCampaignsApi(baseUrl);
            const storeId = await new DemoTenantApi(baseUrl).requireCampaignTestStore(token);
            const win = await findFreeWindowForApi(promoApi, token, 900, 2);

            const basePayload = {
                name: 'AQA NegBVA',
                description: 'valid',
                date_from: win.dateFrom,
                date_to: win.dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% bva',
                client_ids: [storeId],
            };

            const invalidCases: Array<{ key: string; payload: Record<string, unknown> }> = [
                { key: 'name', payload: { ...basePayload, name: '' } },
                { key: 'name', payload: { ...basePayload, name: undefined } },
                { key: 'date_from', payload: { ...basePayload, date_from: undefined } },
                { key: 'badge_text', payload: { ...basePayload, badge_text: '' } },
                { key: 'description', payload: { ...basePayload, description: 'D'.repeat(256) } },
                { key: 'reward_type', payload: { ...basePayload, reward_type: 'invalid_reward' } },
                { key: 'reward_value', payload: { ...basePayload, reward_value: 'not-a-number' } },
                { key: 'client_ids', payload: { ...basePayload, client_ids: undefined } },
                { key: 'client_ids', payload: { ...basePayload, client_ids: ['not-a-uuid'] } },
                {
                    key: 'client_ids',
                    payload: { ...basePayload, client_ids: ['00000000-0000-0000-0000-000000000000'] },
                },
                {
                    key: 'client_ids',
                    payload: { ...basePayload, client_ids: Array.from({ length: 101 }, () => randomUUID()) },
                },
            ];

            for (const { key, payload } of invalidCases) {
                const res = await promoApi.createCampaignRaw(token, payload);
                trackUnexpectedCreatedId(res, createdIds);
                expect(res.status, `Expected 400 for key "${key}"`).toBe(400);
                expect(res.data as Record<string, unknown>, `Expected keyed error for "${key}"`).toHaveProperty(key);
                assertNoServerInfoLeak(res.data);
            }
        });

        test('[DSB-PROMO-017] Read-only fields cannot be forged on POST/PATCH and active campaign conflicts today with exact IDs', async () => {
            const baseUrl = getBaseUrl();
            const admin = getAdminCreds();
            const { token } = await new ToworkAuthApi(baseUrl).loginWithEmail(admin.email, admin.password);
            adminToken = token;
            promoApi = new PromoCampaignsApi(baseUrl);
            const storeId = await new DemoTenantApi(baseUrl).requireCampaignTestStore(token);
            const win = await findFreeWindowForApi(promoApi, token, 940, 2);

            const forgedRes = await promoApi.createCampaignRaw(token, {
                name: `AQA Forged ${Date.now().toString(36).slice(-4)}`,
                date_from: win.dateFrom,
                date_to: win.dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% ro',
                client_ids: [storeId],
                status: 'finished',
                is_active: false,
                locations_count: 99,
                shifts_count: 42,
            });
            trackUnexpectedCreatedId(forgedRes, createdIds);
            expect(forgedRes.status).toBe(201);
            const forged = forgedRes.data as {
                id: string;
                status: string;
                is_active: boolean;
                locations_count: number;
                shifts_count: number;
            };
            expect(forged.status).toBe('scheduled');
            expect(forged.is_active).toBe(true);
            expect(forged.locations_count).toBe(1);
            expect(forged.shifts_count).toBe(0);

            const forgedPatchRes = await promoApi.updateCampaignRaw(token, forged.id, {
                name: `AQA ForgedUpd ${Date.now().toString(36).slice(-4)}`,
                status: 'finished',
                is_active: false,
                locations_count: 88,
                shifts_count: 77,
            });
            expect(forgedPatchRes.status).toBe(200);
            const afterPatch = await promoApi.getCampaign(token, forged.id);
            expect(afterPatch.status).toBe('scheduled');
            expect(afterPatch.is_active).toBe(true);
            expect(afterPatch.locations_count).toBe(1);
            expect(afterPatch.shifts_count).toBe(0);

            // Active campaign covering today blocks overlapping today campaign with exact conflict pair
            const today = formatKyivIsoDate(0);
            const list = await promoApi.listCampaigns(token, { limit: 100 });
            const activeToday = list.results.find((c) => c.status === 'active' && c.locations_count > 0);
            expect(activeToday, 'Expected an active campaign with locations covering today').toBeDefined();
            const activeDetail = await promoApi.getCampaign(token, (activeToday as NonNullable<typeof activeToday>).id);
            const activeLocId = (activeDetail.locations[0] as NonNullable<(typeof activeDetail.locations)[0]>).id;
            const overlapTodayRes = await promoApi.createCampaignRaw(token, {
                name: 'AQA OverlapActiveToday',
                date_from: today,
                date_to: today,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% conflict',
                client_ids: [activeLocId],
            });
            trackUnexpectedCreatedId(overlapTodayRes, createdIds);
            expect(overlapTodayRes.status).toBe(400);
            const overlapBody = overlapTodayRes.data as {
                conflicts?: Array<{ client_id: string; campaign_id: string }>;
            };
            expect(overlapBody.conflicts).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({
                        client_id: activeLocId,
                        campaign_id: activeDetail.id,
                    }),
                ])
            );
        });
    }
);
