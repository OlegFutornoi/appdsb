import { defineConfig, devices } from '@playwright/test';
import { getEnv } from './env.js';

const env = getEnv();

export default defineConfig({
    testDir: '../tests',
    // Mutating API specs share fixed OTP phone slots (DS_CONTRACTOR_2_PHONE / DS_CONTRACTOR_3_PHONE),
    // so run serially across specs to prevent cross-worker contractor deletion collisions.
    fullyParallel: false,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    workers: 1,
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
        trace: 'on-first-retry',
        screenshot: 'only-on-failure',
        video: 'retain-on-failure',
    },
    projects: [
        {
            name: 'api',
            testDir: '../tests/api',
            testMatch: /.*\.api\.spec\.ts/,
            use: {
                baseURL: env.ADMIN_API_URL || undefined,
            },
        },
        {
            name: 'crm',
            testDir: '../tests/web/crm/specs',
            testMatch: /.*\.web\.spec\.ts/,
            use: {
                ...devices['Desktop Chrome'],
                baseURL: env.CRM_WEB_URL || undefined,
            },
        },
        {
            name: 'hr',
            testDir: '../tests/web/hr/specs',
            testMatch: /.*\.web\.spec\.ts/,
            use: {
                ...devices['Desktop Chrome'],
                baseURL: env.BUSINESS_WEB_URL || undefined,
            },
        },
    ],
});
