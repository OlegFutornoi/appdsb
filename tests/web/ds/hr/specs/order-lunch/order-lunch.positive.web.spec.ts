import { expect, test } from '@playwright/test';
import { requireDsHrWebEnv } from '@config/env.js';
import { HrOrderLunchPage } from '@tests/web/ds/hr/pages/HrOrderLunchPage.js';

test.describe(
    'DS HR lunch schedule — https://redmine.eco-n-tech.co.uk/issues/23602 https://redmine.eco-n-tech.co.uk/issues/23601',
    { tag: ['@ds_hr', '@prod_safe', '@regression', '@positive', '@orders'] },
    () => {
        test('[HR-LUNCH-007] Schedule allows selecting thirty minutes and displays paid lunch', async ({ page }) => {
            const env = requireDsHrWebEnv();
            const lunchPage = new HrOrderLunchPage(page, env.businessWebUrl);
            await lunchPage.openSchedule(env.hrPhone, env.hrOtp);
            expect(await lunchPage.selectThirtyMinutes()).toBe('Оплачується як робочий час');
        });
    }
);
