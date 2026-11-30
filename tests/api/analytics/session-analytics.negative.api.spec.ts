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
    'DS Mobile Analytics Sessions API (Negative & Boundary) — https://redmine.eco-n-tech.co.uk/issues/23500',
    {
        tag: [
            '@ds_api', // product / layer
            '@regression', // suite level
            '@negative', // test type
            '@boundary', // boundary & fuzz inputs
            '@security', // validation & malformed JWT resilience
            '@mutating', // hits event ingestion endpoint
            '@auth', // feature
        ],
    },
    () => {
        test('[API-ANALYTICS-003] Rejects missing/invalid X-Install-ID, rejects >50 batch overflow, and handles expired JWT without 5xx leaks', async () => {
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
            expect(overflowRes.status).toBeLessThan(500);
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
            expect(expiredJwtRes.status).toBeLessThan(500);
            expect([200, 201]).toContain(expiredJwtRes.status);
            assertNoServerInfoLeak(expiredJwtRes.data);
        });
    }
);
