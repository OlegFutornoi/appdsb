import { randomUUID } from 'node:crypto';
import { expect, test } from '@shared/fixtures/apiTest.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { promoCampaignDetailSchema } from '@shared/api/dsb/schemas/promoCampaigns.schema.js';
import {
    buildPromoCampaignScalarBvaCases,
    formatKyivIsoDate,
    PROMO_CAMPAIGN_MAX_LOCATIONS,
    PROMO_NIL_UUID,
    PROMO_SECURITY_FUZZ_CASES,
} from '@shared/helpers/dsbPromoCases.js';
import {
    createEphemeralPromoLocations,
    initDsbPromoActors,
    registerCampaignCleanup,
    resolveForeignClientIdOrFallback,
} from '@shared/helpers/dsbPromoSetup.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function registerCampaignCleanupIfCreated(
    promoCampaignsApi: Awaited<ReturnType<typeof initDsbPromoActors>>['promoCampaignsApi'],
    cleanup: Parameters<typeof registerCampaignCleanup>[1],
    res: { ok: boolean; data: unknown }
): void {
    const id = (res.data as { id?: unknown })?.id;
    if (res.ok && typeof id === 'string' && id.length > 0) {
        registerCampaignCleanup(promoCampaignsApi, cleanup, id);
    }
}

function assertCampaignSearchFuzzSafe(
    results: Array<{ name: string; description?: string }>,
    payload: string,
    label: string
): void {
    if (payload === '%' || payload === '_') {
        for (const item of results) {
            const hay = `${item.name} ${item.description ?? ''}`;
            expect(hay).toContain(payload);
        }
        return;
    }
    expect(results, `Expected 0 results for campaign search fuzz ${label}`).toHaveLength(0);
}

