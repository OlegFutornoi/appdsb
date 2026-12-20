export const FEED_QUERY_BVA_CASES: Array<{ label: string; query: Record<string, string | number> }> = [
    { label: 'limit=0', query: { limit: 0 } },
    { label: 'limit=-1', query: { limit: -1 } },
    { label: 'offset=-1', query: { offset: -1 } },
    { label: 'invalid ordering field', query: { ordering: 'nonexistent_field_xyz' } },
    { label: 'empty search string', query: { search: '' } },
    { label: 'oversized search string (256 chars)', query: { search: 'a'.repeat(256) } },
];
