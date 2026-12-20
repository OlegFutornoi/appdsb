export function serializeBody(data: unknown): string {
    return typeof data === 'string' ? data : JSON.stringify(data);
}
