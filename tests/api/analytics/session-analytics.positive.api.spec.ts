import crypto from 'node:crypto';
import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { AnalyticsApi } from '@shared/api/admin/analyticsApi.js';
import { ToworkAuthApi } from '@shared/api/admin/authApi.js';
import { DjangoAdminApi } from '@shared/api/admin/djangoAdminApi.js';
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

function requireApiUrl(): string {
    const env = getEnv();
    if (!env.ADMIN_API_URL) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return env.ADMIN_API_URL;
}

const ALL_20_ONBOARDING_STEPS: ReadonlyArray<{
    placement: 'Onboarding' | 'Serp' | 'Map' | 'JDP';
    step_name: string;
    finishValues: ReadonlyArray<string | null>;
}> = [
    // Part 1: Onboarding (8 steps)
    { placement: 'Onboarding', step_name: 'do_spravy_loading_screen', finishValues: [null] },
    { placement: 'Onboarding', step_name: 'choose_yourself', finishValues: [null] },
    { placement: 'Onboarding', step_name: 'push_notifications_permission', finishValues: ['allow', 'dont_allow'] },
    { placement: 'Onboarding', step_name: 'work_near_you', finishValues: [null] },
    { placement: 'Onboarding', step_name: 'location_permission', finishValues: ['allow', 'dont_allow'] },
    { placement: 'Onboarding', step_name: 'time_under_your_control', finishValues: [null] },
    { placement: 'Onboarding', step_name: 'less_annoying_ads', finishValues: ['confirm', 'not_now'] },
    { placement: 'Onboarding', step_name: 'att_permission', finishValues: ['allow', 'dont_allow'] },
    // Part 2: SERP / Map Tour (8 steps)
    { placement: 'Serp', step_name: 'vacancy_search_tour', finishValues: ['next', 'close'] },
    { placement: 'Serp', step_name: 'calendar_tour', finishValues: ['next', 'back', 'close'] },
    { placement: 'Serp', step_name: 'changes_tracking_tour', finishValues: ['next', 'back', 'close'] },
    { placement: 'Serp', step_name: 'wallet_tour', finishValues: ['next', 'back', 'close'] },
    { placement: 'Serp', step_name: 'profile_tour', finishValues: ['next', 'back', 'close'] },
    { placement: 'Serp', step_name: 'orders_view_selection_tour', finishValues: ['understood', 'close'] },
    { placement: 'Serp', step_name: 'orders_list_tour', finishValues: [] },
    { placement: 'Map', step_name: 'orders_map_tour', finishValues: ['understood', 'close', 'list'] },
    // Part 3: JDP Tour (4 steps)
    { placement: 'JDP', step_name: 'route_to_task_tour', finishValues: ['next', 'close'] },
    { placement: 'JDP', step_name: 'select_shift_tour', finishValues: ['next', 'back', 'close'] },
    { placement: 'JDP', step_name: 'confirm_shift_tour', finishValues: ['understood', 'back', 'close'] },
    { placement: 'JDP', step_name: 'task_screen_after_tour', finishValues: [] },
];

