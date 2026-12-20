import { expect, test } from '@playwright/test';
import { DjangoAdminApi } from '@shared/api/common/djangoAdminApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import {
    APP_UPDATE_PUSH_MAX_VERSION_LEN,
    createDsbPushApiContext,
    generateSyntheticDeviceId,
    type DsbPushApiContext,
} from '@shared/helpers/appUpdatePushCases.js';

test.describe(
    'DSB App Update Push — Device app_version API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23382',
    {
        tag: [
            '@dsb_api', // Product/Layer
            '@mutating', // Safety
            '@smoke', // Level
            '@positive', // Type
            '@auth', // Feature
        ],
    },
    () => {
        let ctx: DsbPushApiContext;
        let cleanup: CleanupRegistry;

        test.beforeAll(async () => {
            ctx = await createDsbPushApiContext();
        });

        test.beforeEach(() => {
            cleanup = new CleanupRegistry();
        });

        test.afterEach(async () => {
            await cleanup.runAll();
        });

        test(
            '[DSB-PUSH-001] Registers new ios and android devices with app_version (201) and persists in GET list & detail',
            {
                tag: [
                    '@dsb_api', // Product/Layer
                    '@mutating', // Safety
                    '@smoke', // Level
                    '@positive', // Type
                    '@auth', // Feature
                ],
            },
            async () => {
                const iosDeviceId = generateSyntheticDeviceId('ios-create');
                const androidDeviceId = generateSyntheticDeviceId('android-create');

                const iosRes = await ctx.notificationsApi.registerDeviceUid(ctx.actorAToken, {
                    device_id: iosDeviceId,
                    device_type: 'ios',
                    app_version: '1.1.0',
                });
                cleanup.register(`Delete iOS device ${iosRes.device.id}`, async () => {
                    await ctx.notificationsApi.deleteDeviceUid(ctx.actorAToken, iosRes.device.id);
                });

                expect(iosRes.status).toBe(201);
                expect(iosRes.device.device_id).toBe(iosDeviceId);
                expect(iosRes.device.device_type).toBe('ios');
                expect(iosRes.device.app_version).toBe('1.1.0');
                expect(iosRes.device.user).toBe(ctx.actorAUserId);

                const androidRes = await ctx.notificationsApi.registerDeviceUid(ctx.actorAToken, {
                    device_id: androidDeviceId,
                    device_type: 'android',
                    app_version: '1.1.0-rc1',
                });
                cleanup.register(`Delete Android device ${androidRes.device.id}`, async () => {
                    await ctx.notificationsApi.deleteDeviceUid(ctx.actorAToken, androidRes.device.id);
                });

                expect(androidRes.status).toBe(201);
                expect(androidRes.device.device_id).toBe(androidDeviceId);
                expect(androidRes.device.device_type).toBe('android');
                expect(androidRes.device.app_version).toBe('1.1.0-rc1');
                expect(androidRes.device.user).toBe(ctx.actorAUserId);

                const detailIos = await ctx.notificationsApi.getDeviceUid(ctx.actorAToken, iosRes.device.id);
                expect(detailIos.status).toBe(200);
                expect(detailIos.device.app_version).toBe('1.1.0');
                expect(detailIos.device.device_type).toBe('ios');

                const list = await ctx.notificationsApi.listDeviceUidsPage(ctx.actorAToken);
                expect(list.status).toBe(200);
                const foundIos = list.page.results.find((d) => d.id === iosRes.device.id);
                const foundAndroid = list.page.results.find((d) => d.id === androidRes.device.id);
                expect(foundIos).toBeDefined();
                expect(foundIos?.app_version).toBe('1.1.0');
                expect(foundAndroid).toBeDefined();
                expect(foundAndroid?.app_version).toBe('1.1.0-rc1');
            }
        );

        test(
            '[DSB-PUSH-002] Re-registering existing device updates only app_version (200), preserves id & device_type, and is idempotent',
            {
                tag: [
                    '@dsb_api', // Product/Layer
                    '@mutating', // Safety
                    '@regression', // Level
                    '@positive', // Type
                    '@auth', // Feature
                ],
            },
            async () => {
                const deviceId = generateSyntheticDeviceId('update-version');

                const created = await ctx.notificationsApi.registerDeviceUid(ctx.actorAToken, {
                    device_id: deviceId,
                    device_type: 'ios',
                    app_version: '1.0.0',
                });
                cleanup.register(`Delete device ${created.device.id}`, async () => {
                    await ctx.notificationsApi.deleteDeviceUid(ctx.actorAToken, created.device.id);
                });
                expect(created.status).toBe(201);

                // Re-send with a different device_type ("android") — backend must update ONLY app_version
                const updated = await ctx.notificationsApi.registerDeviceUid(ctx.actorAToken, {
                    device_id: deviceId,
                    device_type: 'android',
                    app_version: '2.6.0',
                });
                expect(updated.status).toBe(200);
                expect(updated.device.id).toBe(created.device.id);
                expect(updated.device.device_type).toBe('ios');
                expect(updated.device.app_version).toBe('2.6.0');

                // Idempotent re-send of the exact same app_version
                const idempotent = await ctx.notificationsApi.registerDeviceUid(ctx.actorAToken, {
                    device_id: deviceId,
                    device_type: 'ios',
                    app_version: '2.6.0',
                });
                expect(idempotent.status).toBe(200);
                expect(idempotent.device.id).toBe(created.device.id);
                expect(idempotent.device.app_version).toBe('2.6.0');

                const persisted = await ctx.notificationsApi.getDeviceUid(ctx.actorAToken, created.device.id);
                expect(persisted.device.device_type).toBe('ios');
                expect(persisted.device.app_version).toBe('2.6.0');
            }
        );

        test(
            '[DSB-PUSH-003] Legacy device without app_version (null) upgrades cleanly and accepts 255-char boundary app_version',
            {
                tag: [
                    '@dsb_api', // Product/Layer
                    '@mutating', // Safety
                    '@regression', // Level
                    '@positive', // Type
                    '@boundary', // Type
                    '@auth', // Feature
                ],
            },
            async () => {
                const legacyDeviceId = generateSyntheticDeviceId('legacy-null');
                const createdLegacy = await ctx.notificationsApi.registerDeviceUid(ctx.actorAToken, {
                    device_id: legacyDeviceId,
                    device_type: 'android',
                });
                cleanup.register(`Delete legacy device ${createdLegacy.device.id}`, async () => {
                    await ctx.notificationsApi.deleteDeviceUid(ctx.actorAToken, createdLegacy.device.id);
                });

                expect(createdLegacy.status).toBe(201);
                expect(createdLegacy.device.app_version).toBeNull();
                expect(createdLegacy.device.device_type).toBe('android');

                const upgraded = await ctx.notificationsApi.registerDeviceUid(ctx.actorAToken, {
                    device_id: legacyDeviceId,
                    device_type: 'ios',
                    app_version: '1.1.0',
                });
                expect(upgraded.status).toBe(200);
                expect(upgraded.device.id).toBe(createdLegacy.device.id);
                expect(upgraded.device.device_type).toBe('android');
                expect(upgraded.device.app_version).toBe('1.1.0');

                const maxLenVersion = '1'.repeat(APP_UPDATE_PUSH_MAX_VERSION_LEN);
                const maxLenUpdated = await ctx.notificationsApi.registerDeviceUid(ctx.actorAToken, {
                    device_id: legacyDeviceId,
                    device_type: 'android',
                    app_version: maxLenVersion,
                });
                expect(maxLenUpdated.status).toBe(200);
                expect(maxLenUpdated.device.app_version).toBe(maxLenVersion);

                const persisted = await ctx.notificationsApi.getDeviceUid(ctx.actorAToken, createdLegacy.device.id);
                expect(persisted.device.app_version).toBe(maxLenVersion);
                expect(persisted.device.app_version?.length).toBe(APP_UPDATE_PUSH_MAX_VERSION_LEN);
            }
        );

        test(
            '[DSB-PUSH-004] DSB Django Admin /notification/device/ displays column-app_version with persisted value',
            {
                tag: [
                    '@dsb_api', // Product/Layer
                    '@mutating', // Safety
                    '@regression', // Level
                    '@positive', // Type
                    '@auth', // Feature
                ],
            },
            async () => {
                expect(
                    DjangoAdminApi.isConfigured('dsb'),
                    'DSB_DJANGO_ADMIN_URL/USER/PASSWORD must be configured to verify Django Admin app_version visibility'
                ).toBe(true);

                const deviceId = generateSyntheticDeviceId('admin-col');
                const expectedVersion = '1.1.0-admin-check';
                const created = await ctx.notificationsApi.registerDeviceUid(ctx.actorAToken, {
                    device_id: deviceId,
                    device_type: 'ios',
                    app_version: expectedVersion,
                });
                cleanup.register(`Delete admin-checked device ${created.device.id}`, async () => {
                    await ctx.notificationsApi.deleteDeviceUid(ctx.actorAToken, created.device.id);
                });

                const djangoAdmin = new DjangoAdminApi({ product: 'dsb' });
                const adminResult = await djangoAdmin.listNotificationDevices(deviceId);
                expect(adminResult.hasAppVersionColumn).toBe(true);

                const matchedRow = adminResult.rows.find((r) => r.id === created.device.id);
                expect(matchedRow).toBeDefined();
                expect(matchedRow?.appVersion).toBe(expectedVersion);
                expect(matchedRow?.deviceType.toLowerCase()).toBe('ios');
            }
        );
    }
);
