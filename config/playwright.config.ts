import { defineConfig, devices } from '@playwright/test';
import { getEnv } from './env.js';

const env = getEnv();
const isProdRun = env.TEST_ENV === 'prod';

export default defineConfig({
    testDir: '../tests',
    // Hard runner-level PROD guard: even direct `playwright test` or `npm run test:*` only runs @prod-tagged tests on PROD.
    ...(isProdRun
        ? {
              grep: /@prod(?![a-zA-Z0-9_])/,
          }
        : {}),
    // Mutating API specs share fixed OTP phone slots (DS_CONTRACTOR_1_PHONE / DS_CONTRACTOR_2_PHONE),
    // so run serially across specs to prevent cross-worker contractor deletion collisions.
    fullyParallel: false,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    // Default 1 (legacy specs use fixed OTP phones without leases). Raise via API_WORKERS only for specs
    // migrated to `@shared/fixtures/apiTest` + `leaseSlot(...)`.
    workers: Number(process.env.API_WORKERS) > 0 ? Number(process.env.API_WORKERS) : 1,
    reporter: [
        ['list'],
        ...(process.env.PW_JSON_REPORT ? [['json', { outputFile: '../test-results/report.json' }] as const] : []),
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
            testDir: '../tests/web',
            testMatch: /.*\/crm\/specs\/.*\.web\.spec\.ts/,
            use: {
                ...devices['Desktop Chrome'],
                baseURL: env.CRM_WEB_URL || undefined,
            },
        },
        {
            name: 'hr',
            testDir: '../tests/web',
            testMatch: /.*\/hr\/specs\/.*\.web\.spec\.ts/,
            use: {
                ...devices['Desktop Chrome'],
                baseURL: env.BUSINESS_WEB_URL || undefined,
            },
        },
    ],
});
