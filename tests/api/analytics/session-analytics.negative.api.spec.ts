import crypto from 'node:crypto';
import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { AnalyticsApi } from '@shared/api/admin/analyticsApi.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function requireApiUrl(): string {
    const env = getEnv();
    if (!env.ADMIN_API_URL) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return env.ADMIN_API_URL;
}

test.describe(
    'DS Product Analytics Sessions API (Negative & Boundary) — https://redmine.eco-n-tech.co.uk/issues/23465 & https://redmine.eco-n-tech.co.uk/issues/23500',
    {
        tag: [
            '@ds_api', // product / layer
            '@regression', // suite level
            '@negative', // test type
            '@boundary', // boundary & fuzz inputs
            '@security', // validation, throttle & malformed JWT resilience
            '@mutating', // hits event ingestion endpoint
            '@auth', // feature
        ],
    },
    () => {
        test('[API-ANALYTICS-003] Rejects missing/invalid X-Install-ID, rejects >50 batch overflow, and accepts expired JWT without 5xx leaks', async () => {
            const analyticsApi = new AnalyticsApi(requireApiUrl());
            const validEvent = {
                table: 'session_action',
                session_id: crypto.randomUUID(),
                action_id: crypto.randomUUID(),
                date: new Date().toISOString(),
                type: 'click_search_tab',
                flags: 2,
            };

            // 1. Missing X-Install-ID -> 400
            const missingInstallRes = await analyticsApi.probeRaw(
                { 'X-Session-ID': crypto.randomUUID(), 'X-OS-Type': 'ios', 'X-App-Version': '1.7.8' },
                { events: [validEvent] }
            );
            expect(missingInstallRes.status).toBe(400);
            assertNoServerInfoLeak(missingInstallRes.data);

            // 2. Malformed / SQLi X-Install-ID -> 400
            const badInstallRes = await analyticsApi.probeRaw(
                {
                    'X-Install-ID': "' OR '1'='1",
                    'X-Session-ID': crypto.randomUUID(),
                    'X-OS-Type': 'ios',
                    'X-App-Version': '1.7.8',
                },
                { events: [validEvent] }
            );
            expect(badInstallRes.status).toBe(400);
            assertNoServerInfoLeak(badInstallRes.data);

            // 3. Batch size > 50 limit -> 400/422 without 500
            const oversizedEvents = Array.from({ length: 51 }, () => ({
                ...validEvent,
                action_id: crypto.randomUUID(),
            }));
            const overflowRes = await analyticsApi.probeRaw(
                {
                    'X-Install-ID': crypto.randomUUID(),
                    'X-Session-ID': crypto.randomUUID(),
                    'X-OS-Type': 'ios',
                    'X-App-Version': '1.7.8',
                },
                { events: oversizedEvents }
            );
            expect([400, 422]).toContain(overflowRes.status);
            assertNoServerInfoLeak(overflowRes.data);

            // 4. Expired / garbage JWT must still accept analytics events (per #23465: AllowAny + optional JWT)
            const expiredJwtRes = await analyticsApi.probeRaw(
                {
                    'X-Install-ID': crypto.randomUUID(),
                    'X-Session-ID': crypto.randomUUID(),
                    'X-OS-Type': 'ios',
                    'X-App-Version': '1.7.8',
                    Authorization: 'Bearer invalid.expired.jwt',
                },
                { events: [validEvent] }
            );
            expect([200, 201]).toContain(expiredJwtRes.status);
            expect(expiredJwtRes.data).toEqual({ accepted: 1, rejected: [] });
            assertNoServerInfoLeak(expiredJwtRes.data);
        });

        test('[API-ANALYTICS-012] Rejects duplicate event_id within the same batch and rejects BE-only/unknown tables per-item while preserving valid sibling events', async () => {
            const analyticsApi = new AnalyticsApi(requireApiUrl());
            const installId = crypto.randomUUID();
            const sessionId = crypto.randomUUID();
            const searchId = crypto.randomUUID();
            const jdpId = crypto.randomUUID();
            const now = new Date().toISOString();
            const dupSearchEventId = crypto.randomUUID();
            const dupJdpEventId = crypto.randomUUID();

            // 1. Duplicate event_id inside same batch (search_action & jdp_action)
            const dupBatchRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, [
                {
                    table: 'session_search_action',
                    session_id: sessionId,
                    event_id: dupSearchEventId,
                    search_id: searchId,
                    date: now,
                    type: 'click_input_keyword',
                    flags: 2,
                    data: null,
                },
                {
                    table: 'session_search_action',
                    session_id: sessionId,
                    event_id: dupSearchEventId,
                    search_id: searchId,
                    date: now,
                    type: 'click_input_keyword',
                    flags: 2,
                    data: null,
                },
                {
                    table: 'session_jdp_action',
                    session_id: sessionId,
                    event_id: dupJdpEventId,
                    jdp_id: jdpId,
                    date: now,
                    action_type: 4,
                    flags: 2,
                    data: null,
                },
                {
                    table: 'session_jdp_action',
                    session_id: sessionId,
                    event_id: dupJdpEventId,
                    jdp_id: jdpId,
                    date: now,
                    action_type: 4,
                    flags: 2,
                    data: null,
                },
            ]);
            assertNoServerInfoLeak(dupBatchRes.data);
            expect(dupBatchRes.data.accepted).toBe(2);
            expect(dupBatchRes.data.rejected).toHaveLength(2);
            expect(dupBatchRes.data.rejected.map((r) => r.index)).toEqual([1, 3]);
            expect(dupBatchRes.data.rejected[0].errors).toHaveProperty('event_id');
            expect(dupBatchRes.data.rejected[1].errors).toHaveProperty('event_id');

            // 2. BE-only tables (session_apply, session_apply_status) & unknown table rejected individually
            const badTablesRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, [
                {
                    table: 'session_action',
                    session_id: sessionId,
                    action_id: crypto.randomUUID(),
                    date: now,
                    type: 'click_profile_tab',
                    flags: 2,
                },
                {
                    table: 'session_apply',
                    session_id: sessionId,
                    date: now,
                    flags: 2,
                },
                {
                    table: 'session_apply_status',
                    session_id: sessionId,
                    date: now,
                    status: 'applied',
                },
                {
                    table: 'nonexistent_table',
                    session_id: sessionId,
                    date: now,
                },
            ]);
            assertNoServerInfoLeak(badTablesRes.data);
            expect(badTablesRes.data.accepted).toBe(1);
            expect(badTablesRes.data.rejected).toHaveLength(3);
            expect(badTablesRes.data.rejected.map((r) => r.index)).toEqual([1, 2, 3]);
            expect(badTablesRes.data.rejected[0].errors).toHaveProperty('table');
            expect(badTablesRes.data.rejected[1].errors).toHaveProperty('table');
            expect(badTablesRes.data.rejected[2].errors).toHaveProperty('table');
        });

        test('[API-ANALYTICS-013] Rejects empty/malformed envelope and invalid field enums/ranges/UUIDs/dates (one fault per event)', async () => {
            const analyticsApi = new AnalyticsApi(requireApiUrl());
            const installId = crypto.randomUUID();
            const sessionId = crypto.randomUUID();
            const searchId = crypto.randomUUID();
            const jdpId = crypto.randomUUID();
            const now = new Date().toISOString();
            const baseHeaders = {
                'X-Install-ID': installId,
                'X-Session-ID': sessionId,
                'X-OS-Type': 'ios',
                'X-App-Version': '1.7.8',
            };

            // Envelope BVA: empty array & missing events key -> 400
            const emptyRes = await analyticsApi.probeRaw(baseHeaders, { events: [] });
            expect(emptyRes.status).toBe(400);
            expect(emptyRes.data).toHaveProperty('events');
            assertNoServerInfoLeak(emptyRes.data);

            const missingEventsRes = await analyticsApi.probeRaw(baseHeaders, {});
            expect(missingEventsRes.status).toBe(400);
            expect(missingEventsRes.data).toHaveProperty('events');
            assertNoServerInfoLeak(missingEventsRes.data);

            const nonArrayRes = await analyticsApi.probeRaw(baseHeaders, { events: 'not-an-array' });
            expect(nonArrayRes.status).toBe(400);
            expect(nonArrayRes.data).toHaveProperty('events');
            assertNoServerInfoLeak(nonArrayRes.data);

            // Single-fault per-event matrix
            const invalidCases: Array<{ expectedErrorKey: string; event: Record<string, unknown> }> = [
                {
                    expectedErrorKey: 'action_id',
                    event: {
                        table: 'session_onboarding',
                        session_id: sessionId,
                        date: now,
                        placement: 'Onboarding',
                        step_name: 'choose_yourself',
                        action_id: 3,
                        flags: 2,
                    },
                },
                {
                    expectedErrorKey: 'action_type',
                    event: {
                        table: 'session_jdp_action',
                        session_id: sessionId,
                        event_id: crypto.randomUUID(),
                        jdp_id: jdpId,
                        date: now,
                        action_type: 0,
                        flags: 2,
                    },
                },
                {
                    expectedErrorKey: 'action_type',
                    event: {
                        table: 'session_jdp_action',
                        session_id: sessionId,
                        event_id: crypto.randomUUID(),
                        jdp_id: jdpId,
                        date: now,
                        action_type: 11,
                        flags: 2,
                    },
                },
                {
                    expectedErrorKey: 'type',
                    event: {
                        table: 'session_search',
                        session_id: sessionId,
                        search_id: searchId,
                        date: now,
                        type: 'list',
                        keyword: null,
                        region: null,
                        result_total: 0,
                        flags: 2,
                    },
                },
                {
                    expectedErrorKey: 'result_total',
                    event: {
                        table: 'session_search',
                        session_id: sessionId,
                        search_id: searchId,
                        date: now,
                        type: 'serp',
                        keyword: null,
                        region: null,
                        result_total: -1,
                        flags: 2,
                    },
                },
                {
                    expectedErrorKey: 'type',
                    event: {
                        table: 'session_search_action',
                        session_id: sessionId,
                        event_id: crypto.randomUUID(),
                        search_id: searchId,
                        date: now,
                        type: 'unknown_click',
                        flags: 2,
                    },
                },
                {
                    expectedErrorKey: 'type',
                    event: {
                        table: 'session_action',
                        session_id: sessionId,
                        action_id: crypto.randomUUID(),
                        date: now,
                        type: 'click_unknown_tab',
                        flags: 2,
                    },
                },
                {
                    expectedErrorKey: 'action_id',
                    event: {
                        table: 'session_action',
                        session_id: sessionId,
                        action_id: 'not-a-uuid',
                        date: now,
                        type: 'click_search_tab',
                        flags: 2,
                    },
                },
                {
                    expectedErrorKey: 'date',
                    event: {
                        table: 'session_action',
                        session_id: sessionId,
                        action_id: crypto.randomUUID(),
                        date: 'not-a-timestamp',
                        type: 'click_search_tab',
                        flags: 2,
                    },
                },
            ];

            const res = await analyticsApi.sendSessionEvents(
                { installId, sessionId },
                invalidCases.map((c) => c.event)
            );
            assertNoServerInfoLeak(res.data);
            expect(res.data.accepted).toBe(0);
            expect(res.data.rejected).toHaveLength(invalidCases.length);
            for (let i = 0; i < invalidCases.length; i += 1) {
                expect(res.data.rejected[i].index).toBe(i);
                expect(res.data.rejected[i].errors).toHaveProperty(invalidCases[i].expectedErrorKey);
            }
        });

        test('[API-ANALYTICS-014] Enforces 30 req/min per-install rate limit (429) without blocking a distinct X-Install-ID', async () => {
            test.setTimeout(90_000);
            const analyticsApi = new AnalyticsApi(requireApiUrl());
            const throttledInstallId = crypto.randomUUID();
            const freshInstallId = crypto.randomUUID();
            const sessionId = crypto.randomUUID();
            const now = new Date().toISOString();

            const sendOne = async (): Promise<{ status: number; data: unknown }> => {
                const res = await analyticsApi.probeRaw(
                    {
                        'X-Install-ID': throttledInstallId,
                        'X-Session-ID': sessionId,
                        'X-OS-Type': 'ios',
                        'X-App-Version': '1.7.8',
                    },
                    {
                        events: [
                            {
                                table: 'session_action',
                                session_id: sessionId,
                                action_id: crypto.randomUUID(),
                                date: now,
                                type: 'click_search_tab',
                                flags: 2,
                            },
                        ],
                    }
                );
                return { status: res.status, data: res.data };
            };

            const responses: Array<{ status: number; data: unknown }> = [];
            for (let batch = 0; batch < 18; batch += 1) {
                const chunkResponses = await Promise.all([sendOne(), sendOne()]);
                responses.push(...chunkResponses);
            }

            for (const r of responses) {
                expect([200, 429]).toContain(r.status);
            }
            const throttled = responses.filter((r) => r.status === 429);
            expect(responses.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(25);
            expect(throttled.length).toBeGreaterThan(0);
            assertNoServerInfoLeak(throttled[0].data);

            // A completely separate install_id must NOT be blocked by the throttled install_id
            const otherRes = await analyticsApi.sendSessionEvents({ installId: freshInstallId, sessionId }, [
                {
                    table: 'session_action',
                    session_id: sessionId,
                    action_id: crypto.randomUUID(),
                    date: now,
                    type: 'click_tasks_tab',
                    flags: 2,
                },
            ]);
            expect(otherRes.data).toEqual({ accepted: 1, rejected: [] });
        });
    }
);
