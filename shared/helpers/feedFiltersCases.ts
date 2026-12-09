/**
 * Declarative Single Source of Truth for Redmine #23553:
 * Feed Quick Filters (tags + brands) & HR WorkSpace Order Criteria.
 *
 * Adding a new feed tag or enabling `remote` requires editing ONLY this catalog.
 */

export type FeedTagSourceDictionary = 'order_advantages' | 'key_requirements' | 'experience_requirements2' | 'none';

export interface CanonicalFeedTagSpec {
    readonly code: string;
    readonly title: string;
    readonly isAvailable: boolean;
    /** HR dictionary backing this tag in POST /v1/orders/external/. */
    readonly sourceDictionary: FeedTagSourceDictionary;
    /** Exact dictionary title in HR WorkSpace (null when unavailable). */
    readonly dictionaryTitle: string | null;
}

/**
 * Canonical 8 feed tags in the exact order mandated by Redmine #23553 (Journals #125464 & #125516).
 */
export const CANONICAL_FEED_TAGS: readonly CanonicalFeedTagSpec[] = [
    {
        code: 'no_experience',
        title: 'Без досвіду',
        isAvailable: true,
        sourceDictionary: 'experience_requirements2',
        dictionaryTitle: 'Без досвіду',
    },
    {
        code: 'night_shift',
        title: 'Нічні зміни',
        isAvailable: true,
        sourceDictionary: 'order_advantages',
        dictionaryTitle: 'Нічні зміни',
    },
    {
        code: 'weekend',
        title: 'На вихідні',
        isAvailable: true,
        sourceDictionary: 'order_advantages',
        dictionaryTitle: 'На вихідні',
    },
    {
        code: 'housing',
        title: 'З проживанням',
        isAvailable: true,
        sourceDictionary: 'order_advantages',
        dictionaryTitle: 'З проживанням',
    },
    {
        code: 'own_car',
        title: 'Своє авто',
        isAvailable: true,
        sourceDictionary: 'key_requirements',
        dictionaryTitle: 'Своє авто',
    },
    {
        code: 'reservation',
        title: 'З бронюванням',
        isAvailable: true,
        sourceDictionary: 'order_advantages',
        dictionaryTitle: 'З бронюванням',
    },
    {
        code: 'teens',
        title: 'Робота для підлітків',
        isAvailable: true,
        sourceDictionary: 'order_advantages',
        dictionaryTitle: 'Робота для підлітків',
    },
    {
        code: 'remote',
        title: 'Віддалена робота',
        isAvailable: false,
        sourceDictionary: 'none',
        dictionaryTitle: null,
    },
] as const;

export const AVAILABLE_FEED_TAGS = CANONICAL_FEED_TAGS.filter((t) => t.isAvailable);

export const UNAVAILABLE_FEED_TAGS = CANONICAL_FEED_TAGS.filter((t) => !t.isAvailable);

/** Required HR WorkSpace Step 2 (`order_advantages`) chip titles for #23553. */
export const REQUIRED_HR_STEP2_ADVANTAGE_TITLES: readonly string[] = CANONICAL_FEED_TAGS.filter(
    (t) => t.sourceDictionary === 'order_advantages' && t.dictionaryTitle !== null
).map((t) => t.dictionaryTitle as string);

/** Required HR WorkSpace Step 3 (`key_requirements`) chip titles for #23553. */
export const REQUIRED_HR_STEP3_KEY_REQUIREMENT_TITLES: readonly string[] = CANONICAL_FEED_TAGS.filter(
    (t) => t.sourceDictionary === 'key_requirements' && t.dictionaryTitle !== null
).map((t) => t.dictionaryTitle as string);

/** Required HR WorkSpace Step 3 (`experience_requirements2`) option titles for #23553. */
export const REQUIRED_HR_STEP3_EXPERIENCE_TITLES: readonly string[] = CANONICAL_FEED_TAGS.filter(
    (t) => t.sourceDictionary === 'experience_requirements2' && t.dictionaryTitle !== null
).map((t) => t.dictionaryTitle as string);

export interface FeedTagNegativeCase {
    readonly id: string;
    readonly tagsParam: string;
    readonly expectEmpty: boolean;
    readonly description: string;
}

