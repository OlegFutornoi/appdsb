import crypto from 'node:crypto';
import { expect, test } from '@shared/fixtures/apiTest.js';
import { AnalyticsApi } from '@shared/api/ds/analyticsApi.js';
import { analyticsEventSchema } from '@shared/api/ds/schemas/analytics.schema.js';
import { ANALYTICS_FLAGS } from '@shared/api/ds/schemas/analyticsCatalog.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';
import { buildNewScreensPositiveBatch } from '@tests/api/ds/analytics/support/analyticsNewScreensCases.js';
import {
    createActiveOrderAtOffset,
    prepareJdpSecurityContext,
    requireAnalyticsNewScreensApiUrl,
} from '@tests/api/ds/analytics/support/analyticsNewScreensSetup.js';

test.describe(
    'DS Product Analytics New Screens API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23713',
    {
        tag: [
            '@ds_api', // product / layer
            '@mutating', // safety
            '@regression', // suite level
            '@positive', // test type
            '@orders', // feature
        ],
    },
    () => {
        test('[API-ANALYTICS-020] Accepts open flags >= 32, arbitrary type <= 32 chars, action_type >= 11, and data across all 5 updated tables with retry idempotency @smoke', async () => {
            const analyticsApi = new AnalyticsApi(requireAnalyticsNewScreensApiUrl());
            const installId = crypto.randomUUID();
            const sessionId = crypto.randomUUID();
            const searchId = crypto.randomUUID();
            const jdpId = crypto.randomUUID();
            const orderId = crypto.randomUUID();
            const now = new Date().toISOString();

            const events = buildNewScreensPositiveBatch({ sessionId, searchId, jdpId, orderId, now });
            for (const event of events) {
                expect(() => analyticsEventSchema.parse(event)).not.toThrow();
            }

            const firstRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, events);
            expect([200, 201]).toContain(firstRes.status);
            expect(firstRes.data.accepted).toBe(events.length);
            expect(firstRes.data.rejected).toEqual([]);
            assertNoServerInfoLeak(firstRes.data);

            const retryRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, events);
            expect([200, 201]).toContain(retryRes.status);
            expect(retryRes.data.accepted).toBe(events.length);
            expect(retryRes.data.rejected).toEqual([]);
            assertNoServerInfoLeak(retryRes.data);
        });

        test('[API-ANALYTICS-021] Accepts session_jdp across SB <60h (D1), SB >=144h (D2), Non-SB <60h (D3), and unknown order_id while preserving MR !702 order-state preconditions', async ({
            cleanup,
        }) => {
            test.setTimeout(90_000);
            const apiUrl = requireAnalyticsNewScreensApiUrl();
            const analyticsApi = new AnalyticsApi(apiUrl);
            const ctx = await prepareJdpSecurityContext(cleanup);

            const installId = crypto.randomUUID();
            const sessionId = crypto.randomUUID();
            const now = new Date().toISOString();
            const baseFlags = ANALYTICS_FLAGS.JDP.APPLY_AVAILABLE | ANALYTICS_FLAGS.JDP.OPENED_WITHOUT_SEARCH;
            const extendedFlags = ANALYTICS_FLAGS.JDP.SECURITY_CHECK_REQUIRED | 64;

            // Phase 1: Company security check ENABLED -> D1 (<60h, blocked) and D2 (>=144h, open)
            await ctx.securityApi.updateCompanySecurity(ctx.companyId, {
                is_security_check_required: true,
                security_name: `AQA Analytics SB ${ctx.runTag}`,
                security_contact: '+380671112233',
            });

            const orderD1SbEarlyId = await createActiveOrderAtOffset(ctx, cleanup, 'D1', 12);
            const orderD2SbFarId = await createActiveOrderAtOffset(ctx, cleanup, 'D2', 144);

            const [d1Detail, d2Detail, d1Shifts, d2Shifts] = await Promise.all([
                ctx.securityApi.getHrOrderDetail(orderD1SbEarlyId),
                ctx.securityApi.getHrOrderDetail(orderD2SbFarId),
                ctx.securityApi.getOrderShifts('v2', orderD1SbEarlyId),
                ctx.securityApi.getOrderShifts('v2', orderD2SbFarId),
            ]);
            const nowMs = Date.now();
            const hourMs = 60 * 60 * 1000;
            expect(d1Detail.is_security_check_required).toBe(true);
            expect(d2Detail.is_security_check_required).toBe(true);
            expect(d1Shifts.length).toBeGreaterThanOrEqual(1);
            expect(d2Shifts.length).toBeGreaterThanOrEqual(1);
            expect(new Date(d1Shifts[0].date_start).getTime() - nowMs).toBeLessThan(60 * hourMs);
            expect(new Date(d2Shifts[0].date_start).getTime() - nowMs).toBeGreaterThanOrEqual(120 * hourMs);

            const sbEnabledEvents = [
                {
                    table: 'session_jdp' as const,
                    session_id: sessionId,
                    jdp_id: crypto.randomUUID(),
                    date: now,
                    order_id: orderD1SbEarlyId,
                    search_id: null,
                    flags: baseFlags,
                    data: { dataset: 'D1_SB_EARLY' },
                },
                {
                    table: 'session_jdp' as const,
                    session_id: sessionId,
                    jdp_id: crypto.randomUUID(),
                    date: now,
                    order_id: orderD2SbFarId,
                    search_id: null,
                    flags: baseFlags,
                    data: { dataset: 'D2_SB_FAR' },
                },
                {
                    table: 'session_jdp' as const,
                    session_id: sessionId,
                    jdp_id: crypto.randomUUID(),
                    date: now,
                    order_id: orderD1SbEarlyId,
                    search_id: null,
                    flags: extendedFlags,
                    data: { dataset: 'D1_SB_EARLY_EXPLICIT_BIT32' },
                },
                {
                    table: 'session_jdp' as const,
                    session_id: sessionId,
                    jdp_id: crypto.randomUUID(),
                    date: now,
                    order_id: orderD2SbFarId,
                    search_id: null,
                    flags: extendedFlags,
                    data: { dataset: 'D2_SB_FAR_EXPLICIT_BIT32' },
                },
            ];

            const sbEnabledRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, sbEnabledEvents);
            expect([200, 201]).toContain(sbEnabledRes.status);
            expect(sbEnabledRes.data).toEqual({ accepted: sbEnabledEvents.length, rejected: [] });
            assertNoServerInfoLeak(sbEnabledRes.data);

            // Phase 2: Company security check DISABLED -> D3 (<60h, open) + unknown order_id
            await ctx.securityApi.updateCompanySecurity(ctx.companyId, {
                is_security_check_required: false,
            });

            const orderD3NonSbEarlyId = await createActiveOrderAtOffset(ctx, cleanup, 'D3', 12);
            const [d3Detail, d3Shifts] = await Promise.all([
                ctx.securityApi.getHrOrderDetail(orderD3NonSbEarlyId),
                ctx.securityApi.getOrderShifts('v2', orderD3NonSbEarlyId),
            ]);
            expect(d3Detail.is_security_check_required).toBe(false);
            expect(d3Shifts.length).toBeGreaterThanOrEqual(1);
            expect(new Date(d3Shifts[0].date_start).getTime() - Date.now()).toBeLessThan(60 * hourMs);

            const sbDisabledEvents = [
                {
                    table: 'session_jdp' as const,
                    session_id: sessionId,
                    jdp_id: crypto.randomUUID(),
                    date: now,
                    order_id: orderD3NonSbEarlyId,
                    search_id: null,
                    flags: baseFlags,
                    data: { dataset: 'D3_NON_SB_EARLY' },
                },
                {
                    table: 'session_jdp' as const,
                    session_id: sessionId,
                    jdp_id: crypto.randomUUID(),
                    date: now,
                    order_id: orderD3NonSbEarlyId,
                    search_id: null,
                    flags: extendedFlags,
                    data: { dataset: 'D3_NON_SB_EARLY_EXPLICIT_BIT32' },
                },
                {
                    table: 'session_jdp' as const,
                    session_id: sessionId,
                    jdp_id: crypto.randomUUID(),
                    date: now,
                    order_id: crypto.randomUUID(),
                    search_id: null,
                    flags: ANALYTICS_FLAGS.COMMON.NONE,
                    data: { dataset: 'UNKNOWN_ORDER_ID' },
                },
            ];

            const sbDisabledRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, sbDisabledEvents);
            expect([200, 201]).toContain(sbDisabledRes.status);
            expect(sbDisabledRes.data).toEqual({ accepted: sbDisabledEvents.length, rejected: [] });
            assertNoServerInfoLeak(sbDisabledRes.data);
        });
    }
);
