export function stringifyErrorBody(data: unknown): string {
    return typeof data === 'string' ? data : JSON.stringify(data);
}
