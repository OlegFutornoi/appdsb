import { expect, test } from '@playwright/test';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { notificationDeviceUidSchema } from '@shared/api/dsb/schemas/promoCampaigns.schema.js';
import {
    requireContractorAuth,
    suiteState,
} from '@tests/api/dsb/app-version/support/app-version.positive.api.support.js';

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
        test.afterEach(async () => {
            if (suiteState.createdUidId && suiteState.contractorToken && suiteState.baseUrl) {
                const cleanup = await fetch(`${suiteState.baseUrl}/v1/notifications/uids/${suiteState.createdUidId}/`, {
                    method: 'DELETE',
                    headers: { Authorization: `Bearer ${suiteState.contractorToken}` },
                    signal: AbortSignal.timeout(30_000),
                });
                expect(cleanup.ok, `Device cleanup returned HTTP ${cleanup.status}`).toBe(true);
                suiteState.createdUidId = null;
            }
        });

        test('[DSB-APPVER-001] Registers device with app_version, updates version for same device_id, and deletes cleanly', async () => {
            const cfg = requireContractorAuth();
            suiteState.baseUrl = cfg.baseUrl;

            const auth = new ToworkAuthApi(suiteState.baseUrl);
            const { token } = await auth.loginContractorWithOtp(cfg.phone, cfg.otp);
            suiteState.contractorToken = token;

            const deviceId = `aqtest-smoke-device-${Date.now()}`;

            const createRes = await fetch(`${suiteState.baseUrl}/v1/notifications/uids/`, {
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
            suiteState.createdUidId = created.id;
            expect(created.app_version).toBe('2.5.0');

            const updateRes = await fetch(`${suiteState.baseUrl}/v1/notifications/uids/`, {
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
