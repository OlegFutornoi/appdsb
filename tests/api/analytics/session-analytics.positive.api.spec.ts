import crypto from 'node:crypto';
import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { AnalyticsApi } from '@shared/api/admin/analyticsApi.js';
import { ToworkAuthApi } from '@shared/api/admin/authApi.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function requireAnalyticsApiEnv(): { apiUrl: string; phone: string; otp: string } {
    const env = getEnv();
    if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_PHONE || !env.DS_CONTRACTOR_OTP) {
        throw new Error(`Missing ADMIN_API_URL or DS_CONTRACTOR_PHONE/OTP for TEST_ENV=${env.TEST_ENV}`);
    }
    return {
        apiUrl: env.ADMIN_API_URL,
        phone: env.DS_CONTRACTOR_PHONE,
        otp: env.DS_CONTRACTOR_OTP,
    };
}

test.describe(
    'DS Mobile Analytics Sessions API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23500',
    {
        tag: [
            '@ds_api', // product / layer
            '@smoke', // suite level (fast smoke)
            '@regression', // suite level (full regression)
            '@positive', // test type
            '@mutating', // inserts analytics rows in dev/staging DB
            '@orders', // feature
        ],
    },
    () => {
        test('[API-ANALYTICS-001] Accepts valid batch across onboarding, search, search_action, jdp, jdp_action, and tab action tables', async () => {
            const { apiUrl, phone, otp } = requireAnalyticsApiEnv();
            const authApi = new ToworkAuthApi(apiUrl);
            const { token } = await authApi.loginContractorWithOtp(phone, otp);
            const analyticsApi = new AnalyticsApi(apiUrl);

            const installId = crypto.randomUUID();
            const sessionId = crypto.randomUUID();
            const searchId = crypto.randomUUID();
            const jdpId = crypto.randomUUID();
            const orderId = crypto.randomUUID();
            const actionId = crypto.randomUUID();
            const now = new Date().toISOString();

            const events = [
                {
                    table: 'session_onboarding' as const,
                    session_id: sessionId,
                    date: now,
                    placement: 'Onboarding',
                    step_name: 'do_spravy_loading_screen',
                    action_id: 1 as const,
                    flags: 2,
                    data: null,
                },
                {
                    table: 'session_search' as const,
                    session_id: sessionId,
                    search_id: searchId,
                    date: now,
                    type: 'serp' as const,
                    keyword: null,
                    region: 'Київ',
                    result_total: 1,
                    flags: 6,
                },
                {
                    table: 'session_search_action' as const,
                    session_id: sessionId,
                    event_id: crypto.randomUUID(),
                    search_id: searchId,
                    date: now,
                    type: 'click_switch_to_map' as const,
                    flags: 2,
                    data: null,
                },
                {
                    table: 'session_jdp' as const,
                    session_id: sessionId,
                    jdp_id: jdpId,
                    date: now,
                    order_id: orderId,
                    search_id: null,
                    flags: 16,
                },
                {
                    table: 'session_jdp_action' as const,
                    session_id: sessionId,
                    event_id: crypto.randomUUID(),
                    jdp_id: jdpId,
                    date: now,
                    action_type: 1,
                    flags: 2,
                    data: null,
                },
                {
                    table: 'session_action' as const,
                    session_id: sessionId,
                    action_id: actionId,
                    date: now,
                    type: 'click_tasks_tab' as const,
                    flags: 6,
                },
            ];

            const res = await analyticsApi.sendSessionEvents(
                { installId, sessionId, appVersion: '1.7.8', osType: 'ios', token },
                events
            );

            assertNoServerInfoLeak(res.data);
            expect([200, 201]).toContain(res.status);
            expect(res.data.accepted).toBe(events.length);
            expect(res.data.rejected).toEqual([]);
        });

        test('[API-ANALYTICS-002] Preserves same-second distinct event_id events, deduplicates retries, and rejects only invalid items in mixed batch', async () => {
            const { apiUrl } = requireAnalyticsApiEnv();
            const analyticsApi = new AnalyticsApi(apiUrl);

            const installId = crypto.randomUUID();
            const sessionId = crypto.randomUUID();
            const searchId = crypto.randomUUID();
            const sameSecondIso = new Date().toISOString();
            const eventIdA = crypto.randomUUID();
            const eventIdB = crypto.randomUUID();

            const sameSecondPair = [
                {
                    table: 'session_search_action' as const,
                    session_id: sessionId,
                    event_id: eventIdA,
                    search_id: searchId,
                    date: sameSecondIso,
                    type: 'click_input_keyword' as const,
                    flags: 2,
                    data: null,
                },
                {
                    table: 'session_search_action' as const,
                    session_id: sessionId,
                    event_id: eventIdB,
                    search_id: searchId,
                    date: sameSecondIso,
                    type: 'click_switch_to_map' as const,
                    flags: 2,
                    data: null,
                },
            ];

            const firstRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, sameSecondPair);
            expect(firstRes.data.accepted).toBe(2);
            expect(firstRes.data.rejected).toEqual([]);

            // Retry exact same event_id must succeed idempotently without rejecting or throwing
            const retryRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, [sameSecondPair[0]]);
            expect(retryRes.data.accepted).toBe(1);
            expect(retryRes.data.rejected).toEqual([]);

            // Mixed batch: 1 valid + 1 missing event_id -> valid accepted, invalid rejected individually
            const mixedRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, [
                {
                    table: 'session_search_action',
                    session_id: sessionId,
                    event_id: crypto.randomUUID(),
                    search_id: searchId,
                    date: sameSecondIso,
                    type: 'click_switch_to_serp',
                    flags: 2,
                    data: null,
                },
                {
                    table: 'session_jdp_action',
                    session_id: sessionId,
                    jdp_id: crypto.randomUUID(),
                    date: sameSecondIso,
                    action_type: 1,
                    flags: 2,
                },
            ]);

            expect(mixedRes.data.accepted).toBe(1);
            expect(mixedRes.data.rejected).toHaveLength(1);
        });
    }
);
