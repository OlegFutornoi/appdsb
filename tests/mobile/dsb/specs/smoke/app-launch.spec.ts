import allure from '@wdio/allure-reporter';
import { driver, expect } from '@wdio/globals';

describe('До Справи Бізнес (DSB) — App Launch @smoke', () => {
    it('[DSB-SMOKE-001] should launch the TestFlight app and render UI hierarchy', async () => {
        await allure.addFeature('App Launch');
        await allure.addSeverity('blocker');

        const pageSource = await allure.step('Capture initial iOS UI hierarchy', async () => {
            return driver.getPageSource();
        });

        await allure.step('Verify application root container is present', async () => {
            expect(pageSource).toContain('XCUIElementTypeApplication');
            expect(pageSource).toContain('ua.com.dospravy.business.app');
        });
    });
});
