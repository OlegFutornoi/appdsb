export function futureDateStr(daysAhead: number): string {
    return new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);
}

export function serializeBody(data: unknown): string {
    return typeof data === 'string' ? data : JSON.stringify(data);
}
