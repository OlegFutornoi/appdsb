import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DemoTenantApi } from '@shared/api/dsb/demoTenantApi.js';
import { PromoCampaignsApi } from '@shared/api/dsb/promoCampaignsApi.js';

function getBaseUrl(): string {
    const env = getEnv();
    const baseUrl = (env.DSB_ADMIN_API_URL ?? '').replace(/\/$/, '');
    if (!baseUrl) {
        throw new Error(`Missing DSB_ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return baseUrl;
}

function getAdminCreds(): { email: string; password: string } {
    const env = getEnv();
    if (!env.DSB_FORA_ADMIN_EMAIL || !env.DSB_FORA_ADMIN_PASSWORD) {
        throw new Error(`Missing DSB_FORA_ADMIN_EMAIL/PASSWORD for TEST_ENV=${env.TEST_ENV}`);
    }
    return { email: env.DSB_FORA_ADMIN_EMAIL, password: env.DSB_FORA_ADMIN_PASSWORD };
}

function getContractorCreds(): { phone: string; otp: string } {
    const env = getEnv();
    if (!env.DSB_CONTRACTOR_1_PHONE || !env.DSB_CONTRACTOR_1_OTP) {
        throw new Error(`Missing DSB_CONTRACTOR_1_PHONE/OTP for TEST_ENV=${env.TEST_ENV}`);
    }
    return { phone: env.DSB_CONTRACTOR_1_PHONE, otp: env.DSB_CONTRACTOR_1_OTP };
}

function resolveCompanyId(companies: Array<{ id: string }>): string {
    const companyId = process.env.DSB_AQTEST_COMPANY_ID || companies[0]?.id;
    if (!companyId) {
        throw new Error('No company available for promo boundary validation');
    }
    return companyId;
}

test.describe(
    'DSB Promo Campaigns API (Negative Security Smoke) — https://redmine.eco-n-tech.co.uk/issues/23656',
    {
        tag: [
            '@dsb_crm_api', // Product/Layer
            '@prod', // Env
            '@prod_safe', // Safety
            '@smoke', // Level
            '@negative', // Type
            '@security', // Type
            '@orders', // Feature
        ],
    },
    () => {
        test('[DSB-PROMO-003] Blocks unauthenticated (401) and contractor (403) access to promo campaigns', async () => {
            const baseUrl = getBaseUrl();
            const promoApi = new PromoCampaignsApi(baseUrl);

            const anonRes = await promoApi.listCampaignsRaw();
            expect(anonRes.status).toBe(401);

            const invalidRes = await promoApi.listCampaignsRaw('invalid.jwt.token');
            expect(invalidRes.status).toBe(401);

            const contractor = getContractorCreds();
            const auth = new ToworkAuthApi(baseUrl);
            const { token: contractorToken } = await auth.loginContractorWithOtp(contractor.phone, contractor.otp);
            const contractorRes = await promoApi.listCampaignsRaw(contractorToken);
            expect(contractorRes.status).toBe(403);
        });
    }
);

test.describe(
    'DSB Promo Campaigns API (Negative Boundary Smoke) — https://redmine.eco-n-tech.co.uk/issues/23656',
    {
        tag: [
            '@dsb_crm_api', // Product/Layer
            '@prod', // Env
            '@mutating', // Safety
            '@smoke', // Level
            '@negative', // Type
            '@boundary', // Type
            '@orders', // Feature
        ],
    },
    () => {
        test('[DSB-PROMO-004] Rejects badge_text > 40 chars, empty client_ids, and reversed date range with 400', async () => {
            const baseUrl = getBaseUrl();
            const admin = getAdminCreds();

            const auth = new ToworkAuthApi(baseUrl);
            const { token } = await auth.loginWithEmail(admin.email, admin.password);
            const demoApi = new DemoTenantApi(baseUrl);
            const companies = await demoApi.listCompanies(token);
            const companyId = resolveCompanyId(companies);

            const promoApi = new PromoCampaignsApi(baseUrl);

            const longBadgeRes = await promoApi.createCampaignRaw(token, {
                name: 'Invalid Badge Length',
                date_from: '2029-07-01',
                date_to: '2029-07-03',
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: 'A'.repeat(41),
                client_ids: [companyId],
            });
            expect(longBadgeRes.status).toBe(400);

            const emptyClientsRes = await promoApi.createCampaignRaw(token, {
                name: 'Invalid Empty Clients',
                date_from: '2029-07-01',
                date_to: '2029-07-03',
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% бонус',
                client_ids: [],
            });
            expect(emptyClientsRes.status).toBe(400);

            const reversedDatesRes = await promoApi.createCampaignRaw(token, {
                name: 'Invalid Reversed Dates',
                date_from: '2029-07-10',
                date_to: '2029-07-01',
                reward_type: 'cashback_bonus',
                reward_value: '10',
                badge_text: '+10% бонус',
                client_ids: [companyId],
            });
            expect(reversedDatesRes.status).toBe(400);
        });
    }
);
