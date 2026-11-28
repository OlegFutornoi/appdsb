export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface HttpRequestOptions {
    method?: HttpMethod;
    headers?: Record<string, string>;
    query?: Record<string, string | number | boolean | undefined>;
    body?: unknown;
    timeoutMs?: number;
}

export interface HttpResponse<T = unknown> {
    status: number;
    ok: boolean;
    headers: Record<string, string>;
    data: T;
    durationMs: number;
}

export type HttpLogHook = (entry: {
    method: HttpMethod;
    url: string;
    status: number;
    durationMs: number;
    requestHeaders: Record<string, string>;
    requestBody?: unknown;
    responseBody: unknown;
}) => void | Promise<void>;

const SENSITIVE_KEYS = new Set([
    'authorization',
    'cookie',
    'set-cookie',
    'password',
    'token',
    'access',
    'access_token',
    'refresh',
    'refresh_token',
    'otp',
    'secret',
    'jwt',
    'api_key',
    'apikey',
    'x-api-key',
    'csrftoken',
    'x-csrftoken',
]);

export function maskSensitive(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map(maskSensitive);
    }
    if (value && typeof value === 'object') {
        const result: Record<string, unknown> = {};
        for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
            result[key] = SENSITIVE_KEYS.has(key.toLowerCase()) ? '***REDACTED***' : maskSensitive(val);
        }
        return result;
    }
    return value;
}

export class HttpClient {
    private readonly baseUrl: string;
    private readonly defaultHeaders: Record<string, string>;
    private readonly onLog?: HttpLogHook;

    constructor(baseUrl: string, options?: { defaultHeaders?: Record<string, string>; onLog?: HttpLogHook }) {
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.defaultHeaders = {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            ...options?.defaultHeaders,
        };
        this.onLog = options?.onLog;
    }

    async request<T = unknown>(endpoint: string, options: HttpRequestOptions = {}): Promise<HttpResponse<T>> {
        const method: HttpMethod = options.method ?? 'GET';
        const url = this.buildUrl(endpoint, options.query);
        const headers: Record<string, string> = {
            ...this.defaultHeaders,
            ...options.headers,
        };

        const maxAttempts = 3;
        let lastError: unknown;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 30000);
            const startedAt = Date.now();

            try {
                const response = await fetch(url, {
                    method,
                    headers,
                    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
                    signal: controller.signal,
                });

                const durationMs = Date.now() - startedAt;
                const rawText = await response.text();
                const data = this.parseBody<T>(rawText);
                const responseHeaders = Object.fromEntries(response.headers.entries());

                if (this.onLog) {
                    await this.onLog({
                        method,
                        url,
                        status: response.status,
                        durationMs,
                        requestHeaders: maskSensitive(headers) as Record<string, string>,
                        requestBody: maskSensitive(options.body),
                        responseBody: maskSensitive(data),
                    });
                }

                return {
                    status: response.status,
                    ok: response.ok,
                    headers: responseHeaders,
                    data,
                    durationMs,
                };
            } catch (error) {
                lastError = error;
                const code = (error as { cause?: { code?: string } })?.cause?.code ?? '';
                const isIdempotent = method === 'GET' || method === 'PUT' || method === 'DELETE';
                // Only retry non-idempotent POST/PATCH on pre-connection timeout to avoid duplicate server mutations
                const canRetry =
                    code === 'UND_ERR_CONNECT_TIMEOUT' ||
                    (isIdempotent && (code === 'ECONNRESET' || code === 'ETIMEDOUT'));
                if (!canRetry || attempt === maxAttempts) {
                    throw error;
                }
                await new Promise<void>((resolve) => setTimeout(resolve, attempt * 1000));
            } finally {
                clearTimeout(timeout);
            }
        }

        throw lastError;
    }

    get<T = unknown>(endpoint: string, options?: Omit<HttpRequestOptions, 'method' | 'body'>) {
        return this.request<T>(endpoint, { ...options, method: 'GET' });
    }

    post<T = unknown>(endpoint: string, body?: unknown, options?: Omit<HttpRequestOptions, 'method' | 'body'>) {
        return this.request<T>(endpoint, { ...options, method: 'POST', body });
    }

    put<T = unknown>(endpoint: string, body?: unknown, options?: Omit<HttpRequestOptions, 'method' | 'body'>) {
        return this.request<T>(endpoint, { ...options, method: 'PUT', body });
    }

    patch<T = unknown>(endpoint: string, body?: unknown, options?: Omit<HttpRequestOptions, 'method' | 'body'>) {
        return this.request<T>(endpoint, { ...options, method: 'PATCH', body });
    }

    delete<T = unknown>(endpoint: string, options?: Omit<HttpRequestOptions, 'method'>) {
        return this.request<T>(endpoint, { ...options, method: 'DELETE' });
    }

    private buildUrl(endpoint: string, query?: HttpRequestOptions['query']): string {
        const normalized = endpoint.startsWith('http') ? endpoint : `${this.baseUrl}/${endpoint.replace(/^\/+/, '')}`;
        if (!query) {
            return normalized;
        }
        const url = new URL(normalized);
        for (const [key, val] of Object.entries(query)) {
            if (val !== undefined) {
                url.searchParams.set(key, String(val));
            }
        }
        return url.toString();
    }

    private parseBody<T>(rawText: string): T {
        if (!rawText) {
            return null as T;
        }
        try {
            return JSON.parse(rawText) as T;
        } catch {
            return rawText as T;
        }
    }
}
