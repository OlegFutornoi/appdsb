import { defineConfig, devices } from '@playwright/test';
import { getEnv } from './env.js';

const env = getEnv();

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
        baseURL: env.CRM_WEB_URL || undefined,
        trace: 'on-first-retry',
        screenshot: 'only-on-failure',
        video: 'retain-on-failure',
    },
    projects: [
        {
            name: 'admin-api',
            testMatch: /.*\.api\.spec\.ts/,
            use: {
                baseURL: env.ADMIN_API_URL || undefined,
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
