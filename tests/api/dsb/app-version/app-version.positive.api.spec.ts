import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { notificationDeviceUidSchema } from '@shared/api/dsb/schemas/promoCampaigns.schema.js';

function requireContractorAuth(): { baseUrl: string; phone: string; otp: string } {
    const env = getEnv();
    const baseUrl = (env.DSB_ADMIN_API_URL ?? '').replace(/\/$/, '');
    const phone = env.DSB_CONTRACTOR_1_PHONE ?? '';
    const otp = env.DSB_CONTRACTOR_1_OTP ?? '';
    if (!baseUrl || !phone || !otp) {
        throw new Error(`Missing DSB_ADMIN_API_URL or DSB_CONTRACTOR_1_PHONE/OTP for TEST_ENV=${env.TEST_ENV}`);
    }
    return { baseUrl, phone, otp };
}

test.describe(
    'DSB Notification Device app_version API (Positive Smoke) — https://redmine.eco-n-tech.co.uk/issues/23667',
    {
        tag: [
            '@dsb_api', // Product/Layer
            '@prod', // Env
            '@mutating', // Safety
            '@smoke', // Level
            '@positive', // Type
            '@auth', // Feature
        ],
    },
    () => {
        let createdUidId: string | null = null;
        let contractorToken = '';
        let baseUrl = '';

        test.afterEach(async () => {
            if (createdUidId && contractorToken && baseUrl) {
                const cleanup = await fetch(`${baseUrl}/v1/notifications/uids/${createdUidId}/`, {
                    method: 'DELETE',
                    headers: { Authorization: `Bearer ${contractorToken}` },
                    signal: AbortSignal.timeout(30_000),
                });
                expect(cleanup.ok, `Device cleanup returned HTTP ${cleanup.status}`).toBe(true);
                createdUidId = null;
            }
        });

        test('[DSB-APPVER-001] Registers device with app_version, updates version for same device_id, and deletes cleanly', async () => {
            const cfg = requireContractorAuth();
            baseUrl = cfg.baseUrl;

            const auth = new ToworkAuthApi(baseUrl);
            const { token } = await auth.loginContractorWithOtp(cfg.phone, cfg.otp);
            contractorToken = token;

            const deviceId = `aqtest-smoke-device-${Date.now()}`;

            const createRes = await fetch(`${baseUrl}/v1/notifications/uids/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                    device_id: deviceId,
                    device_type: 'ios',
                    app_version: '2.5.0',
                }),
                signal: AbortSignal.timeout(30_000),
            });
            expect([200, 201]).toContain(createRes.status);
            const created = assertSchema(
                notificationDeviceUidSchema,
                await createRes.json(),
                'POST /v1/notifications/uids/ (create)'
            );
            createdUidId = created.id;
            expect(created.app_version).toBe('2.5.0');

            const updateRes = await fetch(`${baseUrl}/v1/notifications/uids/`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                    device_id: deviceId,
                    device_type: 'ios',
                    app_version: '2.6.0',
                }),
                signal: AbortSignal.timeout(30_000),
            });
            expect([200, 201]).toContain(updateRes.status);
            const updated = assertSchema(
                notificationDeviceUidSchema,
                await updateRes.json(),
                'POST /v1/notifications/uids/ (update)'
            );
            expect(updated.id).toBe(created.id);
            expect(updated.app_version).toBe('2.6.0');
        });
    }
);
