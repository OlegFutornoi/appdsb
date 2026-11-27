export interface PollOptions {
    timeoutMs?: number;
    intervalMs?: number;
    description?: string;
}

/**
 * Polls an async predicate until it returns a truthy value or throws a clear timeout error.
 * Use this for async Mobile <-> Backend / Admin synchronization instead of fixed sleeps.
 */
export async function pollUntil<T>(
    fn: () => Promise<T | null | undefined | false>,
    options: PollOptions = {}
): Promise<T> {
    const timeoutMs = options.timeoutMs ?? 20000;
    const intervalMs = options.intervalMs ?? 1000;
    const description = options.description ?? 'condition';
    const deadline = Date.now() + timeoutMs;

    let lastError: unknown = null;

    while (Date.now() < deadline) {
        try {
            const result = await fn();
            if (result) {
                return result;
            }
            lastError = null;
        } catch (error) {
            lastError = error;
        }

        const remaining = deadline - Date.now();
        if (remaining <= 0) {
            break;
        }
        await new Promise((resolve) => setTimeout(resolve, Math.min(intervalMs, remaining)));
    }

    const suffix = lastError
        ? ` Last error: ${lastError instanceof Error ? lastError.message : String(lastError)}`
        : '';
    throw new Error(`Timed out after ${timeoutMs}ms waiting for ${description}.${suffix}`);
}
