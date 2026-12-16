import { expect, test } from '@shared/fixtures/apiTest.js';
import {
    formatKyivIsoDate,
    formatKyivPromoMonth,
    getCurrentMonthShiftDate,
    PROMO_CAMPAIGN_MAX_BADGE_LENGTH,
    PROMO_CAMPAIGN_MAX_LOCATIONS,
} from '@shared/helpers/dsbPromoCases.js';
import {
    createEphemeralPromoLocations,
    initDsbPromoActors,
    registerCampaignCleanup,
    snapshotAndRestoreMonthPromotions,
} from '@shared/helpers/dsbPromoSetup.js';
import { createDsbShiftForRating } from '@shared/helpers/dsbShiftRatingFlow.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { parseXlsxBuffer } from '@shared/helpers/xlsxReader.js';

test.describe('DSB Tenant Promo Campaigns API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23656', () => {
    test.describe.configure({ mode: 'serial' });

    test(
        '[DSB-CAMPAIGN-001] Scheduled campaign full CRUD lifecycle: POST -> GET -> PATCH (all fields + round-trip) -> deactivate -> activate -> DELETE (204)',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@smoke', // Level
                '@positive', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const [loc1, loc2] = await createEphemeralPromoLocations(ctx, cleanup, 2, { runTag });

            const dateFrom = formatKyivIsoDate(15);
            const dateTo = formatKyivIsoDate(18);
            const created = await ctx.promoCampaignsApi.create({
                name: `AQA Campaign ${runTag}`,
                description: `Desc ${runTag}`,
                date_from: dateFrom,
                date_to: dateTo,
                reward_type: 'cashback_bonus',
                reward_value: '10.00',
                badge_text: '+10 кешбек бонусів',
                client_ids: [loc1.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, created.id);

            expect(created.status).toBe('scheduled');
            expect(created.is_active).toBe(true);
            expect(created.locations_count).toBe(1);
            expect(created.shifts_count).toBe(0);
            expect(created.locations.map((l) => l.id)).toEqual([loc1.id]);

            const fetched = await ctx.promoCampaignsApi.getDetail(created.id);
            expect(fetched.name).toBe(`AQA Campaign ${runTag}`);
            expect(fetched.badge_text).toBe('+10 кешбек бонусів');

            // Before start: all fields editable including locations, dates, reward_value, badge_text
            const newDateFrom = formatKyivIsoDate(16);
            const newDateTo = formatKyivIsoDate(20);
            const patched = await ctx.promoCampaignsApi.patch(created.id, {
                name: `AQA Campaign Edited ${runTag}`,
                description: `Edited ${runTag}`,
                date_from: newDateFrom,
                date_to: newDateTo,
                reward_value: '15.00',
                badge_text: '+15 бонусів',
                client_ids: [loc1.id, loc2.id],
            });
            expect(patched.name).toBe(`AQA Campaign Edited ${runTag}`);
            expect(patched.date_from).toBe(newDateFrom);
            expect(patched.date_to).toBe(newDateTo);
            expect(Number(patched.reward_value)).toBe(15);
            expect(patched.badge_text).toBe('+15 бонусів');
            expect(patched.locations_count).toBe(2);

            // Round-trip back to original single location + idempotent re-send
            const roundTrip = await ctx.promoCampaignsApi.patch(created.id, {
                client_ids: [loc1.id],
                badge_text: '+10 кешбек бонусів',
            });
            expect(roundTrip.locations_count).toBe(1);
            expect(roundTrip.badge_text).toBe('+10 кешбек бонусів');

            // Deactivate and re-activate before start
            const deactivated = await ctx.promoCampaignsApi.deactivate(created.id);
            expect(deactivated.status).toBe('disabled');
            expect(deactivated.is_active).toBe(false);

            const reactivated = await ctx.promoCampaignsApi.activate(created.id);
            expect(reactivated.status).toBe('scheduled');
            expect(reactivated.is_active).toBe(true);

            // Delete before start -> 204, then GET -> 404
            await ctx.promoCampaignsApi.delete(created.id);
            const afterDel = await ctx.promoCampaignsApi.getDetailRaw(created.id);
            expect(afterDel.status).toBe(404);
        }
    );

    test(
        '[DSB-CAMPAIGN-002] GET /v1/tenants/promo-campaigns/ search (name/description), status filter & pagination verify recall + precision',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@positive', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const [loc1, loc2, loc3] = await createEphemeralPromoLocations(ctx, cleanup, 3, { runTag });

            const nameToken = `NTOK${runTag}`;
            const descToken = `DTOK${runTag}`;
            const cScheduled = await ctx.promoCampaignsApi.create({
                name: `Promo ${nameToken}`,
                description: `General ${runTag}`,
                date_from: formatKyivIsoDate(21),
                date_to: formatKyivIsoDate(23),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc1.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, cScheduled.id);

            const cActive = await ctx.promoCampaignsApi.create({
                name: `Other ${runTag}`,
                description: `Special ${descToken}`,
                date_from: formatKyivIsoDate(0),
                date_to: formatKyivIsoDate(2),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc2.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, cActive.id);

            const cDisabled = await ctx.promoCampaignsApi.create({
                name: `Disabled ${runTag}`,
                description: `Off ${runTag}`,
                date_from: formatKyivIsoDate(24),
                date_to: formatKyivIsoDate(26),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc3.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, cDisabled.id);
            await ctx.promoCampaignsApi.deactivate(cDisabled.id);

            // Search by name (case-insensitive) — Recall + Precision
            const byName = await ctx.promoCampaignsApi.list({ search: nameToken.toLowerCase() });
            expect(byName.results.some((c) => c.id === cScheduled.id)).toBe(true);
            expect(
                byName.results.every((c) =>
                    `${c.name} ${c.description ?? ''}`.toLowerCase().includes(nameToken.toLowerCase())
                )
            ).toBe(true);

            // Search by description — Recall + Precision
            const byDesc = await ctx.promoCampaignsApi.list({ search: descToken });
            expect(byDesc.results.some((c) => c.id === cActive.id)).toBe(true);
            expect(
                byDesc.results.every((c) =>
                    `${c.name} ${c.description ?? ''}`.toLowerCase().includes(descToken.toLowerCase())
                )
            ).toBe(true);

            // Status filters — Recall + Precision
            const onlyActive = await ctx.promoCampaignsApi.list({ status: 'active', search: runTag });
            expect(onlyActive.results.some((c) => c.id === cActive.id)).toBe(true);
            expect(onlyActive.results.every((c) => c.status === 'active')).toBe(true);

            const onlyDisabled = await ctx.promoCampaignsApi.list({ status: 'disabled', search: runTag });
            expect(onlyDisabled.results.some((c) => c.id === cDisabled.id)).toBe(true);
            expect(onlyDisabled.results.every((c) => c.status === 'disabled')).toBe(true);

            // Non-matching search -> 0 results
            const noMatch = await ctx.promoCampaignsApi.list({ search: `NOMATCH_${runTag}_XYZ` });
            expect(noMatch.results).toHaveLength(0);

            // Pagination non-overlap
            const page0 = await ctx.promoCampaignsApi.list({ search: runTag, limit: 1, offset: 0 });
            const page1 = await ctx.promoCampaignsApi.list({ search: runTag, limit: 1, offset: 1 });
            expect(page0.results).toHaveLength(1);
            expect(page1.results).toHaveLength(1);
            expect(page0.results[0].id).not.toBe(page1.results[0].id);

            // Agent read-only GET succeeds (200)
            const agentList = await ctx.promoCampaignsApi.list({ search: runTag }, ctx.agentToken);
            expect(agentList.results.length).toBeGreaterThanOrEqual(3);
        }
    );

    test(
        '[DSB-CAMPAIGN-003] Positive BVA limits: 100 active locations, single-day range (date_from === date_to), 40-char badge_text, 255-char name/description',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@boundary', // Type
                '@positive', // Type
            ],
        },
        async ({ cleanup }) => {
            test.setTimeout(180_000);
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-5);
            const locations = await createEphemeralPromoLocations(ctx, cleanup, PROMO_CAMPAIGN_MAX_LOCATIONS, {
                runTag,
            });

            const singleDay = formatKyivIsoDate(40);
            const maxName = `N${runTag}_${'X'.repeat(255 - `N${runTag}_`.length)}`;
            const maxDesc = 'D'.repeat(255);
            const maxBadge = 'Б'.repeat(PROMO_CAMPAIGN_MAX_BADGE_LENGTH);

            const created = await ctx.promoCampaignsApi.create({
                name: maxName,
                description: maxDesc,
                date_from: singleDay,
                date_to: singleDay,
                reward_type: 'cashback_bonus',
                reward_value: '10.50',
                badge_text: maxBadge,
                client_ids: locations.map((l) => l.id),
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, created.id);

            expect(created.locations_count).toBe(PROMO_CAMPAIGN_MAX_LOCATIONS);
            expect(created.locations).toHaveLength(PROMO_CAMPAIGN_MAX_LOCATIONS);
            expect(created.date_from).toBe(singleDay);
            expect(created.date_to).toBe(singleDay);
            expect(created.badge_text).toBe(maxBadge);
            expect(created.name).toBe(maxName);
            expect(created.description).toBe(maxDesc);
        }
    );

    test(
        '[DSB-CAMPAIGN-004] Non-overlapping adjacent dates succeed, deleting scheduled frees dates, and deactivating active today frees tomorrow+',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@positive', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const [loc] = await createEphemeralPromoLocations(ctx, cleanup, 1, { runTag });

            // Adjacent ranges [D+30..D+32] and [D+33..D+35]
            const c1 = await ctx.promoCampaignsApi.create({
                name: `Adj1 ${runTag}`,
                date_from: formatKyivIsoDate(30),
                date_to: formatKyivIsoDate(32),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, c1.id);

            const c2 = await ctx.promoCampaignsApi.create({
                name: `Adj2 ${runTag}`,
                date_from: formatKyivIsoDate(33),
                date_to: formatKyivIsoDate(35),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, c2.id);
            expect(c2.id).toBeTruthy();

            // Delete scheduled c1 -> immediately reuse [D+30..D+32]
            await ctx.promoCampaignsApi.delete(c1.id);
            const c1Reused = await ctx.promoCampaignsApi.create({
                name: `Reused ${runTag}`,
                date_from: formatKyivIsoDate(30),
                date_to: formatKyivIsoDate(32),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, c1Reused.id);
            expect(c1Reused.id).toBeTruthy();

            // Active campaign [today..D+5] deactivated today frees [D+1..D+5]
            const activeC = await ctx.promoCampaignsApi.create({
                name: `ActiveDeact ${runTag}`,
                date_from: formatKyivIsoDate(0),
                date_to: formatKyivIsoDate(5),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, activeC.id);
            await ctx.promoCampaignsApi.deactivate(activeC.id);

            const tomorrowC = await ctx.promoCampaignsApi.create({
                name: `TomorrowFree ${runTag}`,
                date_from: formatKyivIsoDate(1),
                date_to: formatKyivIsoDate(5),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, tomorrowC.id);
            expect(tomorrowC.status).toBe('scheduled');
        }
    );

    test(
        '[DSB-CAMPAIGN-005] Active campaign allows PATCH name, description, extending date_to, and adding locations; disabled-after-start allows name & description',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@smoke', // Level
                '@positive', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const [loc1, loc2] = await createEphemeralPromoLocations(ctx, cleanup, 2, { runTag });

            const activeC = await ctx.promoCampaignsApi.create({
                name: `Active ${runTag}`,
                description: 'Initial',
                date_from: formatKyivIsoDate(0),
                date_to: formatKyivIsoDate(3),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc1.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, activeC.id);
            expect(activeC.status).toBe('active');

            const extendedTo = formatKyivIsoDate(6);
            const patchedActive = await ctx.promoCampaignsApi.patch(activeC.id, {
                name: `Active Updated ${runTag}`,
                description: 'Updated while active',
                date_to: extendedTo,
                client_ids: [loc1.id, loc2.id],
            });
            expect(patchedActive.name).toBe(`Active Updated ${runTag}`);
            expect(patchedActive.description).toBe('Updated while active');
            expect(patchedActive.date_to).toBe(extendedTo);
            expect(patchedActive.locations_count).toBe(2);

            const disabledC = await ctx.promoCampaignsApi.deactivate(activeC.id);
            expect(disabledC.status).toBe('disabled');

            const patchedDisabled = await ctx.promoCampaignsApi.patch(activeC.id, {
                name: `Disabled Renamed ${runTag}`,
                description: 'Updated after stop',
            });
            expect(patchedDisabled.name).toBe(`Disabled Renamed ${runTag}`);
            expect(patchedDisabled.description).toBe('Updated after stop');
        }
    );

    test(
        '[DSB-CAMPAIGN-006] Mobile API v2 (open, detail, shifts) exposes is_campaign_promo & promo_badge_text before start (scheduled) and clears on deactivate',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@smoke', // Level
                '@positive', // Type
                '@orders', // Feature
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const hrProfile = await ctx.ordersApi.getHrProfile();
            const contractorCrm = await ctx.tenantsApi.getContractorByPhoneAsAgent(ctx.env.contractorPhone);
            const matchedCategories = await ctx.tenantsApi.resolveStoreMatchingCategories(
                contractorCrm.categories,
                hrProfile.company.id
            );
            const pickedCategory = matchedCategories[0];

            const campDate = formatKyivIsoDate(12);
            const outDate = formatKyivIsoDate(16);
            const badgeText = `+10 кешбек ${runTag}`;

            const campaign = await ctx.promoCampaignsApi.create({
                name: `PreStartBadge ${runTag}`,
                date_from: campDate,
                date_to: formatKyivIsoDate(13),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: badgeText,
                client_ids: [hrProfile.company.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, campaign.id);
            expect(campaign.status).toBe('scheduled');

            const { order: inWindowOrder } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: pickedCategory.id,
                categoryName: pickedCategory.name,
                testId: `DSB-CAMPAIGN-006-IN-${runTag}`,
                hourlyRate: pickedCategory.hourlyRate,
                omitAddresses: true,
                explicitSchedule: { dateStr: campDate, startTime: '10:00', endTime: '14:00' },
            });
            cleanup.register(`Cleanup in-window order ${inWindowOrder.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(inWindowOrder.id);
            });

            const { order: outWindowOrder } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: pickedCategory.id,
                categoryName: pickedCategory.name,
                testId: `DSB-CAMPAIGN-006-OUT-${runTag}`,
                hourlyRate: pickedCategory.hourlyRate,
                omitAddresses: true,
                explicitSchedule: { dateStr: outDate, startTime: '10:00', endTime: '14:00' },
            });
            cleanup.register(`Cleanup out-window order ${outWindowOrder.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(outWindowOrder.id);
            });

            // Visible in v2 open feed BEFORE campaign date_from
            const feedItem = await pollUntil(
                async () => {
                    const page = await ctx.storePromoApi.listMobileOpenOrders(ctx.contractorToken, { limit: 100 });
                    return page.results.find((o) => o.id === inWindowOrder.id) ?? null;
                },
                { timeoutMs: 20_000, intervalMs: 1500, description: `Order ${inWindowOrder.id} in v2 feed` }
            );
            expect(feedItem.is_campaign_promo).toBe(true);
            expect(feedItem.promo_badge_text).toBe(badgeText);
            expect(feedItem.promo_campaign?.id).toBe(campaign.id);
            expect(feedItem.promo_campaign?.reward_type).toBe('cashback_bonus');

            // Visible on v2 detail and v2 shifts
            const v2Detail = await ctx.storePromoApi.getMobileOrderDetail(ctx.contractorToken, inWindowOrder.id);
            expect(v2Detail.is_campaign_promo).toBe(true);
            expect(v2Detail.promo_badge_text).toBe(badgeText);

            const v2Shifts = await ctx.storePromoApi.listMobileOrderShifts(ctx.contractorToken, inWindowOrder.id);
            expect(v2Shifts.length).toBeGreaterThan(0);
            expect(v2Shifts[0].is_campaign_promo).toBe(true);
            expect(v2Shifts[0].promo_badge_text).toBe(badgeText);

            // Out-of-window order has is_campaign_promo: false & null badge
            const outDetail = await ctx.storePromoApi.getMobileOrderDetail(ctx.contractorToken, outWindowOrder.id);
            expect(outDetail.is_campaign_promo).toBe(false);
            expect(outDetail.promo_badge_text).toBeNull();
            expect(outDetail.promo_campaign).toBeNull();

            // Deactivating campaign clears badge immediately
            await ctx.promoCampaignsApi.deactivate(campaign.id);
            const afterDeact = await ctx.storePromoApi.getMobileOrderDetail(ctx.contractorToken, inWindowOrder.id);
            expect(afterDeact.is_campaign_promo).toBe(false);
            expect(afterDeact.promo_badge_text).toBeNull();
            expect(afterDeact.promo_campaign).toBeNull();
        }
    );

    test(
        '[DSB-CAMPAIGN-007] Mobile Invites (/v1/mobile/invites/orders/, /{id}/, /{id}/shifts/) expose promo campaign badge fields',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@positive', // Type
                '@orders', // Feature
            ],
        },
        async ({ cleanup, leaseSlot }) => {
            await leaseSlot('dsb-contractor-1');
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const hrProfile = await ctx.ordersApi.getHrProfile();
            const contractorCrm = await ctx.tenantsApi.getContractorByPhoneAsAgent(ctx.env.contractorPhone);
            const matchedCategories = await ctx.tenantsApi.resolveStoreMatchingCategories(
                contractorCrm.categories,
                hrProfile.company.id
            );
            const pickedCategory = matchedCategories[0];

            const inviteDate = formatKyivIsoDate(14);
            const badgeText = `+10 інвайт ${runTag}`;
            const campaign = await ctx.promoCampaignsApi.create({
                name: `InviteBadge ${runTag}`,
                date_from: inviteDate,
                date_to: inviteDate,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: badgeText,
                client_ids: [hrProfile.company.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, campaign.id);

            const { order } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: pickedCategory.id,
                categoryName: pickedCategory.name,
                testId: `DSB-CAMPAIGN-007-${runTag}`,
                hourlyRate: pickedCategory.hourlyRate,
                omitAddresses: true,
                explicitSchedule: { dateStr: inviteDate, startTime: '10:00', endTime: '14:00' },
            });
            cleanup.register(`Cleanup invited order ${order.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(order.id);
            });

            const invite = await ctx.invitesApi.createInviteAsCrm(order.id, contractorCrm.id);
            const inviteOrders = await ctx.invitesApi.listMobileInviteOrders(ctx.contractorToken);
            const matchedInvite = inviteOrders.find((i) => i.invite_id === invite.invite_id);
            expect(matchedInvite?.order.is_campaign_promo).toBe(true);
            expect(matchedInvite?.order.promo_badge_text).toBe(badgeText);
            expect(matchedInvite?.order.promo_campaign?.id).toBe(campaign.id);

            const inviteDetail = await ctx.invitesApi.getMobileInviteDetail(ctx.contractorToken, invite.invite_id);
            expect(inviteDetail.order.is_campaign_promo).toBe(true);
            expect(inviteDetail.order.promo_badge_text).toBe(badgeText);

            const inviteShifts = await ctx.invitesApi.listMobileInviteShifts(ctx.contractorToken, invite.invite_id);
            expect(inviteShifts.length).toBeGreaterThan(0);
            expect(inviteShifts[0].is_campaign_promo).toBe(true);
            expect(inviteShifts[0].promo_badge_text).toBe(badgeText);
        }
    );

    test(
        '[DSB-CAMPAIGN-008] Orthogonality & Coexistence: campaign badge coexists with +10% is_hot_offer and never alters base rate or shift_cost',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@positive', // Type
                '@orders', // Feature
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const currentMonth = formatKyivPromoMonth(0);
            await snapshotAndRestoreMonthPromotions(ctx.storePromoApi, cleanup, currentMonth);

            const hrProfile = await ctx.ordersApi.getHrProfile();
            const contractorCrm = await ctx.tenantsApi.getContractorByPhoneAsAgent(ctx.env.contractorPhone);
            const matchedCategories = await ctx.tenantsApi.resolveStoreMatchingCategories(
                contractorCrm.categories,
                hrProfile.company.id
            );
            const pickedCategory = matchedCategories[0];
            const baseRateNum = Number(pickedCategory.hourlyRate);
            const expectedPromoNum = Number((baseRateNum * 1.1).toFixed(2));
            const shiftDate = getCurrentMonthShiftDate();

            // Enable monthly +10% store promotion AND create scheduled/active campaign on same store
            await ctx.storePromoApi.put({
                promo_month: currentMonth,
                dry_run: false,
                replace: false,
                shops: [{ client_id: hrProfile.company.id, is_active: true }],
            });

            const campaign = await ctx.promoCampaignsApi.create({
                name: `Coexist ${runTag}`,
                date_from: shiftDate,
                date_to: shiftDate,
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: `+10 разом ${runTag}`,
                client_ids: [hrProfile.company.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, campaign.id);

            const { order } = await ctx.ordersApi.createVacancyAsHr({
                categoryId: pickedCategory.id,
                categoryName: pickedCategory.name,
                testId: `DSB-CAMPAIGN-008-${runTag}`,
                hourlyRate: pickedCategory.hourlyRate,
                omitAddresses: true,
                explicitSchedule: { dateStr: shiftDate, startTime: '18:00', endTime: '22:00' },
            });
            cleanup.register(`Cleanup coexist order ${order.id}`, async () => {
                await ctx.ordersApi.cleanupOrderAsCrm(order.id);
            });

            const mobileDetail = await ctx.storePromoApi.getMobileOrderDetail(ctx.contractorToken, order.id);
            expect(mobileDetail.is_hot_offer).toBe(true);
            expect(Number(mobileDetail.hourly_rate)).toBe(expectedPromoNum);
            expect(mobileDetail.is_campaign_promo).toBe(true);
            expect(mobileDetail.promo_badge_text).toBe(`+10 разом ${runTag}`);

            // Turn off store promo -> hourly_rate returns to base while campaign badge remains true
            await ctx.storePromoApi.put({
                promo_month: currentMonth,
                dry_run: false,
                replace: false,
                shops: [{ client_id: hrProfile.company.id, is_active: false }],
            });
            const campaignOnly = await ctx.storePromoApi.getMobileOrderDetail(ctx.contractorToken, order.id);
            expect(campaignOnly.is_hot_offer).toBe(false);
            expect(Number(campaignOnly.hourly_rate)).toBe(baseRateNum);
            expect(campaignOnly.is_campaign_promo).toBe(true);
        }
    );

    test(
        '[DSB-CAMPAIGN-009] Campaign Report & XLSX Export include confirmed (agreed) shifts with exact math, totals, and Agent read-only export',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@smoke', // Level
                '@positive', // Type
                '@orders', // Feature
            ],
        },
        async ({ cleanup, leaseSlot }) => {
            test.setTimeout(120_000);
            await leaseSlot('dsb-contractor-1');
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const hrProfile = await ctx.ordersApi.getHrProfile();
            const today = formatKyivIsoDate(0);

            // Create active campaign on HR store for today..D+2
            const campaign = await ctx.promoCampaignsApi.create({
                name: `ReportCamp ${runTag}`,
                date_from: today,
                date_to: formatKyivIsoDate(2),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: `+10 звіт ${runTag}`,
                client_ids: [hrProfile.company.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, campaign.id);

            // Seed 1 confirmed (agreed) shift + 1 unconfirmed (applied) decoy shift
            const agreedFlow = await createDsbShiftForRating({
                testId: `DSB-CAMPAIGN-009-AGREED-${runTag}`,
                targetStage: 'agreed',
                cleanup,
                alwaysCleanup: true,
            });
            const appliedDecoy = await createDsbShiftForRating({
                testId: `DSB-CAMPAIGN-009-APPLIED-${runTag}`,
                targetStage: 'applied',
                cleanup,
                alwaysCleanup: true,
            });

            const report = await ctx.promoCampaignsApi.getReport(campaign.id);
            expect(report.results.some((r) => r.contractor_shift_id === agreedFlow.contractorShiftId)).toBe(true);
            expect(report.results.some((r) => r.contractor_shift_id === appliedDecoy.contractorShiftId)).toBe(false);
            expect(report.totals.shifts).toBe(report.count);
            expect(Number(report.totals.paid_hours)).toBeGreaterThan(0);
            expect(report.totals.cost.length).toBeGreaterThan(0);

            const row = report.results.find((r) => r.contractor_shift_id === agreedFlow.contractorShiftId);
            expect(row?.client_id).toBe(hrProfile.company.id);
            expect(row?.condition).toBeTruthy();

            const detail = await ctx.promoCampaignsApi.getDetail(campaign.id);
            expect(detail.shifts_count).toBe(report.totals.shifts);

            // Verify XLSX export for Admin AND Agent (read-only allowed)
            const [adminXlsx, agentXlsx] = await Promise.all([
                ctx.promoCampaignsApi.downloadReportXlsx(campaign.id),
                ctx.promoCampaignsApi.downloadReportXlsx(campaign.id, { tokenOverride: ctx.agentToken }),
            ]);
            expect(adminXlsx.status).toBe(200);
            expect(agentXlsx.status).toBe(200);
            const parsed = parseXlsxBuffer(adminXlsx.buffer);
            expect(parsed.rows.length).toBeGreaterThanOrEqual(2);
            const flatText = parsed.rows.map((r) => r.cells.map((c) => c.value).join(' ')).join('\n');
            expect(flatText).toContain(row?.contractor_name ?? '');
        }
    );

    test(
        '[DSB-CAMPAIGN-010] Active campaign late-add location, empty report & XLSX after deactivate, and Django Admin promocampaign read-only',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@positive', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const [loc1, loc2] = await createEphemeralPromoLocations(ctx, cleanup, 2, { runTag });

            const campaign = await ctx.promoCampaignsApi.create({
                name: `CutoffCamp ${runTag}`,
                date_from: formatKyivIsoDate(0),
                date_to: formatKyivIsoDate(3),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc1.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, campaign.id);

            // Late-add loc2 while campaign is active
            const withLoc2 = await ctx.promoCampaignsApi.patch(campaign.id, {
                client_ids: [loc1.id, loc2.id],
            });
            expect(withLoc2.locations_count).toBe(2);

            const emptyReport = await ctx.promoCampaignsApi.getReport(campaign.id);
            expect(emptyReport.count).toBe(0);
            expect(emptyReport.totals.shifts).toBe(0);

            // Deactivate and confirm report stays 200 with 0 shifts and valid XLSX
            const stopped = await ctx.promoCampaignsApi.deactivate(campaign.id);
            expect(stopped.status).toBe('disabled');
            const afterStopReport = await ctx.promoCampaignsApi.getReport(campaign.id);
            expect(afterStopReport.totals.shifts).toBe(0);

            const xlsx = await ctx.promoCampaignsApi.downloadReportXlsx(campaign.id);
            expect(xlsx.status).toBe(200);
            const wb = parseXlsxBuffer(xlsx.buffer);
            expect(wb.rows.length).toBeGreaterThanOrEqual(1);

            // Django Admin /order/promocampaign/ is read-only for support (#23656)
            expect(ctx.djangoAdmin, 'DSB Django Admin must be configured on dev').toBeTruthy();
            const adminCheck = await ctx.djangoAdmin!.inspectPromoCampaignAdminReadOnly();
            expect(adminCheck.listStatus).toBe(200);
            expect(adminCheck.addStatus).toBe(403);
            expect(adminCheck.hasDeleteSelected).toBe(false);
        }
    );
});
