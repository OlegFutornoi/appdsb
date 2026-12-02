import crypto from 'node:crypto';
import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { DjangoAdminApi, type DjangoProductEventRow } from '@shared/api/common/djangoAdminApi.js';
import { AnalyticsApi } from '@shared/api/ds/analyticsApi.js';
import {
    PRODUCT_EVENT_INVALID_NAMES,
    PRODUCT_EVENT_SERVER_ONLY_NAMES,
    PRODUCT_EVENTS_MAX_BATCH_SIZE,
} from '@shared/api/ds/schemas/analyticsCatalog.js';
import { pollUntil } from '@shared/helpers/polling.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function requireApiUrl(): string {
    const env = getEnv();
    if (!env.ADMIN_API_URL) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return env.ADMIN_API_URL;
}

test.describe(
    'DS Product Events API (Negative, Boundary & Security) — https://redmine.eco-n-tech.co.uk/issues/23541',
    {
        tag: ['@ds_api', '@regression', '@negative', '@boundary', '@mutating'],
    },
    () => {
        test('[API-ANALYTICS-018] Rejects missing X-Install-ID, missing/empty events, missing event_name, batch overflow (51), invalid Bearer JWT (401), and handles SQLi X-Install-ID without 5xx leaks @security @auth', async () => {
            const analyticsApi = new AnalyticsApi(requireApiUrl());
            const now = new Date().toISOString();
            const validEvent = {
                event_id: crypto.randomUUID(),
                event_name: 'onboarding_complete',
                occurred_at: now,
            };
            const baseHeaders = {
                'X-Install-ID': crypto.randomUUID(),
                'X-OS-Type': 'ios',
                'X-App-Version': '1.7.8',
            };

            // 1. Missing X-Install-ID -> 400
            const missingInstallRes = await analyticsApi.probeProductEventsRaw(
                { 'X-OS-Type': 'ios', 'X-App-Version': '1.7.8' },
                { events: [validEvent] }
            );
            expect(missingInstallRes.status).toBe(400);
            assertNoServerInfoLeak(missingInstallRes.data);

            // 2. Missing events key -> 400
            const missingEventsRes = await analyticsApi.probeProductEventsRaw(baseHeaders, {});
            expect(missingEventsRes.status).toBe(400);
            assertNoServerInfoLeak(missingEventsRes.data);

            // 3. Empty events array -> 400
            const emptyEventsRes = await analyticsApi.probeProductEventsRaw(baseHeaders, { events: [] });
            expect(emptyEventsRes.status).toBe(400);
            assertNoServerInfoLeak(emptyEventsRes.data);

            // 4. Missing event_name inside item -> 400
            const missingEventNameRes = await analyticsApi.probeProductEventsRaw(baseHeaders, {
                events: [{ event_id: crypto.randomUUID(), occurred_at: now }],
            });
            expect(missingEventNameRes.status).toBe(400);
            assertNoServerInfoLeak(missingEventNameRes.data);

            // 5. Batch overflow (51 > MAX_BATCH_SIZE) -> 400
            const overflowEvents = Array.from({ length: PRODUCT_EVENTS_MAX_BATCH_SIZE + 1 }, () => ({
                event_id: crypto.randomUUID(),
                event_name: 'onboarding_complete',
                occurred_at: now,
            }));
            const overflowRes = await analyticsApi.probeProductEventsRaw(baseHeaders, {
                events: overflowEvents,
            });
            expect(overflowRes.status).toBe(400);
            assertNoServerInfoLeak(overflowRes.data);

            // 6. Invalid Bearer JWT -> 401
            const invalidJwtRes = await analyticsApi.probeProductEventsRaw(
                {
                    ...baseHeaders,
                    Authorization: 'Bearer invalid.expired.jwt',
                },
                { events: [validEvent] }
            );
            expect(invalidJwtRes.status).toBe(401);
            assertNoServerInfoLeak(invalidJwtRes.data);

            // 7. SQLi X-Install-ID -> 202 or 400 (no UUID format check on this endpoint, must never 500 or leak)
            const sqliInstallRes = await analyticsApi.probeProductEventsRaw(
                {
                    'X-Install-ID': "' OR 1=1 --",
                    'X-OS-Type': 'ios',
                    'X-App-Version': '1.7.8',
                },
                { events: [validEvent] }
            );
            expect([202, 400]).toContain(sqliInstallRes.status);
            assertNoServerInfoLeak(sqliInstallRes.data);
        });

        test('[API-ANALYTICS-019] Rejects all server-only and unknown event_names from catalog, rejects mixed [valid, invalid] batch atomically (0 rows persisted), and rejects invalid occurred_at and non-UUID order_id @orders', async () => {
            const analyticsApi = new AnalyticsApi(requireApiUrl());
            const djangoAdmin = new DjangoAdminApi();
            const now = new Date().toISOString();
            const baseHeaders = {
                'X-Install-ID': crypto.randomUUID(),
                'X-OS-Type': 'ios',
                'X-App-Version': '1.7.8',
            };

            // 1. Server-only event names (data-driven from analyticsCatalog.ts)
            expect(PRODUCT_EVENT_SERVER_ONLY_NAMES.length).toBeGreaterThan(0);
            for (const serverOnlyName of PRODUCT_EVENT_SERVER_ONLY_NAMES) {
                const res = await analyticsApi.probeProductEventsRaw(baseHeaders, {
                    events: [
                        {
                            event_id: crypto.randomUUID(),
                            event_name: serverOnlyName,
                            occurred_at: now,
                        },
                    ],
                });
                expect(res.status, `Expected 400 for server-only event "${serverOnlyName}"`).toBe(400);
                expect(JSON.stringify(res.data).toLowerCase()).toContain('backend-authored only');
                assertNoServerInfoLeak(res.data);
            }

            // 2. Unknown / invalid event names (data-driven from analyticsCatalog.ts)
            expect(PRODUCT_EVENT_INVALID_NAMES.length).toBeGreaterThan(0);
            for (const invalidName of PRODUCT_EVENT_INVALID_NAMES) {
                const res = await analyticsApi.probeProductEventsRaw(baseHeaders, {
                    events: [
                        {
                            event_id: crypto.randomUUID(),
                            event_name: invalidName,
                            occurred_at: now,
                        },
                    ],
                });
                expect(res.status, `Expected 400 for invalid event "${invalidName}"`).toBe(400);
                expect(JSON.stringify(res.data).toLowerCase()).toContain('not a valid choice');
                assertNoServerInfoLeak(res.data);
            }

            // 3. Invalid occurred_at timestamp (single fault) -> 400
            const badTimestampRes = await analyticsApi.probeProductEventsRaw(baseHeaders, {
                events: [
                    {
                        event_id: crypto.randomUUID(),
                        event_name: 'onboarding_complete',
                        occurred_at: 'not-a-valid-iso-timestamp',
                    },
                ],
            });
            expect(badTimestampRes.status).toBe(400);
            assertNoServerInfoLeak(badTimestampRes.data);

            // 4. Non-UUID order_id (single fault) -> 400
            const badOrderIdRes = await analyticsApi.probeProductEventsRaw(baseHeaders, {
                events: [
                    {
                        event_id: crypto.randomUUID(),
                        event_name: 'first_order_viewed',
                        occurred_at: now,
                        order_id: 'not-a-uuid',
                    },
                ],
            });
            expect(badOrderIdRes.status).toBe(400);
            expect(JSON.stringify(badOrderIdRes.data).toLowerCase()).toContain('uuid');
            assertNoServerInfoLeak(badOrderIdRes.data);

            // 5. Mixed [valid, invalid] batch -> atomic 400 and strictly 0 rows persisted from the rejected batch
            const atomicInstallId = crypto.randomUUID();
            const mixedRes = await analyticsApi.probeProductEventsRaw(
                {
                    'X-Install-ID': atomicInstallId,
                    'X-OS-Type': 'ios',
                    'X-App-Version': '1.7.8',
                },
                {
                    events: [
                        {
                            event_id: crypto.randomUUID(),
                            event_name: 'onboarding_complete',
                            occurred_at: now,
                        },
                        {
                            event_id: crypto.randomUUID(),
                            event_name: PRODUCT_EVENT_INVALID_NAMES[0],
                            occurred_at: now,
                        },
                    ],
                }
            );
            expect(mixedRes.status).toBe(400);
            assertNoServerInfoLeak(mixedRes.data);

            // Send a separate valid sentinel event for the same installId and poll until it commits;
            // proves Celery drained and verifies the rejected batch's onboarding_complete was NOT persisted.
            const sentinelRes = await analyticsApi.sendProductEvents({ installId: atomicInstallId }, [
                {
                    event_id: crypto.randomUUID(),
                    event_name: 'first_order_viewed',
                    occurred_at: now,
                },
            ]);
            expect(sentinelRes.status).toBe(202);

            const rows = await pollUntil<DjangoProductEventRow[]>(
                async () => {
                    const found = await djangoAdmin.listProductEventsByInstallId(atomicInstallId);
                    return found.some((r) => r.eventName === 'first_order_viewed') ? found : null;
                },
                {
                    timeoutMs: 25_000,
                    intervalMs: 1500,
                    description: `sentinel first_order_viewed row for atomicInstallId=${atomicInstallId}`,
                }
            );
            expect(rows.filter((r) => r.eventName === 'first_order_viewed')).toHaveLength(1);
            expect(rows.filter((r) => r.eventName === 'onboarding_complete')).toHaveLength(0);
        });
    }
);
