export type TokenFetcher = () => Promise<string>;

/**
 * Caches the Manager Admin auth token across requests and supports forced refresh on 401.
 */
export class AuthManager {
    private token: string | null;
    private readonly fetchToken: TokenFetcher;

    constructor(fetchToken: TokenFetcher, initialToken?: string) {
        this.fetchToken = fetchToken;
        this.token = initialToken || null;
    }

    async getToken(forceRefresh = false): Promise<string> {
        if (!this.token || forceRefresh) {
            this.token = await this.fetchToken();
        }
        return this.token;
    }

    async getAuthHeader(forceRefresh = false): Promise<Record<string, string>> {
        const token = await this.getToken(forceRefresh);
        return { Authorization: `Bearer ${token}` };
    }

    clear(): void {
        this.token = null;
    }
}