test.describe(
    'DS Product Analytics Sessions API (Smoke Positive) — https://redmine.eco-n-tech.co.uk/issues/23465 & https://redmine.eco-n-tech.co.uk/issues/23500',
    {
        tag: ['@ds_api', '@smoke', '@regression', '@positive', '@mutating', '@orders'],
    },
    () => {
        test('[API-ANALYTICS-001] Accepts valid 7-table batch (install_session, onboarding, search, search_action, jdp, jdp_action, session_action) with optional headers', async () => {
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
                    table: 'install_session' as const,
                    session_id: sessionId,
                    start_date: now,
                    end_date: null,
                    flags: 24, // 8 (push) | 16 (location)
                    source: 'open_app',
                    utm_source: 'google',
                    utm_medium: 'cpc',
                    utm_campaign: 'aqa_smoke',
                },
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
                    search_id: searchId,
                    flags: 4,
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
                {
                    installId,
                    sessionId,
                    appVersion: '1.7.8',
                    osType: 'ios',
                    appsFlyerId: `af-${crypto.randomUUID()}`,
                    token,
                },
                events
            );

            assertNoServerInfoLeak(res.data);
            expect([200, 201]).toContain(res.status);
            expect(res.data.accepted).toBe(events.length);
            expect(res.data.rejected).toEqual([]);
        });

        test('[API-ANALYTICS-002] Preserves same-second distinct event_id events (incl. null data & multi-shift apply_success), deduplicates cross-request retries, and rejects only invalid items in mixed batch', async () => {
            const analyticsApi = new AnalyticsApi(requireApiUrl());

            const installId = crypto.randomUUID();
            const sessionId = crypto.randomUUID();
            const searchId = crypto.randomUUID();
            const jdpId = crypto.randomUUID();
            // Explicitly use second-precision UTC timestamp (matches mr656-agent-handoff.md)
            const sameSecondIso = `${new Date().toISOString().slice(0, 19)}Z`;

            const kwEventA = {
                table: 'session_search_action' as const,
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                search_id: searchId,
                date: sameSecondIso,
                type: 'click_input_keyword' as const,
                flags: 2,
                data: null,
            };
            const kwEventB = {
                ...kwEventA,
                event_id: crypto.randomUUID(),
            };
            const applySuccessA = {
                table: 'session_jdp_action' as const,
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                jdp_id: jdpId,
                date: sameSecondIso,
                action_type: 8,
                flags: 2,
                data: { apply_id: crypto.randomUUID(), shift_id: crypto.randomUUID() },
            };
            const applySuccessB = {
                table: 'session_jdp_action' as const,
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                jdp_id: jdpId,
                date: sameSecondIso,
                action_type: 8,
                flags: 2,
                data: { apply_id: crypto.randomUUID(), shift_id: crypto.randomUUID() },
            };
            const clickShiftA = {
                table: 'session_jdp_action' as const,
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                jdp_id: jdpId,
                date: sameSecondIso,
                action_type: 4,
                flags: 2,
                data: null,
            };
            const clickShiftB = {
                ...clickShiftA,
                event_id: crypto.randomUUID(),
            };

            const firstRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, [
                kwEventA,
                kwEventB,
                applySuccessA,
                applySuccessB,
                clickShiftA,
                clickShiftB,
            ]);
            expect(firstRes.data.accepted).toBe(6);
            expect(firstRes.data.rejected).toEqual([]);

            // Cross-request retry of exact same event_ids must succeed idempotently
            const retryRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, [kwEventA, applySuccessA]);
            expect(retryRes.data.accepted).toBe(2);
            expect(retryRes.data.rejected).toEqual([]);

            // Mixed batch: 1 valid + 2 missing event_id (one search_action, one jdp_action)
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
                    jdp_id: jdpId,
                    date: sameSecondIso,
                    action_type: 1,
                    flags: 2,
                },
                {
                    table: 'session_search_action',
                    session_id: sessionId,
                    search_id: searchId,
                    date: sameSecondIso,
                    type: 'click_my_location',
                    flags: 2,
                },
            ]);

            expect(mixedRes.data.accepted).toBe(1);
            expect(mixedRes.data.rejected).toHaveLength(2);
            expect(mixedRes.data.rejected.map((r) => r.index)).toEqual([1, 2]);
            expect(mixedRes.data.rejected[0].errors).toHaveProperty('event_id');
            expect(mixedRes.data.rejected[1].errors).toHaveProperty('event_id');
        });
    }
);

