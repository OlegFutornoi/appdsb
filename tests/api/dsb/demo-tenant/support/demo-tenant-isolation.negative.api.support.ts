export function requireValue(value: string | null | undefined, label: string): string {
    if (!value) {
        throw new Error(`Missing prerequisite ${label} in two-tenant isolation context`);
    }
    return value;
}

export function extractListItems(data: unknown): unknown[] {
    if (Array.isArray(data)) {
        return data;
    }
    return (data as { results?: unknown[] } | null)?.results ?? [];
}
