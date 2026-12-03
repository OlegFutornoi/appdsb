import allure from '@wdio/allure-reporter';
import { driver, expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { getAppState } from '@shared/helpers/appLifecycle.js';

describe(
    [
        'До Справи (DS) — App Launch',
        '@ds', // product
        '@prod', // env
        '@prod_safe', // safety
        '@smoke', // level
        '@positive', // type
        '@launch', // feature
    ].join(' '),
    () => {
        it('[DS-SMOKE-001] should launch the TestFlight app and render UI hierarchy', async () => {
            await allure.addFeature('App Launch');
            await allure.addSeverity('blocker');

            const bundleId = requireMobileEnv().DS_BUNDLE_ID;
            if (!bundleId) {
                throw new Error('Missing DS_BUNDLE_ID in .env / .env.<env>');
            }

            const appState = await allure.step('Verify app is running in foreground', async () => {
                return getAppState(bundleId);
            });
            expect(appState).toBe(4);

            const pageSource = await allure.step('Capture initial iOS UI hierarchy', async () => {
                return driver.getPageSource();
            });

            await allure.step('Verify application root container is present', async () => {
                expect(pageSource).toContain('XCUIElementTypeApplication');
                expect(pageSource).toContain(bundleId);
            });
        });
    }
);
