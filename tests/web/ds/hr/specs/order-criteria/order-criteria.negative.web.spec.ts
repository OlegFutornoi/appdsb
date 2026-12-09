import { expect, test } from '@playwright/test';
import { requireDsHrWebEnv } from '@config/env.js';
import { HrOrderCriteriaPage } from '@tests/web/ds/hr/pages/HrOrderCriteriaPage.js';

test.describe(
    'DS HR Order Creation Criteria Web UI (Negative & Security) — https://redmine.eco-n-tech.co.uk/issues/23553',
    {
        tag: [
            '@ds_hr', // product
            '@prod_safe', // safety
            '@regression', // level
            '@negative', // type
            '@security', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[HR-CRITERIA-002] Unauthenticated /workspace redirects to /login without exposing order criteria chips or dictionaries', async ({
            page,
        }) => {
            const env = requireDsHrWebEnv();
            const hrPage = new HrOrderCriteriaPage(page, env.businessWebUrl);
            await hrPage.gotoWorkspaceExpectUnauthenticatedRedirect();
            expect(page.url()).toContain('/login');
        });
    }
);
