import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DjangoAdminApi } from '@shared/api/common/djangoAdminApi.js';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';

function requireDsbDevicePushEnv(): { apiUrl: string; phone: string; otp: string } {
    const env = getEnv();
    if (!env.DSB_ADMIN_API_URL || !env.DSB_CONTRACTOR_1_PHONE || !env.DSB_CONTRACTOR_1_OTP) {
        throw new Error(
            `Missing DSB_ADMIN_API_URL, DSB_CONTRACTOR_1_PHONE, or DSB_CONTRACTOR_1_OTP for TEST_ENV=${env.TEST_ENV}`
        );
    }
    return {
        apiUrl: env.DSB_ADMIN_API_URL,
        phone: env.DSB_CONTRACTOR_1_PHONE,
        otp: env.DSB_CONTRACTOR_1_OTP,
    };
}

function uniqueDeviceId(prefix: string): string {
    const rand = Math.random().toString(36).slice(2, 8);
    return `qa-23382-${prefix}-${Date.now()}-${rand}`;
}

test.describe(
    'DSB App Update Push — Device app_version API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23382',
    {
        tag: [
            '@dsb_api', // product / layer
            '@mutating', // env safety (creates & deletes synthetic device UIDs)
            '@smoke', // suite level (fast smoke)
            '@regression', // suite level (full regression)
            '@positive', // test type
            '@profile', // feature
        ],
    },
    () => {
        test.describe.configure({ mode: 'serial' });

        let notificationsApi: NotificationsApi;
        let contractorToken: string;
        const cleanup = new CleanupRegistry();

        test.beforeAll(async () => {
            const cfg = requireDsbDevicePushEnv();
            const authApi = new ToworkAuthApi(cfg.apiUrl);
            const session = await authApi.loginContractorWithOtp(cfg.phone, cfg.otp);
            contractorToken = session.token;
            notificationsApi = new NotificationsApi(cfg.apiUrl);
        });

        test.afterEach(async () => {
            await cleanup.runAll();
        });

        test('[DSB-PUSH-001] Register iOS and Android devices with app_version and verify GET list & detail persistence', async () => {
            const iosDeviceId = uniqueDeviceId('ios');
            const androidDeviceId = uniqueDeviceId('android');

            const iosCreated =
                await test.step('POST /v1/notifications/uids/ for iOS with app_version=2.5.0', async () => {
                    const res = await notificationsApi.registerDeviceUid(contractorToken, {
                        device_id: iosDeviceId,
                        device_type: 'ios',
                        app_version: '2.5.0',
                    });
                    cleanup.register(`delete iOS device ${res.device.id}`, async () => {
                        await notificationsApi.deleteDeviceUid(contractorToken, res.device.id);
                    });
                    return res;
                });

            const androidCreated =
                await test.step('POST /v1/notifications/uids/ for Android with app_version=2.5.1', async () => {
                    const res = await notificationsApi.registerDeviceUid(contractorToken, {
                        device_id: androidDeviceId,
                        device_type: 'android',
                        app_version: '2.5.1',
                    });
                    cleanup.register(`delete Android device ${res.device.id}`, async () => {
                        await notificationsApi.deleteDeviceUid(contractorToken, res.device.id);
                    });
                    return res;
                });

            await test.step('Verify 201 Created responses and persisted fields on GET list & detail', async () => {
                assertNoServerInfoLeak(iosCreated.device);
                assertNoServerInfoLeak(androidCreated.device);

                expect(iosCreated.status).toBe(201);
                expect(iosCreated.device.device_id).toBe(iosDeviceId);
                expect(iosCreated.device.device_type).toBe('ios');
                expect(iosCreated.device.app_version).toBe('2.5.0');

                expect(androidCreated.status).toBe(201);
                expect(androidCreated.device.device_id).toBe(androidDeviceId);
                expect(androidCreated.device.device_type).toBe('android');
                expect(androidCreated.device.app_version).toBe('2.5.1');

                const { page } = await notificationsApi.listDeviceUidsPage(contractorToken);
                const iosInList = page.results.find((d) => d.id === iosCreated.device.id);
                const androidInList = page.results.find((d) => d.id === androidCreated.device.id);
                expect(iosInList).toBeDefined();
                expect(iosInList?.app_version).toBe('2.5.0');
                expect(iosInList?.device_type).toBe('ios');
                expect(androidInList).toBeDefined();
                expect(androidInList?.app_version).toBe('2.5.1');
                expect(androidInList?.device_type).toBe('android');

                const { status: detailStatus, device: detail } = await notificationsApi.getDeviceUid(
                    contractorToken,
                    iosCreated.device.id
                );
                expect(detailStatus).toBe(200);
                expect(detail.device_id).toBe(iosDeviceId);
                expect(detail.app_version).toBe('2.5.0');
            });
        });

        test('[DSB-PUSH-002] Re-registering existing device with app_version returns 200, updates only app_version, preserves device_type, and is idempotent', async () => {
            const deviceId = uniqueDeviceId('update');

            const created = await test.step('Create initial iOS device with app_version=2.5.0', async () => {
                const res = await notificationsApi.registerDeviceUid(contractorToken, {
                    device_id: deviceId,
                    device_type: 'ios',
                    app_version: '2.5.0',
                });
                cleanup.register(`delete device ${res.device.id}`, async () => {
                    await notificationsApi.deleteDeviceUid(contractorToken, res.device.id);
                });
                expect(res.status).toBe(201);
                return res.device;
            });

            await test.step('Re-register with app_version=2.6.0 and different device_type=android -> 200, device_type preserved', async () => {
                const updated = await notificationsApi.registerDeviceUid(contractorToken, {
                    device_id: deviceId,
                    device_type: 'android',
                    app_version: '2.6.0',
                });
                expect(updated.status).toBe(200);
                expect(updated.device.id).toBe(created.id);
                expect(updated.device.user).toBe(created.user);
                expect(updated.device.device_id).toBe(deviceId);
                expect(updated.device.device_type).toBe('ios');
                expect(updated.device.app_version).toBe('2.6.0');
            });

            await test.step('Re-register idempotently with same app_version=2.6.0 -> 200 and persisted on GET', async () => {
                const same = await notificationsApi.registerDeviceUid(contractorToken, {
                    device_id: deviceId,
                    device_type: 'ios',
                    app_version: '2.6.0',
                });
                expect(same.status).toBe(200);
                expect(same.device.id).toBe(created.id);
                expect(same.device.app_version).toBe('2.6.0');

                const { device: fetched } = await notificationsApi.getDeviceUid(contractorToken, created.id);
                expect(fetched.device_type).toBe('ios');
                expect(fetched.app_version).toBe('2.6.0');
            });
        });

        test('[DSB-PUSH-003] Legacy device without app_version upgrades cleanly from null and accepts max-length 255 chars', async () => {
            const deviceId = uniqueDeviceId('legacy');

            const created =
                await test.step('Register legacy Android device without app_version -> 201, app_version=null', async () => {
                    const res = await notificationsApi.registerDeviceUid(contractorToken, {
                        device_id: deviceId,
                        device_type: 'android',
                    });
                    cleanup.register(`delete legacy device ${res.device.id}`, async () => {
                        await notificationsApi.deleteDeviceUid(contractorToken, res.device.id);
                    });
                    expect(res.status).toBe(201);
                    expect(res.device.device_type).toBe('android');
                    expect(res.device.app_version).toBeNull();
                    return res.device;
                });

            await test.step('Upgrade legacy device with app_version=2.6.0 -> 200, device_type preserved', async () => {
                const upgraded = await notificationsApi.registerDeviceUid(contractorToken, {
                    device_id: deviceId,
                    device_type: 'ios',
                    app_version: '2.6.0',
                });
                expect(upgraded.status).toBe(200);
                expect(upgraded.device.id).toBe(created.id);
                expect(upgraded.device.device_type).toBe('android');
                expect(upgraded.device.app_version).toBe('2.6.0');
            });

            await test.step('Boundary: accept max-length 255-character app_version -> 200', async () => {
                const maxLenVersion = '2.'.padEnd(255, '0');
                const boundaryRes = await notificationsApi.registerDeviceUid(contractorToken, {
                    device_id: deviceId,
                    device_type: 'android',
                    app_version: maxLenVersion,
                });
                expect(boundaryRes.status).toBe(200);
                expect(boundaryRes.device.app_version).toBe(maxLenVersion);
                expect(boundaryRes.device.app_version?.length).toBe(255);

                const { device: persisted } = await notificationsApi.getDeviceUid(contractorToken, created.id);
                expect(persisted.app_version).toBe(maxLenVersion);
            });
        });

        test('[DSB-PUSH-004] Persisted device app_version is visible in DSB Django Admin /notification/device/ list', async () => {
            const deviceId = uniqueDeviceId('admin');

            const created = await test.step('Register iOS device with app_version=2.6.0-qa', async () => {
                const res = await notificationsApi.registerDeviceUid(contractorToken, {
                    device_id: deviceId,
                    device_type: 'ios',
                    app_version: '2.6.0-qa',
                });
                cleanup.register(`delete admin-check device ${res.device.id}`, async () => {
                    await notificationsApi.deleteDeviceUid(contractorToken, res.device.id);
                });
                expect(res.status).toBe(201);
                return res.device;
            });

            await test.step('Query DSB Django Admin /notification/device/ and verify app_version column + value', async () => {
                const admin = new DjangoAdminApi({ product: 'dsb' });
                const { hasAppVersionColumn, rows } = await admin.listNotificationDevices(deviceId);
                expect(hasAppVersionColumn).toBe(true);
                const matched = rows.find((r) => r.id === created.id);
                expect(matched).toBeDefined();
                expect(matched?.appVersion).toBe('2.6.0-qa');
            });
        });
    }
);
