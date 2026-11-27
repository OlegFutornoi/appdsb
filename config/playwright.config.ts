import 'dotenv/config';
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
    testDir: '../admin/specs',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    workers: process.env.CI ? 2 : undefined,
    reporter: [
        ['list'],
        [
            'allure-playwright',
            {
                resultsDir: 'allure-results',
            },
        ],
    ],
    use: {
        baseURL: process.env.ADMIN_WEB_URL || undefined,
        trace: 'on-first-retry',
        screenshot: 'only-on-failure',
        video: 'retain-on-failure',
    },
    projects: [
        {
            name: 'admin-api',
            testMatch: /.*\.api\.spec\.ts/,
            use: {
                baseURL: process.env.ADMIN_API_URL || undefined,
            },
        },
        {
            name: 'admin-web',
            testMatch: /.*\.web\.spec\.ts/,
            use: {
                ...devices['Desktop Chrome'],
            },
        },
    ],
});
