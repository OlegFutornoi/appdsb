import { expect, test } from '@playwright/test';
import { requireDsHrWebEnv } from '@config/env.js';
import {
    REQUIRED_HR_STEP2_ADVANTAGE_TITLES,
    REQUIRED_HR_STEP3_EXPERIENCE_TITLES,
    REQUIRED_HR_STEP3_KEY_REQUIREMENT_TITLES,
} from '@shared/helpers/feedFiltersCases.js';
import { HrOrderCriteriaPage } from '@tests/web/ds/hr/pages/HrOrderCriteriaPage.js';

test.describe(
    'DS HR Order Creation Criteria Web UI (Positive) — https://redmine.eco-n-tech.co.uk/issues/23553',
    {
        tag: [
            '@ds_hr', // product
            '@prod_safe', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[HR-CRITERIA-001] HR Create Order Step 2 & Step 3 render all #23553 criteria chips synced with backend dictionaries', async ({
            page,
        }) => {
            test.setTimeout(90_000);
            const env = requireDsHrWebEnv();
            const hrPage = new HrOrderCriteriaPage(page, env.businessWebUrl);
            hrPage.startRuntimeGuard();
            try {
                await hrPage.loginWithPhoneOtp(env.hrPhone, env.hrOtp);
                const dicts = await hrPage.openCreateOrderAndCaptureDictionaries();

                const advTitles = new Set(dicts.orderAdvantages.map((a) => a.title));
                for (const title of REQUIRED_HR_STEP2_ADVANTAGE_TITLES) {
                    expect(advTitles.has(title), `API order-advantages missing "${title}"`).toBe(true);
                }

                const keyReqTitles = new Set(dicts.keyRequirements.map((k) => k.title));
                for (const title of REQUIRED_HR_STEP3_KEY_REQUIREMENT_TITLES) {
                    expect(keyReqTitles.has(title), `API key-requirements missing "${title}"`).toBe(true);
                }

                const expTitles = new Set(dicts.experienceRequirements.map((e) => e.title));
                for (const title of REQUIRED_HR_STEP3_EXPERIENCE_TITLES) {
                    expect(expTitles.has(title), `API expirience-requirements missing "${title}"`).toBe(true);
                }

                await hrPage.openStep2();
                await hrPage.assertStep2AdvantageChipsVisibleAndSelectable(REQUIRED_HR_STEP2_ADVANTAGE_TITLES);

                await hrPage.openStep3();
                await hrPage.assertStep3CriteriaVisibleAndSelectable(
                    REQUIRED_HR_STEP3_KEY_REQUIREMENT_TITLES,
                    REQUIRED_HR_STEP3_EXPERIENCE_TITLES
                );

                hrPage.assertZeroRuntimeErrors();
            } finally {
                hrPage.stopRuntimeGuard();
            }
        });
    }
);