export const FEED_TAG_NEGATIVE_BVA_CASES: readonly FeedTagNegativeCase[] = [
    {
        id: 'unavailable-remote',
        tagsParam: 'remote',
        expectEmpty: true,
        description: 'Unavailable chip code "remote" returns empty list',
    },
    {
        id: 'unknown-code',
        tagsParam: 'nonexistent_tag_23553',
        expectEmpty: true,
        description: 'Unknown tag code returns empty list',
    },
    {
        id: 'legacy-minors-alias',
        tagsParam: 'minors',
        expectEmpty: true,
        description: 'Deprecated code "minors" (renamed to "teens") returns empty list',
    },
    {
        id: 'valid-plus-unavailable',
        tagsParam: 'no_experience,remote',
        expectEmpty: true,
        description: 'Valid tag combined with unavailable "remote" returns empty list (AND)',
    },
    {
        id: 'valid-plus-unknown',
        tagsParam: 'housing,unknown_xyz',
        expectEmpty: true,
        description: 'Valid tag combined with unknown tag returns empty list (AND)',
    },
    {
        id: 'uppercase-tag-code',
        tagsParam: 'NO_EXPERIENCE',
        expectEmpty: true,
        description: 'Uppercase tag code does not match snake_case tag codes',
    },
    {
        id: 'empty-tag-param',
        tagsParam: '',
        expectEmpty: false,
        description: 'Empty tags parameter is ignored gracefully without 500',
    },
    {
        id: 'commas-only',
        tagsParam: ',,,',
        expectEmpty: false,
        description: 'Commas-only tags parameter does not crash backend',
    },
    {
        id: 'whitespace-only',
        tagsParam: '   ',
        expectEmpty: false,
        description: 'Whitespace-only tags parameter does not crash backend',
    },
];

export interface FeedBrandNegativeCase {
    readonly id: string;
    readonly brands: readonly string[];
    readonly expectEmpty: boolean;
    readonly description: string;
}

export const FEED_BRAND_NEGATIVE_BVA_CASES: readonly FeedBrandNegativeCase[] = [
    {
        id: 'nonexistent-brand',
        brands: ['__AQATEST_NONEXISTENT_BRAND_23553__'],
        expectEmpty: true,
        description: 'Nonexistent brand name returns empty list',
    },
    {
        id: 'comma-joined-brands-not-split',
        brands: ['QA services,Аврора нова авто'],
        expectEmpty: true,
        description: 'Comma-joined brand param is treated literally (not split on comma)',
    },
    {
        id: 'whitespace-brand',
        brands: ['   '],
        expectEmpty: false,
        description: 'Whitespace-only brand param does not crash backend',
    },
    {
        id: 'empty-brand',
        brands: [''],
        expectEmpty: false,
        description: 'Empty brand param is ignored gracefully',
    },
];

export interface FeedSecurityFuzzCase {
    readonly id: string;
    readonly param: 'tags' | 'brand';
    readonly payload: string;
    readonly description: string;
}

/** OWASP API security fuzz payloads for `tags` and `brand` query parameters (MUST run in @mutating). */
export const FEED_FILTERS_SECURITY_FUZZ_CASES: readonly FeedSecurityFuzzCase[] = [
    {
        id: 'sqli-or-true-tags',
        param: 'tags',
        payload: "' OR '1'='1",
        description: 'SQLi tautology in tags must never bypass filter or leak errors',
    },
    {
        id: 'sqli-union-brand',
        param: 'brand',
        payload: "' UNION SELECT NULL,NULL--",
        description: 'SQLi UNION in brand must return 0 results and no DB trace',
    },
    {
        id: 'xss-script-brand',
        param: 'brand',
        payload: '<script>alert(1)</script>',
        description: 'XSS payload in brand must return 0 results and no reflection error',
    },
    {
        id: 'like-wildcard-percent-brand',
        param: 'brand',
        payload: '%',
        description: 'SQL LIKE wildcard "%" in brand must not act as match-all wildcard',
    },
    {
        id: 'like-wildcard-underscore-brand',
        param: 'brand',
        payload: '_',
        description: 'SQL LIKE wildcard "_" in brand must not act as single-char wildcard',
    },
    {
        id: 'oversized-tags-payload',
        param: 'tags',
        payload: 'a'.repeat(1024),
        description: 'Oversized 1024-char tags string must not trigger 500',
    },
    {
        id: 'oversized-brand-payload',
        param: 'brand',
        payload: 'B'.repeat(1024),
        description: 'Oversized 1024-char brand string must not trigger 500',
    },
];
