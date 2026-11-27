import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';

/**
 * Optional lightweight Playwright session for hybrid E2E tests that must interact
 * with the Manager Admin Web UI alongside the real iPhone.
 * Prefer shared/api/ (API-first) whenever an HTTP endpoint exists.
 */
export class AdminWebSession {
    private browser: Browser | null = null;
    private context: BrowserContext | null = null;
    private page: Page | null = null;

    async open(options?: { headless?: boolean; baseURL?: string }): Promise<Page> {
        this.browser = await chromium.launch({ headless: options?.headless ?? true });
        this.context = await this.browser.newContext({
            baseURL: options?.baseURL,
            viewport: { width: 1440, height: 900 },
        });
        this.page = await this.context.newPage();
        return this.page;
    }

    getPage(): Page {
        if (!this.page) {
            throw new Error('AdminWebSession is not open. Call open() first.');
        }
        return this.page;
    }

    async close(): Promise<void> {
        await this.context?.close();
        await this.browser?.close();
        this.page = null;
        this.context = null;
        this.browser = null;
    }
}
