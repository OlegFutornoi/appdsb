export type TokenFetcher = () => Promise<string>;

/**
 * Caches the Manager Admin auth token across requests, deduplicates concurrent
 * login requests, and supports forced refresh on 401.
 */
export class AuthManager {
    private token: string | null;
    private pendingFetch: Promise<string> | null = null;
    private readonly fetchToken: TokenFetcher;

    constructor(fetchToken: TokenFetcher, initialToken?: string) {
        this.fetchToken = fetchToken;
        this.token = initialToken || null;
    }

    async getToken(forceRefresh = false): Promise<string> {
        if (this.token && !forceRefresh) {
            return this.token;
        }
        if (!this.pendingFetch) {
            this.pendingFetch = this.fetchToken()
                .then((newToken) => {
                    this.token = newToken;
                    return newToken;
                })
                .finally(() => {
                    this.pendingFetch = null;
                });
        }
        return this.pendingFetch;
    }

    async getAuthHeader(forceRefresh = false): Promise<Record<string, string>> {
        const token = await this.getToken(forceRefresh);
        return { Authorization: `Bearer ${token}` };
    }

    clear(): void {
        this.token = null;
    }
}