test.describe(
    'DS Product Analytics Sessions API (Full Contract Regression) — https://redmine.eco-n-tech.co.uk/issues/23465 & https://redmine.eco-n-tech.co.uk/issues/23500',
    {
        tag: ['@ds_api', '@regression', '@positive', '@mutating', '@orders'],
    },
    () => {
        test('[API-ANALYTICS-004] Handles install_session lifecycle (start, end upsert, second end update, late recovery, source/UTM variants) and updates analytics_user_installs.last_version', async () => {
            const analyticsApi = new AnalyticsApi(requireApiUrl());
            const installId = crypto.randomUUID();
            const session1Id = crypto.randomUUID();
            const session2Id = crypto.randomUUID();
            const t0 = new Date(Date.now() - 48 * 3600_000);
            const t1 = new Date(t0.getTime() + 120_000);
            const t2 = new Date(t0.getTime() + 600_000);
            const tNow = new Date();
            const version1 = '1.7.81';
            const version2 = '1.7.82';

            // 1. Start session 1 with explicit UTM + push/location flags
            const startRes = await analyticsApi.sendSessionEvents(
                { installId, sessionId: session1Id, appVersion: version1, osType: 'ios' },
                [
                    {
                        table: 'install_session',
                        session_id: session1Id,
                        start_date: t0.toISOString(),
                        end_date: null,
                        flags: 24,
                        source: 'deep_link',
                        utm_source: 'meta',
                        utm_medium: 'paid_social',
                        utm_campaign: 'ds_retarget',
                    },
                ]
            );
            expect(startRes.data).toEqual({ accepted: 1, rejected: [] });

            // Verify initial last_version persisted before bumping to version2
            const adminApi = new DjangoAdminApi();
            const initialInstall = await adminApi.getUserInstallFields(installId);
            expect(initialInstall.exists).toBe(true);
            expect(initialInstall.lastVersion).toBe(version1);

            // 2. End session 1 (upsert by session_id) + re-update end_date within 30m window
            const end1Res = await analyticsApi.sendSessionEvents(
                { installId, sessionId: session1Id, appVersion: version1, osType: 'ios' },
                [
                    {
                        table: 'install_session',
                        session_id: session1Id,
                        start_date: t0.toISOString(),
                        end_date: t1.toISOString(),
                        flags: 24,
                        source: 'deep_link',
                    },
                ]
            );
            expect(end1Res.data).toEqual({ accepted: 1, rejected: [] });

            // 3. Late end_date recovery + new session 2 with null UTM & android OS + bumped appVersion
            const lateAndNextRes = await analyticsApi.sendSessionEvents(
                { installId, sessionId: session2Id, appVersion: version2, osType: 'android' },
                [
                    {
                        table: 'install_session',
                        session_id: session1Id,
                        start_date: t0.toISOString(),
                        end_date: t2.toISOString(),
                        flags: 16,
                        source: 'push',
                    },
                    {
                        table: 'install_session',
                        session_id: session2Id,
                        start_date: tNow.toISOString(),
                        end_date: null,
                        flags: 8,
                        source: 'push',
                        utm_source: null,
                        utm_medium: null,
                        utm_campaign: null,
                    },
                ]
            );
            expect(lateAndNextRes.data).toEqual({ accepted: 2, rejected: [] });

            // Verify analytics_user_installs.last_version updated from version1 -> version2 in DB
            const userInstall = await adminApi.getUserInstallFields(installId);
            expect(userInstall.exists).toBe(true);
            expect(userInstall.lastVersion).toBe(version2);
        });

        test('[API-ANALYTICS-005] Accepts all 20 session_onboarding steps (Show + Finish + data.value) across Onboarding, Serp, Map, JDP and deduplicates retries', async () => {
            const analyticsApi = new AnalyticsApi(requireApiUrl());
            const installId = crypto.randomUUID();
            const sessionId = crypto.randomUUID();
            const baseMs = Date.now();

            const events: Array<Record<string, unknown>> = [];
            let offsetSec = 0;

            for (const step of ALL_20_ONBOARDING_STEPS) {
                const showDate = new Date(baseMs + offsetSec * 1000).toISOString();
                offsetSec += 1;
                events.push({
                    table: 'session_onboarding',
                    session_id: sessionId,
                    date: showDate,
                    placement: step.placement,
                    step_name: step.step_name,
                    action_id: 1,
                    flags: 2,
                    data: null,
                });

                for (const val of step.finishValues) {
                    const finishDate = new Date(baseMs + offsetSec * 1000).toISOString();
                    offsetSec += 1;
                    events.push({
                        table: 'session_onboarding',
                        session_id: sessionId,
                        date: finishDate,
                        placement: step.placement,
                        step_name: step.step_name,
                        action_id: 2,
                        flags: 2,
                        data: val === null ? null : { value: val },
                    });
                }
            }

            // Send in chunks of <= 50 events
            for (let i = 0; i < events.length; i += 40) {
                const chunk = events.slice(i, i + 40);
                const res = await analyticsApi.sendSessionEvents({ installId, sessionId }, chunk);
                expect(res.data.accepted).toBe(chunk.length);
                expect(res.data.rejected).toEqual([]);
            }

            // Retry identical (session_id, step_name, action_id, date) must deduplicate cleanly
            const retryRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, [events[0], events[1]]);
            expect(retryRes.data).toEqual({ accepted: 2, rejected: [] });
        });

        test('[API-ANALYTICS-006] Accepts full session_search, all 8 session_search_action types, session_jdp (incl. bit 16 direct open), and all 10 session_jdp_action types', async () => {
            const analyticsApi = new AnalyticsApi(requireApiUrl());
            const installId = crypto.randomUUID();
            const sessionId = crypto.randomUUID();
            const searchSerpId = crypto.randomUUID();
            const searchMapId = crypto.randomUUID();
            const searchErrId = crypto.randomUUID();
            const jdpFromSearchId = crypto.randomUUID();
            const jdpDirectId = crypto.randomUUID();
            const orderId = crypto.randomUUID();
            const now = new Date().toISOString();

            const searchEvents = [
                {
                    table: 'session_search',
                    session_id: sessionId,
                    search_id: searchSerpId,
                    date: now,
                    type: 'serp',
                    keyword: 'вантажник',
                    region: 'Київ',
                    result_total: 0,
                    flags: 14, // 2 (success) | 4 (is_auth) | 8 (geo)
                },
                {
                    table: 'session_search',
                    session_id: sessionId,
                    search_id: searchMapId,
                    date: now,
                    type: 'map',
                    keyword: null,
                    region: 'Львів',
                    result_total: 12,
                    flags: 2,
                },
                {
                    table: 'session_search',
                    session_id: sessionId,
                    search_id: searchErrId,
                    date: now,
                    type: 'serp',
                    keyword: 'дизайнер',
                    region: null,
                    result_total: null,
                    flags: 5, // 1 (error) | 4 (is_auth)
                },
            ];

            const allSearchActions = [
                'click_input_keyword',
                'keyword_input_success',
                'click_input_region',
                'region_input_success',
                'click_switch_to_map',
                'click_switch_to_serp',
                'click_my_location',
                'click_on_map',
            ].map((type) => ({
                table: 'session_search_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                search_id: type === 'click_on_map' || type === 'click_my_location' ? searchMapId : searchSerpId,
                date: now,
                type,
                flags: 2,
                data: type === 'click_on_map' ? { order_id: orderId } : null,
            }));

            const jdpEvents = [
                {
                    table: 'session_jdp',
                    session_id: sessionId,
                    jdp_id: jdpFromSearchId,
                    date: now,
                    order_id: orderId,
                    search_id: searchSerpId,
                    flags: 4, // Apply available
                    data: null,
                },
                {
                    table: 'session_jdp',
                    session_id: sessionId,
                    jdp_id: jdpDirectId,
                    date: now,
                    order_id: orderId,
                    search_id: null,
                    flags: 24, // 8 (remind/refuse active) | 16 (opened without SERP/Map)
                    data: null,
                },
            ];

            const allJdpActions = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((actionType) => ({
                table: 'session_jdp_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                jdp_id: actionType >= 9 ? jdpDirectId : jdpFromSearchId,
                date: now,
                action_type: actionType,
                flags: actionType === 1 ? 6 : 2, // View may include bit 4 (apply available)
                data: actionType === 8 ? { apply_id: crypto.randomUUID(), shift_id: crypto.randomUUID() } : null,
            }));

            const allEvents = [...searchEvents, ...allSearchActions, ...jdpEvents, ...allJdpActions];
            const res = await analyticsApi.sendSessionEvents({ installId, sessionId }, allEvents);
            expect(res.data.accepted).toBe(allEvents.length);
            expect(res.data.rejected).toEqual([]);

            // Retry same search_id and jdp_id must be idempotent
            const retryRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, [
                searchEvents[0],
                jdpEvents[0],
            ]);
            expect(retryRes.data).toEqual({ accepted: 2, rejected: [] });
        });

        test('[API-ANALYTICS-007] Accepts all 4 session_action bottom tab types and deduplicates retries by action_id PK', async () => {
            const analyticsApi = new AnalyticsApi(requireApiUrl());
            const installId = crypto.randomUUID();
            const sessionId = crypto.randomUUID();
            const now = new Date().toISOString();

            const tabEvents = (
                ['click_search_tab', 'click_tasks_tab', 'click_shift_tab', 'click_profile_tab'] as const
            ).map((type) => ({
                table: 'session_action' as const,
                session_id: sessionId,
                action_id: crypto.randomUUID(),
                date: now,
                type,
                flags: 6, // 2 (success) | 4 (is_auth)
            }));

            const firstRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, tabEvents);
            expect(firstRes.data).toEqual({ accepted: 4, rejected: [] });

            // Retry same action_id PK must succeed idempotently
            const retryRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, [tabEvents[0]]);
            expect(retryRes.data).toEqual({ accepted: 1, rejected: [] });
        });

        test('[API-ANALYTICS-008] Accepts exact maximum batch size boundary of 50 events in a single request', async () => {
            const analyticsApi = new AnalyticsApi(requireApiUrl());
            const installId = crypto.randomUUID();
            const sessionId = crypto.randomUUID();
            const now = new Date().toISOString();

            const exact50 = Array.from({ length: 50 }, () => ({
                table: 'session_action' as const,
                session_id: sessionId,
                action_id: crypto.randomUUID(),
                date: now,
                type: 'click_search_tab' as const,
                flags: 2,
            }));

            const res = await analyticsApi.sendSessionEvents({ installId, sessionId }, exact50);
            expect(res.data.accepted).toBe(50);
            expect(res.data.rejected).toEqual([]);
        });
    }
);
