import allure from '@wdio/allure-reporter';
import { expect } from '@wdio/globals';
import { requireMobileEnv } from '@config/env.js';
import { DsbHomeScreen } from '@dsb/screens/DsbHomeScreen.js';
import { DsbLoginScreen } from '@dsb/screens/DsbLoginScreen.js';
import { DsbProfileScreen } from '@dsb/screens/DsbProfileScreen.js';
import { relaunchApp } from '@shared/helpers/appLifecycle.js';
import { createDsbPushApiContext, type DsbPushApiContext } from '@shared/helpers/appUpdatePushCases.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { pollUntil } from '@shared/helpers/polling.js';

describe('DSB iOS App Update Push — app_version Sync & Single-Device Lifecycle — https://redmine.eco-n-tech.co.uk/issues/23382 @dsb @mutating @regression @positive @auth', () => {
    let apiCtx: DsbPushApiContext;
    let bundleId: string;
    let phone: string;
    let otp: string;
    let cleanup: CleanupRegistry;
    let home: DsbHomeScreen;
    let login: DsbLoginScreen;
    let profile: DsbProfileScreen;

    before(async () => {
        const env = requireMobileEnv();
        if (!env.DSB_BUNDLE_ID || !env.DSB_CONTRACTOR_1_PHONE || !env.DSB_CONTRACTOR_1_OTP) {
            throw new Error('Missing DSB_BUNDLE_ID or DSB_CONTRACTOR_1_PHONE/OTP');
        }
        bundleId = env.DSB_BUNDLE_ID;
        phone = env.DSB_CONTRACTOR_1_PHONE;
        otp = env.DSB_CONTRACTOR_1_OTP;
        apiCtx = await createDsbPushApiContext();
        home = new DsbHomeScreen();
        login = new DsbLoginScreen();
        profile = new DsbProfileScreen();
    });

    beforeEach(async () => {
        cleanup = new CleanupRegistry();
        await login.ensureLoggedIn(phone, otp, () => home.isAuthenticated());
        await home.waitForLoaded();
    });

    afterEach(async () => {
        await cleanup.runAll();
    });

    it('[DSB-PUSH-009] Sends ios app_version on login and re-syncs real app_version on cold relaunch', async () => {
        await allure.addFeature('App Update Push');
        await allure.addSeverity('critical');

        const initialDevice = await pollUntil(
            async () => {
                const { page } = await apiCtx.notificationsApi.listDeviceUidsPage(apiCtx.actorAToken);
                return page.results.find((d) => d.device_type === 'ios' && Boolean(d.app_version)) ?? null;
            },
            {
                timeoutMs: 15000,
                intervalMs: 1500,
                description: 'Registered iOS device with non-empty app_version for DSB contractor',
            }
        );

        const realAppVersion = initialDevice.app_version as string;
        expect(realAppVersion.length).toBeGreaterThan(0);

        const markerVersion = '0.0.1-aqtest-relaunch-marker';
        await allure.step('Overwrite stored app_version via API with a test marker', async () => {
            const updated = await apiCtx.notificationsApi.registerDeviceUid(apiCtx.actorAToken, {
                device_id: initialDevice.device_id,
                device_type: 'ios',
                app_version: markerVersion,
            });
            expect(updated.status).toBe(200);
            expect(updated.device.id).toBe(initialDevice.id);
            expect(updated.device.app_version).toBe(markerVersion);
        });

        await allure.step(
            'Cold relaunch DSB iOS and verify app_version is re-synced to real build version',
            async () => {
                await relaunchApp(bundleId);
                await home.waitForLoaded();

                const syncedDevice = await pollUntil(
                    async () => {
                        const { page } = await apiCtx.notificationsApi.listDeviceUidsPage(apiCtx.actorAToken);
                        const match = page.results.find((d) => d.id === initialDevice.id);
                        return match && match.app_version === realAppVersion ? match : null;
                    },
                    {
                        timeoutMs: 25000,
                        intervalMs: 1500,
                        description: `DSB iOS relaunch to restore app_version="${realAppVersion}"`,
                    }
                );

                expect(syncedDevice.id).toBe(initialDevice.id);
                expect(syncedDevice.device_type).toBe('ios');
                expect(syncedDevice.app_version).toBe(realAppVersion);
            }
        );
    });

    it('[DSB-PUSH-010] Login creates exactly 1 device record (no duplicate) and logout deletes it from backend', async () => {
        await allure.addFeature('App Update Push');
        await allure.addSeverity('critical');

        await allure.step('Log out first to establish a clean logged-out device baseline', async () => {
            await home.openProfileTab();
            await profile.logout();
        });

        const baselineIds = await pollUntil(
            async () => {
                const { page } = await apiCtx.notificationsApi.listDeviceUidsPage(apiCtx.actorAToken);
                const iosDevices = page.results.filter((d) => d.device_type === 'ios');
                return iosDevices.length === 0 ? new Set(page.results.map((d) => d.id)) : null;
            },
            {
                timeoutMs: 15000,
                intervalMs: 1500,
                description: 'Zero active iOS device records after initial logout',
            }
        );

        await allure.step('Log in fresh via phone + OTP and verify exactly 1 device record is created', async () => {
            await login.ensureLoggedIn(phone, otp, () => home.isAuthenticated());
            await home.waitForLoaded();

            const createdDevices = await pollUntil(
                async () => {
                    const { page } = await apiCtx.notificationsApi.listDeviceUidsPage(apiCtx.actorAToken);
                    const added = page.results.filter((d) => !baselineIds.has(d.id));
                    return added.length > 0 ? added : null;
                },
                {
                    timeoutMs: 20000,
                    intervalMs: 1500,
                    description: 'New iOS device record after fresh DSB login',
                }
            );

            expect(createdDevices).toHaveLength(1);
            const registered = createdDevices[0];
            expect(registered.device_type).toBe('ios');
            expect(registered.app_version).toBeTruthy();

            await allure.step('Log out and verify backend removes the registered device record', async () => {
                await home.openProfileTab();
                await profile.logout();

                const removed = await pollUntil(
                    async () => {
                        const { page } = await apiCtx.notificationsApi.listDeviceUidsPage(apiCtx.actorAToken);
                        return page.results.some((d) => d.id === registered.id) ? null : true;
                    },
                    {
                        timeoutMs: 20000,
                        intervalMs: 1500,
                        description: `Deletion of device ${registered.id} after DSB logout`,
                    }
                );
                expect(removed).toBe(true);
            });
        });
    });
});
