export type TokenFetcher = () => Promise<string>;

/**
 * Caches the Manager Admin auth token across requests, deduplicates concurrent
 * login requests, and supports forced refresh on 401.
 */
export class AuthManager {
    private token: string | null;
    private pendingFetch: Promise<string> | null = null;
    private generation = 0;
    private readonly fetchToken: TokenFetcher;

    constructor(fetchToken: TokenFetcher, initialToken?: string) {
        this.fetchToken = fetchToken;
        this.token = initialToken || null;
    }

    async getToken(forceRefresh = false): Promise<string> {
        if (this.token && !forceRefresh) {
            return this.token;
        }
        if (forceRefresh) {
            this.clear();
        }
        if (!this.pendingFetch) {
            const fetchGen = this.generation;
            this.pendingFetch = this.fetchToken()
                .then((newToken) => {
                    if (this.generation === fetchGen) {
                        this.token = newToken;
                    }
                    return newToken;
                })
                .finally(() => {
                    if (this.generation === fetchGen) {
                        this.pendingFetch = null;
                    }
                });
        }
        return this.pendingFetch;
    }

    async getAuthHeader(forceRefresh = false): Promise<Record<string, string>> {
        const token = await this.getToken(forceRefresh);
        return { Authorization: `Bearer ${token}` };
    }

    clear(): void {
        this.generation++;
        this.token = null;
        this.pendingFetch = null;
    }
}
