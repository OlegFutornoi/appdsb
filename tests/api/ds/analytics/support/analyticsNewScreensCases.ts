import crypto from 'node:crypto';
import {
    ANALYTICS_FLAGS,
    ANALYTICS_LIMITS,
    ANALYTICS_SERVER_ONLY_TABLES,
} from '@shared/api/ds/schemas/analyticsCatalog.js';
import type { AnalyticsEvent } from '@shared/api/ds/schemas/analytics.schema.js';

export const NEW_SCREEN_SEARCH_FLAGS = [
    32,
    64,
    128,
    32 | 64 | 128,
    ANALYTICS_FLAGS.COMMON.SUCCESS | 32 | 128,
    ANALYTICS_LIMITS.FLAGS_MAX_VALUE,
] as const;

export const NEW_SCREEN_SEARCH_ACTION_TYPES = [
    'click_tag',
    'click_calendar',
    'click_filters',
    'click_location',
    's'.repeat(ANALYTICS_LIMITS.ACTION_TYPE_MAX_LEN),
] as const;

export const NEW_SCREEN_SESSION_ACTION_TYPES = [
    'click_tag',
    'click_calendar',
    'click_filters',
    'click_location',
    'a'.repeat(ANALYTICS_LIMITS.ACTION_TYPE_MAX_LEN),
] as const;

export const NEW_SCREEN_JDP_FLAGS = [
    ANALYTICS_FLAGS.JDP.SECURITY_CHECK_REQUIRED,
    64,
    128,
    ANALYTICS_FLAGS.JDP.APPLY_AVAILABLE | ANALYTICS_FLAGS.JDP.OPENED_WITHOUT_SEARCH | 64,
    ANALYTICS_FLAGS.JDP.SECURITY_CHECK_REQUIRED | 64 | 128,
] as const;

export const NEW_SCREEN_JDP_ACTION_TYPES = [11, 12, 13, 99, ANALYTICS_LIMITS.ACTION_TYPE_MAX_VALUE] as const;

export interface AnalyticsInvalidCase {
    readonly label: string;
    readonly expectedErrorKey: string;
    readonly event: Record<string, unknown>;
}

export function buildNewScreensPositiveBatch(context: {
    sessionId: string;
    searchId: string;
    jdpId: string;
    orderId: string;
    now: string;
}): AnalyticsEvent[] {
    const { sessionId, searchId, jdpId, orderId, now } = context;

    const searchEvents: AnalyticsEvent[] = NEW_SCREEN_SEARCH_FLAGS.map((flags, idx) => ({
        table: 'session_search',
        session_id: sessionId,
        search_id: idx === 0 ? searchId : crypto.randomUUID(),
        date: now,
        type: idx % 2 === 0 ? 'serp' : 'map',
        keyword: idx === 0 ? 'касир' : null,
        region: 'Київ',
        result_total: idx * 3,
        flags,
        data: { source: 'new_screens_23713', flag_case: flags },
    }));

    const searchActionEvents: AnalyticsEvent[] = NEW_SCREEN_SEARCH_ACTION_TYPES.map((type, idx) => ({
        table: 'session_search_action',
        session_id: sessionId,
        event_id: crypto.randomUUID(),
        search_id: searchId,
        date: now,
        type,
        flags: 32 | ANALYTICS_FLAGS.COMMON.SUCCESS,
        data: idx === 0 ? { tag: 'today', calendar_day: '2026-12-25' } : null,
    }));

    const sessionActionEvents: AnalyticsEvent[] = NEW_SCREEN_SESSION_ACTION_TYPES.map((type, idx) => ({
        table: 'session_action',
        session_id: sessionId,
        action_id: crypto.randomUUID(),
        date: now,
        type,
        flags: 64 | ANALYTICS_FLAGS.COMMON.SUCCESS,
        data: idx === 1 ? { screen: 'header_calendar' } : null,
    }));

    const jdpEvents: AnalyticsEvent[] = NEW_SCREEN_JDP_FLAGS.map((flags, idx) => ({
        table: 'session_jdp',
        session_id: sessionId,
        jdp_id: idx === 0 ? jdpId : crypto.randomUUID(),
        date: now,
        order_id: orderId,
        search_id: idx % 2 === 0 ? searchId : null,
        flags,
        data: { screen: 'queue_time_sheet', flag_case: flags },
    }));

    const jdpActionEvents: AnalyticsEvent[] = NEW_SCREEN_JDP_ACTION_TYPES.map((actionType, idx) => ({
        table: 'session_jdp_action',
        session_id: sessionId,
        event_id: crypto.randomUUID(),
        jdp_id: jdpId,
        date: now,
        action_type: actionType,
        flags: 128 | ANALYTICS_FLAGS.COMMON.SUCCESS,
        data: idx === 0 ? { queue_position: 1, shift_window: '09:00-18:00' } : { action_type: actionType },
    }));

    return [...searchEvents, ...searchActionEvents, ...sessionActionEvents, ...jdpEvents, ...jdpActionEvents];
}