test.describe('DSB Tenant Promo Campaigns API (Negative, BVA & Security) — https://redmine.eco-n-tech.co.uk/issues/23656', () => {
    test.describe.configure({ mode: 'serial' });

    test(
        '[DSB-CAMPAIGN-011] POST & PATCH scalar BVA (one fault per case): name, description, badge_text > 40, reward_type/value, dates -> 400',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
                '@boundary', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const [loc] = await createEphemeralPromoLocations(ctx, cleanup, 1, { runTag });

            const today = formatKyivIsoDate(0);
            const past = formatKyivIsoDate(-2);
            const futureStart = formatKyivIsoDate(50);
            const futureEnd = formatKyivIsoDate(55);

            const basePayload = {
                name: `Valid ${runTag}`,
                description: 'Valid desc',
                date_from: futureStart,
                date_to: futureEnd,
                reward_type: 'cashback_bonus' as const,
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc.id],
            };

            const cases = buildPromoCampaignScalarBvaCases(today, past, futureStart, futureEnd);
            for (const c of cases) {
                const res = await ctx.promoCampaignsApi.createRaw({ ...basePayload, ...c.patch });
                registerCampaignCleanupIfCreated(ctx.promoCampaignsApi, cleanup, res);
                expect(res.status, `POST expected 400 for "${c.label}"`).toBe(400);
                assertNoServerInfoLeak(res.data);
            }

            // PATCH symmetry on scheduled campaign
            const scheduled = await ctx.promoCampaignsApi.create(basePayload);
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, scheduled.id);
            for (const c of cases) {
                const patchRes = await ctx.promoCampaignsApi.patchRaw(scheduled.id, c.patch);
                expect(patchRes.status, `PATCH expected 400 for "${c.label}"`).toBe(400);
                assertNoServerInfoLeak(patchRes.data);
            }
        }
    );

    test(
        '[DSB-CAMPAIGN-012] client_ids collection BVA (POST & PATCH): 0, 101, malformed UUID, nil UUID, soft-deleted, and foreign tenant -> 400',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@smoke', // Level
                '@negative', // Type
                '@boundary', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const [validLoc, deletedLoc] = await createEphemeralPromoLocations(ctx, cleanup, 2, { runTag });
            expect(await ctx.storePromoApi.softDeleteCompanyLocation(deletedLoc.id)).toBe(204);

            const foreignId = await resolveForeignClientIdOrFallback(ctx, PROMO_NIL_UUID);

            const base = {
                name: `ClientIdsBva ${runTag}`,
                date_from: formatKyivIsoDate(60),
                date_to: formatKyivIsoDate(62),
                reward_type: 'cashback_bonus' as const,
                reward_value: '10',
                badge_text: '+10 бонусів',
            };

            const badCollections: Array<{ label: string; client_ids: unknown }> = [
                { label: '0 locations (empty array)', client_ids: [] },
                {
                    label: '101 locations (> max 100)',
                    client_ids: Array.from({ length: PROMO_CAMPAIGN_MAX_LOCATIONS + 1 }, () => randomUUID()),
                },
                { label: 'malformed UUID element', client_ids: ['not-a-uuid'] },
                { label: 'non-existent nil UUID', client_ids: [PROMO_NIL_UUID] },
                { label: 'soft-deleted inactive location', client_ids: [deletedLoc.id] },
                { label: 'foreign tenant client_id', client_ids: [foreignId] },
            ];

            for (const item of badCollections) {
                const res = await ctx.promoCampaignsApi.createRaw({ ...base, client_ids: item.client_ids });
                registerCampaignCleanupIfCreated(ctx.promoCampaignsApi, cleanup, res);
                expect(res.status, `POST expected 400 for ${item.label}`).toBe(400);
                assertNoServerInfoLeak(res.data);
            }

            // PATCH symmetry
            const created = await ctx.promoCampaignsApi.create({ ...base, client_ids: [validLoc.id] });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, created.id);
            for (const item of badCollections) {
                const patchRes = await ctx.promoCampaignsApi.patchRaw(created.id, { client_ids: item.client_ids });
                expect(patchRes.status, `PATCH expected 400 for ${item.label}`).toBe(400);
                assertNoServerInfoLeak(patchRes.data);
            }
        }
    );

    test(
        '[DSB-CAMPAIGN-013] Date-overlap conflict guard returns 400 with conflicts array on exact, partial, and boundary-day overlaps',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@smoke', // Level
                '@negative', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const [loc] = await createEphemeralPromoLocations(ctx, cleanup, 1, { runTag });

            const baseCampaign = await ctx.promoCampaignsApi.create({
                name: `ConflictBase ${runTag}`,
                date_from: formatKyivIsoDate(70),
                date_to: formatKyivIsoDate(75),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, baseCampaign.id);

            const overlapRanges = [
                { label: 'exact same range', from: 70, to: 75 },
                { label: 'start inside existing', from: 73, to: 78 },
                { label: 'end inside existing', from: 67, to: 72 },
                { label: 'single shared boundary day (date_to === date_from)', from: 75, to: 77 },
                { label: 'enveloping range', from: 69, to: 76 },
            ];

            for (const r of overlapRanges) {
                const res = await ctx.promoCampaignsApi.createRaw({
                    name: `ConflictProbe ${r.label} ${runTag}`,
                    date_from: formatKyivIsoDate(r.from),
                    date_to: formatKyivIsoDate(r.to),
                    reward_type: 'cashback_bonus',
                    reward_value: '10',
                    badge_text: '+10 бонусів',
                    client_ids: [loc.id],
                });
                registerCampaignCleanupIfCreated(ctx.promoCampaignsApi, cleanup, res);
                expect(res.status, `Expected 400 conflict for ${r.label}`).toBe(400);
                expect(res.data).toHaveProperty('conflicts');
                assertNoServerInfoLeak(res.data);
            }
        }
    );

    test(
        '[DSB-CAMPAIGN-014] Started campaign deactivated today still covers today (blocks new active campaign covering today with 400 conflicts)',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const [loc] = await createEphemeralPromoLocations(ctx, cleanup, 1, { runTag });

            const started = await ctx.promoCampaignsApi.create({
                name: `StartedStop ${runTag}`,
                date_from: formatKyivIsoDate(0),
                date_to: formatKyivIsoDate(4),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, started.id);
            await ctx.promoCampaignsApi.deactivate(started.id);

            const todayOverlap = await ctx.promoCampaignsApi.createRaw({
                name: `SameDayConflict ${runTag}`,
                date_from: formatKyivIsoDate(0),
                date_to: formatKyivIsoDate(2),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc.id],
            });
            registerCampaignCleanupIfCreated(ctx.promoCampaignsApi, cleanup, todayOverlap);
            expect(todayOverlap.status).toBe(400);
            expect(todayOverlap.data).toHaveProperty('conflicts');
            assertNoServerInfoLeak(todayOverlap.data);
        }
    );

    test(
        '[DSB-CAMPAIGN-015] Active campaign locks reward_value, badge_text, date_from, shortening date_to, removing location, and DELETE (400)',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@smoke', // Level
                '@negative', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const [loc1, loc2] = await createEphemeralPromoLocations(ctx, cleanup, 2, { runTag });

            const activeC = await ctx.promoCampaignsApi.create({
                name: `ActiveLock ${runTag}`,
                date_from: formatKyivIsoDate(0),
                date_to: formatKyivIsoDate(5),
                reward_type: 'cashback_bonus',
                reward_value: '10.00',
                badge_text: '+10 бонусів',
                client_ids: [loc1.id, loc2.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, activeC.id);

            const forbiddenPatches: Array<{ label: string; body: Record<string, unknown> }> = [
                { label: 'change reward_value', body: { reward_value: '20.00' } },
                { label: 'change badge_text', body: { badge_text: '+20 інших' } },
                { label: 'change date_from', body: { date_from: formatKyivIsoDate(1) } },
                { label: 'shorten date_to', body: { date_to: formatKyivIsoDate(2) } },
                { label: 'remove existing location', body: { client_ids: [loc1.id] } },
            ];

            for (const p of forbiddenPatches) {
                const res = await ctx.promoCampaignsApi.patchRaw(activeC.id, p.body);
                expect(res.status, `Active campaign must reject "${p.label}" with 400`).toBe(400);
                assertNoServerInfoLeak(res.data);
            }

            const delRes = await ctx.promoCampaignsApi.deleteRaw(activeC.id);
            expect(delRes.status).toBe(400);
            assertNoServerInfoLeak(delRes.data);

            // Verify state remained completely intact
            const persisted = await ctx.promoCampaignsApi.getDetail(activeC.id);
            expect(persisted.badge_text).toBe('+10 бонусів');
            expect(persisted.locations_count).toBe(2);
            expect(persisted.date_to).toBe(formatKyivIsoDate(5));
        }
    );

    test(
        '[DSB-CAMPAIGN-016] Disabled-after-start campaign blocks activate, DELETE, extending date_to, adding locations, and reward/badge edits (400)',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const [loc1, loc2] = await createEphemeralPromoLocations(ctx, cleanup, 2, { runTag });

            const c = await ctx.promoCampaignsApi.create({
                name: `DisabledLock ${runTag}`,
                date_from: formatKyivIsoDate(0),
                date_to: formatKyivIsoDate(4),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc1.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, c.id);
            await ctx.promoCampaignsApi.deactivate(c.id);

            const disabledProbes = [
                await ctx.promoCampaignsApi.activateRaw(c.id),
                await ctx.promoCampaignsApi.deleteRaw(c.id),
                await ctx.promoCampaignsApi.patchRaw(c.id, { date_to: formatKyivIsoDate(8) }),
                await ctx.promoCampaignsApi.patchRaw(c.id, { client_ids: [loc1.id, loc2.id] }),
                await ctx.promoCampaignsApi.patchRaw(c.id, { badge_text: '+99' }),
            ];
            for (const probe of disabledProbes) {
                expect(probe.status).toBe(400);
                assertNoServerInfoLeak(probe.data);
            }
        }
    );

    test(
        '[DSB-CAMPAIGN-017] Finished campaign filter returns 200 (and write-locks on finished campaigns return 400 once midnight rollover produces a finished row)',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
            ],
        },
        async () => {
            const ctx = await initDsbPromoActors();
            const finishedList = await ctx.promoCampaignsApi.list({ status: 'finished' });
            expect(finishedList.results.every((c) => c.status === 'finished')).toBe(true);

            // Since POST forbids past date_from and Django Admin promocampaign/add/ is 403 read-only,
            // write-lock checks execute automatically whenever a finished campaign exists after midnight rollover.
            test.fixme(
                finishedList.results.length === 0,
                'No finished campaign on dev yet (POST rejects past date_from & Django Admin is read-only); re-run after midnight rollover.'
            );
            const finishedId = finishedList.results[0].id;
            const finishedProbes = [
                await ctx.promoCampaignsApi.patchRaw(finishedId, { name: 'ShouldFail' }),
                await ctx.promoCampaignsApi.deleteRaw(finishedId),
                await ctx.promoCampaignsApi.activateRaw(finishedId),
                await ctx.promoCampaignsApi.deactivateRaw(finishedId),
            ];
            for (const probe of finishedProbes) {
                expect(probe.status).toBe(400);
                assertNoServerInfoLeak(probe.data);
            }
        }
    );

    test(
        '[DSB-CAMPAIGN-018] OWASP API2/API4/API5 (@prod_safe): anonymous -> 401, HR & Contractor -> 403, Agent nil-UUID writes -> 403',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@prod_safe', // Safety
                '@smoke', // Level
                '@negative', // Type
                '@security', // Type
            ],
        },
        async () => {
            const ctx = await initDsbPromoActors();

            // Anonymous & malformed JWT -> 401
            const auth401Probes = [
                await ctx.promoCampaignsApi.listRaw(undefined, { headers: {} }),
                await ctx.promoCampaignsApi.listRaw(undefined, {
                    headers: { Authorization: 'Bearer invalid.jwt.token' },
                }),
            ];
            for (const res of auth401Probes) {
                expect(res.status).toBe(401);
                assertNoServerInfoLeak(res.data);
            }

            // HR, Contractor, and Agent nil-UUID writes -> 403
            const forbidden403Probes = [
                await ctx.promoCampaignsApi.listRaw(undefined, { tokenOverride: ctx.hrToken }),
                await ctx.promoCampaignsApi.listRaw(undefined, { tokenOverride: ctx.contractorToken }),
                await ctx.promoCampaignsApi.getDetailRaw(PROMO_NIL_UUID, { tokenOverride: ctx.contractorToken }),
                await ctx.promoCampaignsApi.getReportRaw(PROMO_NIL_UUID, undefined, { tokenOverride: ctx.hrToken }),
                await ctx.promoCampaignsApi.createRaw({}, { tokenOverride: ctx.agentToken }),
                await ctx.promoCampaignsApi.patchRaw(PROMO_NIL_UUID, {}, { tokenOverride: ctx.agentToken }),
                await ctx.promoCampaignsApi.deleteRaw(PROMO_NIL_UUID, { tokenOverride: ctx.agentToken }),
                await ctx.promoCampaignsApi.activateRaw(PROMO_NIL_UUID, { tokenOverride: ctx.agentToken }),
                await ctx.promoCampaignsApi.deactivateRaw(PROMO_NIL_UUID, { tokenOverride: ctx.agentToken }),
            ];
            for (const res of forbidden403Probes) {
                expect(res.status).toBe(403);
                assertNoServerInfoLeak(res.data);
            }

            // Agent read is 200
            expect((await ctx.promoCampaignsApi.listRaw(undefined, { tokenOverride: ctx.agentToken })).status).toBe(
                200
            );
        }
    );

    test(
        '[DSB-CAMPAIGN-019] Real-ID Agent BFLA returns 403 with state unchanged & non-existent campaign detail/report returns 404',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
                '@security', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const [loc] = await createEphemeralPromoLocations(ctx, cleanup, 1, { runTag });

            const campaign = await ctx.promoCampaignsApi.create({
                name: `RbacReal ${runTag}`,
                date_from: formatKyivIsoDate(80),
                date_to: formatKyivIsoDate(82),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc.id],
            });
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, campaign.id);

            // Agent can read detail & report (200), but cannot mutate real ID (403)
            expect(
                (await ctx.promoCampaignsApi.getDetailRaw(campaign.id, { tokenOverride: ctx.agentToken })).status
            ).toBe(200);
            expect(
                (await ctx.promoCampaignsApi.getReportRaw(campaign.id, undefined, { tokenOverride: ctx.agentToken }))
                    .status
            ).toBe(200);
            const agentWriteProbes = [
                await ctx.promoCampaignsApi.patchRaw(
                    campaign.id,
                    { name: 'Hacked' },
                    { tokenOverride: ctx.agentToken }
                ),
                await ctx.promoCampaignsApi.deactivateRaw(campaign.id, { tokenOverride: ctx.agentToken }),
                await ctx.promoCampaignsApi.deleteRaw(campaign.id, { tokenOverride: ctx.agentToken }),
            ];
            for (const res of agentWriteProbes) {
                expect(res.status).toBe(403);
                assertNoServerInfoLeak(res.data);
            }

            // Verify campaign state remained untouched
            const afterAgent = await ctx.promoCampaignsApi.getDetail(campaign.id);
            expect(afterAgent.name).toBe(`RbacReal ${runTag}`);
            expect(afterAgent.status).toBe('scheduled');

            // Non-existent / foreign UUID returns 404
            const notFoundProbes = [
                await ctx.promoCampaignsApi.getDetailRaw(PROMO_NIL_UUID),
                await ctx.promoCampaignsApi.getReportRaw(PROMO_NIL_UUID),
            ];
            for (const res of notFoundProbes) {
                expect(res.status).toBe(404);
                assertNoServerInfoLeak(res.data);
            }
        }
    );

    test(
        '[DSB-CAMPAIGN-020] OWASP API3 Mass Assignment & API8 SQLi/XSS/LIKE-wildcard search probes never bypass filters or leak server info',
        {
            tag: [
                '@dsb_api', // Product/Layer
                '@mutating', // Safety
                '@regression', // Level
                '@negative', // Type
                '@security', // Type
            ],
        },
        async ({ cleanup }) => {
            const ctx = await initDsbPromoActors();
            const runTag = String(Date.now()).slice(-6);
            const [loc] = await createEphemeralPromoLocations(ctx, cleanup, 1, { runTag });

            // Mass assignment probe: read-only status/shifts_count/tenant ignored
            const massRes = await ctx.promoCampaignsApi.createRaw({
                name: `MassAssign ${runTag}`,
                date_from: formatKyivIsoDate(85),
                date_to: formatKyivIsoDate(87),
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10 бонусів',
                client_ids: [loc.id],
                status: 'finished',
                shifts_count: 999,
                locations_count: 999,
                tenant: PROMO_NIL_UUID,
            });
            expect(massRes.status).toBe(201);
            const createdCampaign = assertSchema(
                promoCampaignDetailSchema,
                massRes.data,
                'POST /v1/tenants/promo-campaigns/ mass-assignment probe'
            );
            registerCampaignCleanup(ctx.promoCampaignsApi, cleanup, createdCampaign.id);

            const persisted = await ctx.promoCampaignsApi.getDetail(createdCampaign.id);
            expect(persisted.status).toBe('scheduled');
            expect(persisted.shifts_count).toBe(0);
            expect(persisted.locations_count).toBe(1);

            // SQLi / XSS / LIKE-wildcard search probes
            for (const fuzz of PROMO_SECURITY_FUZZ_CASES) {
                const searchRes = await ctx.promoCampaignsApi.list({ search: fuzz.payload });
                assertCampaignSearchFuzzSafe(searchRes.results, fuzz.payload, fuzz.label);
            }
        }
    );
});
