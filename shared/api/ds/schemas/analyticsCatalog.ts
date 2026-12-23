/**
 * Single Source of Truth (SSOT) catalog for DS Product Analytics (`#23465` BE / `#23500` Mobile).
 *
 * Add any new table, onboarding step, action type, or flag bit HERE first:
 * - `shared/api/schemas/analytics.schema.ts` builds Zod v4 enums/validators directly from this file.
 * - `tests/api/analytics/*.spec.ts` iterate over these definitions automatically.
 */

export const ANALYTICS_LIMITS = {
    MAX_BATCH_SIZE: 50,
    INSTALL_RATE_LIMIT_PER_MIN: 30,
    IP_RATE_LIMIT_PER_MIN: 120,
    ACTION_TYPE_MAX_LEN: 32,
    ACTION_TYPE_MAX_VALUE: 32_767,
    FLAGS_MAX_VALUE: 2_147_483_647,
} as const;

/**
 * Product Events catalog (`POST /api/v1/analytics/events/` — Redmine #23541).
 */
export const PRODUCT_EVENTS_MAX_BATCH_SIZE = 50;

export const PRODUCT_EVENT_CLIENT_NAMES = ['onboarding_complete', 'first_feed_viewed', 'first_order_viewed'] as const;
export type ProductEventClientName = (typeof PRODUCT_EVENT_CLIENT_NAMES)[number];

export const PRODUCT_EVENT_SERVER_ONLY_NAMES = ['first_shift_applied', 'af_complete_registration'] as const;

export const PRODUCT_EVENT_INVALID_NAMES = [
    'feed_viewed',
    'first_order_click',
    'order_viewed',
    'shift_applied',
    'first_shift_assigned',
] as const;

export const ANALYTICS_CLIENT_TABLES = [
    'install_session',
    'session_onboarding',
    'session_search',
    'session_search_action',
    'session_jdp',
    'session_jdp_action',
    'session_action',
] as const;

export const ANALYTICS_SERVER_ONLY_TABLES = ['session_apply', 'session_apply_status'] as const;

export const INSTALL_SESSION_SOURCES = ['open_app', 'push', 'deep_link'] as const;

export const ONBOARDING_PLACEMENTS = ['Onboarding', 'Serp', 'Map', 'JDP'] as const;
export type OnboardingPlacement = (typeof ONBOARDING_PLACEMENTS)[number];

export const ONBOARDING_ACTION_IDS = {
    SHOW: 1,
    FINISH: 2,
} as const;

export interface OnboardingStepDefinition {
    readonly placement: OnboardingPlacement;
    readonly step_name: string;
    readonly finishValues: readonly (string | null)[];
}

export const ONBOARDING_STEPS: readonly OnboardingStepDefinition[] = [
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
] as const;

export const SEARCH_TYPES = ['serp', 'map'] as const;

export const SEARCH_ACTION_TYPES = [
    'click_input_keyword',
    'keyword_input_success',
    'click_input_region',
    'region_input_success',
    'click_switch_to_map',
    'click_switch_to_serp',
    'click_my_location',
    'click_on_map',
] as const;

export const JDP_ACTION_TYPES = {
    VIEW: 1,
    CLICK_SUPPORT: 2,
    CLICK_DIRECTIONS: 3,
    CLICK_SHIFT: 4,
    CLICK_SHIFT_TIME: 5,
    SHIFT_SELECTED: 6,
    CLICK_APPLY: 7,
    APPLY_SUCCESS: 8,
    CLICK_REFUSE: 9,
    CLICK_REMIND: 10,
} as const;

export const JDP_ACTION_TYPE_VALUES = [
    JDP_ACTION_TYPES.VIEW,
    JDP_ACTION_TYPES.CLICK_SUPPORT,
    JDP_ACTION_TYPES.CLICK_DIRECTIONS,
    JDP_ACTION_TYPES.CLICK_SHIFT,
    JDP_ACTION_TYPES.CLICK_SHIFT_TIME,
    JDP_ACTION_TYPES.SHIFT_SELECTED,
    JDP_ACTION_TYPES.CLICK_APPLY,
    JDP_ACTION_TYPES.APPLY_SUCCESS,
    JDP_ACTION_TYPES.CLICK_REFUSE,
    JDP_ACTION_TYPES.CLICK_REMIND,
] as const;

export const SESSION_ACTION_TYPES = [
    'click_search_tab',
    'click_tasks_tab',
    'click_shift_tab',
    'click_profile_tab',
] as const;

export const ANALYTICS_FLAGS = {
    INSTALL_SESSION: {
        RETURNED_USER: 1,
        AUTHORIZED: 2,
        CONTRACT_SIGNED: 4,
        PUSH_ENABLED: 8,
        LOCATION_ENABLED: 16,
    },
    COMMON: {
        NONE: 0,
        ERROR: 1,
        SUCCESS: 2,
        IS_AUTH: 4,
        IS_GEO_ENABLED: 8,
    },
    JDP: {
        JOOBLE: 2,
        APPLY_AVAILABLE: 4,
        REMIND_OR_REFUSE_ACTIVE: 8,
        OPENED_WITHOUT_SEARCH: 16,
        SECURITY_CHECK_REQUIRED: 32,
    },
} as const;