export function buildNewScreensNegativeCases(context: {
    sessionId: string;
    searchId: string;
    jdpId: string;
    orderId: string;
    now: string;
}): AnalyticsInvalidCase[] {
    const { sessionId, searchId, jdpId, orderId, now } = context;
    const tooLongType = 'x'.repeat(ANALYTICS_LIMITS.ACTION_TYPE_MAX_LEN + 1);

    return [
        {
            label: 'session_search_action empty type',
            expectedErrorKey: 'type',
            event: {
                table: 'session_search_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                search_id: searchId,
                date: now,
                type: '',
                flags: 2,
            },
        },
        {
            label: 'session_search_action type > 32 chars (33)',
            expectedErrorKey: 'type',
            event: {
                table: 'session_search_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                search_id: searchId,
                date: now,
                type: tooLongType,
                flags: 2,
            },
        },
        {
            label: 'session_search_action whitespace-only type ("   ")',
            expectedErrorKey: 'type',
            event: {
                table: 'session_search_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                search_id: searchId,
                date: now,
                type: '   ',
                flags: 2,
            },
        },
        {
            label: 'session_search_action null type',
            expectedErrorKey: 'type',
            event: {
                table: 'session_search_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                search_id: searchId,
                date: now,
                type: null,
                flags: 2,
            },
        },
        {
            label: 'session_action empty type',
            expectedErrorKey: 'type',
            event: {
                table: 'session_action',
                session_id: sessionId,
                action_id: crypto.randomUUID(),
                date: now,
                type: '',
                flags: 2,
            },
        },
        {
            label: 'session_action type > 32 chars (33)',
            expectedErrorKey: 'type',
            event: {
                table: 'session_action',
                session_id: sessionId,
                action_id: crypto.randomUUID(),
                date: now,
                type: tooLongType,
                flags: 2,
            },
        },
        {
            label: 'session_action whitespace-only type ("   ")',
            expectedErrorKey: 'type',
            event: {
                table: 'session_action',
                session_id: sessionId,
                action_id: crypto.randomUUID(),
                date: now,
                type: '   ',
                flags: 2,
            },
        },
        {
            label: 'session_action null type',
            expectedErrorKey: 'type',
            event: {
                table: 'session_action',
                session_id: sessionId,
                action_id: crypto.randomUUID(),
                date: now,
                type: null,
                flags: 2,
            },
        },
        {
            label: 'session_jdp_action action_type = 0',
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
            label: 'session_jdp_action action_type = -1',
            expectedErrorKey: 'action_type',
            event: {
                table: 'session_jdp_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                jdp_id: jdpId,
                date: now,
                action_type: -1,
                flags: 2,
            },
        },
        {
            label: 'session_jdp_action action_type > int16 max (32768)',
            expectedErrorKey: 'action_type',
            event: {
                table: 'session_jdp_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                jdp_id: jdpId,
                date: now,
                action_type: ANALYTICS_LIMITS.ACTION_TYPE_MAX_VALUE + 1,
                flags: 2,
            },
        },
        {
            label: 'session_jdp_action action_type float (11.5)',
            expectedErrorKey: 'action_type',
            event: {
                table: 'session_jdp_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                jdp_id: jdpId,
                date: now,
                action_type: 11.5,
                flags: 2,
            },
        },
        {
            label: 'session_jdp_action action_type null',
            expectedErrorKey: 'action_type',
            event: {
                table: 'session_jdp_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                jdp_id: jdpId,
                date: now,
                action_type: null,
                flags: 2,
            },
        },
        {
            label: 'session_jdp_action action_type non-integer string ("invalid_int")',
            expectedErrorKey: 'action_type',
            event: {
                table: 'session_jdp_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                jdp_id: jdpId,
                date: now,
                action_type: 'invalid_int',
                flags: 2,
            },
        },
        {
            label: 'session_search negative flags (-1)',
            expectedErrorKey: 'flags',
            event: {
                table: 'session_search',
                session_id: sessionId,
                search_id: searchId,
                date: now,
                type: 'serp',
                keyword: null,
                region: null,
                result_total: 0,
                flags: -1,
            },
        },
        {
            label: 'session_search flags > int32 max (2147483648)',
            expectedErrorKey: 'flags',
            event: {
                table: 'session_search',
                session_id: sessionId,
                search_id: searchId,
                date: now,
                type: 'serp',
                keyword: null,
                region: null,
                result_total: 0,
                flags: ANALYTICS_LIMITS.FLAGS_MAX_VALUE + 1,
            },
        },
        {
            label: 'session_search_action negative flags (-1)',
            expectedErrorKey: 'flags',
            event: {
                table: 'session_search_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                search_id: searchId,
                date: now,
                type: 'click_tag',
                flags: -1,
            },
        },
        {
            label: 'session_jdp negative flags (-1)',
            expectedErrorKey: 'flags',
            event: {
                table: 'session_jdp',
                session_id: sessionId,
                jdp_id: crypto.randomUUID(),
                date: now,
                order_id: orderId,
                search_id: null,
                flags: -1,
            },
        },
        {
            label: 'session_jdp_action negative flags (-1)',
            expectedErrorKey: 'flags',
            event: {
                table: 'session_jdp_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                jdp_id: jdpId,
                date: now,
                action_type: 11,
                flags: -1,
            },
        },
        {
            label: 'session_action negative flags (-1)',
            expectedErrorKey: 'flags',
            event: {
                table: 'session_action',
                session_id: sessionId,
                action_id: crypto.randomUUID(),
                date: now,
                type: 'click_tag',
                flags: -1,
            },
        },
        {
            label: 'session_onboarding invalid action_id = 3 (unchanged table guard)',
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
        ...ANALYTICS_SERVER_ONLY_TABLES.map((table) => ({
            label: `server-only table ${table} rejected`,
            expectedErrorKey: 'table',
            event: {
                table,
                session_id: sessionId,
                date: now,
                flags: 2,
            },
        })),
    ];
}

export function buildNewScreensSecurityFuzzEvents(context: {
    sessionId: string;
    searchId: string;
    now: string;
}): Array<Record<string, unknown>> {
    const { sessionId, searchId, now } = context;
    return [
        {
            table: 'session_search_action',
            session_id: sessionId,
            event_id: crypto.randomUUID(),
            search_id: searchId,
            date: now,
            type: "' OR '1'='1' --",
            flags: 32,
            data: { payload: '<script>alert(1)</script>', path: '../../etc/passwd' },
        },
        {
            table: 'session_action',
            session_id: sessionId,
            action_id: crypto.randomUUID(),
            date: now,
            type: '<script>alert(1)</script>',
            flags: 64,
            data: { sql: "'; DROP TABLE session_action; --" },
        },
    ];
}

export interface MixedBatchExpectedRejection {
    readonly index: number;
    readonly expectedErrorKey: string;
    readonly label: string;
}

export function buildNewScreensMixedBatch(context: {
    sessionId: string;
    searchId: string;
    jdpId: string;
    now: string;
}): {
    events: Array<Record<string, unknown>>;
    expectedAccepted: number;
    expectedRejections: readonly MixedBatchExpectedRejection[];
} {
    const { sessionId, searchId, jdpId, now } = context;
    return {
        events: [
            {
                table: 'session_search_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                search_id: searchId,
                date: now,
                type: 'click_tag',
                flags: 32,
                data: { mixed: true },
            },
            {
                table: 'session_search_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                search_id: searchId,
                date: now,
                type: 'z'.repeat(ANALYTICS_LIMITS.ACTION_TYPE_MAX_LEN + 1),
                flags: 32,
            },
            {
                table: 'session_jdp_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                jdp_id: jdpId,
                date: now,
                action_type: 11,
                flags: 64,
                data: { mixed: true },
            },
            {
                table: 'session_jdp_action',
                session_id: sessionId,
                event_id: crypto.randomUUID(),
                jdp_id: jdpId,
                date: now,
                action_type: ANALYTICS_LIMITS.ACTION_TYPE_MAX_VALUE + 1,
                flags: 64,
            },
        ],
        expectedAccepted: 2,
        expectedRejections: [
            { index: 1, expectedErrorKey: 'type', label: '33-char type rejected in mixed batch' },
            { index: 3, expectedErrorKey: 'action_type', label: '32768 action_type rejected in mixed batch' },
        ],
    };
}
