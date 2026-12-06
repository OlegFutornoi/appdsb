import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import type { HttpResponse } from '@shared/api/httpClient.js';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { deviceUidSchema } from '@shared/api/common/schemas/notification.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertNoServerInfoLeak, SECURITY_FUZZ_PAYLOADS } from '@shared/helpers/testDataGenerators.js';

function requireDsbNegativeEnv(): {
    apiUrl: string;
    c1Phone: string;
    c1Otp: string;
    c2Phone: string;
    c2Otp: string;
} {
    const env = getEnv();
    if (
        !env.DSB_ADMIN_API_URL ||
        !env.DSB_CONTRACTOR_1_PHONE ||
        !env.DSB_CONTRACTOR_1_OTP ||
        !env.DSB_CONTRACTOR_2_PHONE ||
        !env.DSB_CONTRACTOR_2_OTP
    ) {
        throw new Error(
            `Missing DSB_ADMIN_API_URL, DSB_CONTRACTOR_1_*, or DSB_CONTRACTOR_2_* for TEST_ENV=${env.TEST_ENV}`
        );
    }
    return {
        apiUrl: env.DSB_ADMIN_API_URL,
        c1Phone: env.DSB_CONTRACTOR_1_PHONE,
        c1Otp: env.DSB_CONTRACTOR_1_OTP,
        c2Phone: env.DSB_CONTRACTOR_2_PHONE,
        c2Otp: env.DSB_CONTRACTOR_2_OTP,
    };
}

function uniqueDeviceId(prefix: string): string {
    const rand = Math.random().toString(36).slice(2, 8);
    return `qa-23382-neg-${prefix}-${Date.now()}-${rand}`;
}

function extractCreatedId(data: unknown): string | null {
    if (data && typeof data === 'object' && 'id' in data) {
        const id = (data as { id?: unknown }).id;
        return typeof id === 'string' && id.length > 0 ? id : null;
    }
    return null;
}

function registerSafetyCleanupIfCreated(
    cleanup: CleanupRegistry,
    api: NotificationsApi,
    token: string,
    label: string,
    res: HttpResponse<unknown>,
    excludeId?: string
): void {
    const createdId = extractCreatedId(res.data);
    if (res.ok && createdId && createdId !== excludeId) {
        cleanup.register(`safety cleanup (${label}) ${createdId}`, async () => {
            await api.deleteDeviceUid(token, createdId);
        });
    }
}

test.describe(
    'DSB App Update Push — Device app_version API (Negative, BVA & Security) — https://redmine.eco-n-tech.co.uk/issues/23382',
    {
        tag: [
            '@dsb_api', // product / layer
            '@mutating', // env safety (creates & deletes synthetic device UIDs + fuzz probes)
            '@regression', // suite level
            '@negative', // test type
            '@boundary', // test type (BVA)
            '@security', // test type (OWASP AuthN/BOLA/Mass Assignment)
            '@profile', // feature
        ],
    },
    () => {
        test.describe.configure({ mode: 'serial' });

        let notificationsApi: NotificationsApi;
        let c1Token: string;
        let c2Token = '';
        const cleanup = new CleanupRegistry();

        test.beforeAll(async () => {
            const cfg = requireDsbNegativeEnv();
            const authApi = new ToworkAuthApi(cfg.apiUrl);
            const s1 = await authApi.loginContractorWithOtp(cfg.c1Phone, cfg.c1Otp);
            const s2 = await authApi.loginContractorWithOtp(cfg.c2Phone, cfg.c2Otp);
            c1Token = s1.token;
            c2Token = s2.token;
            notificationsApi = new NotificationsApi(cfg.apiUrl);
        });

        test.afterEach(async () => {
            await cleanup.runAll();
        });

        test('[DSB-PUSH-005] Re-registering existing device without app_version or with empty/null/whitespace app_version returns 400 without mutating stored version', async () => {
            const deviceId = uniqueDeviceId('compat');
            const created = await notificationsApi.registerDeviceUid(c1Token, {
                device_id: deviceId,
                device_type: 'ios',
                app_version: '2.5.0',
            });
            cleanup.register(`delete compat device ${created.device.id}`, async () => {
                await notificationsApi.deleteDeviceUid(c1Token, created.device.id);
            });

            const duplicatePayloads: Array<{ label: string; body: Record<string, unknown> }> = [
                { label: 'omitted app_version', body: { device_id: deviceId, device_type: 'ios' } },
                {
                    label: 'empty string app_version',
                    body: { device_id: deviceId, device_type: 'ios', app_version: '' },
                },
                { label: 'null app_version', body: { device_id: deviceId, device_type: 'ios', app_version: null } },
                {
                    label: 'whitespace-only app_version',
                    body: { device_id: deviceId, device_type: 'ios', app_version: '   ' },
                },
            ];

            for (const { label, body } of duplicatePayloads) {
                await test.step(`POST existing device_id with ${label} -> 400 Device already exists`, async () => {
                    const res = await notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                        method: 'POST',
                        token: c1Token,
                        body,
                    });
                    expect(res.status, `Expected 400 for ${label}`).toBe(400);
                    expect(res.data).toHaveProperty('device_id');
                    assertNoServerInfoLeak(res.data);
                });
            }

            await test.step('Verify stored app_version remained 2.5.0 after rejected duplicate attempts', async () => {
                const { device } = await notificationsApi.getDeviceUid(c1Token, created.device.id);
                expect(device.app_version).toBe('2.5.0');
                expect(device.device_type).toBe('ios');
            });
        });

        test('[DSB-PUSH-006] Boundary and validation checks reject >255 app_version, missing required fields, invalid device_type, unsupported HTTP methods, and unknown UUIDs', async () => {
            const baseDeviceId = uniqueDeviceId('bva');
            const created = await notificationsApi.registerDeviceUid(c1Token, {
                device_id: baseDeviceId,
                device_type: 'android',
                app_version: '2.5.0',
            });
            cleanup.register(`delete bva device ${created.device.id}`, async () => {
                await notificationsApi.deleteDeviceUid(c1Token, created.device.id);
            });

            await test.step('Boundary: app_version length 256 (max+1) -> 400 with app_version error', async () => {
                const res = await notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                    method: 'POST',
                    token: c1Token,
                    body: {
                        device_id: baseDeviceId,
                        device_type: 'android',
                        app_version: '2.'.padEnd(256, '0'),
                    },
                });
                expect(res.status).toBe(400);
                expect(res.data).toHaveProperty('app_version');
                assertNoServerInfoLeak(res.data);
            });

            const invalidPayloads: Array<{ label: string; body: Record<string, unknown>; expectedField: string }> = [
                { label: 'empty body {}', body: {}, expectedField: 'device_id' },
                {
                    label: 'empty device_id ""',
                    body: { device_id: '', device_type: 'ios', app_version: '2.5.0' },
                    expectedField: 'device_id',
                },
                {
                    label: 'missing device_id',
                    body: { device_type: 'ios', app_version: '2.5.0' },
                    expectedField: 'device_id',
                },
                {
                    label: 'null device_id',
                    body: { device_id: null, device_type: 'ios', app_version: '2.5.0' },
                    expectedField: 'device_id',
                },
                {
                    label: 'type confusion app_version object',
                    body: { device_id: uniqueDeviceId('typeconf'), device_type: 'ios', app_version: { major: 2 } },
                    expectedField: 'app_version',
                },
                {
                    label: 'invalid device_type="web"',
                    body: { device_id: uniqueDeviceId('web'), device_type: 'web', app_version: '2.5.0' },
                    expectedField: 'device_type',
                },
                {
                    label: 'invalid device_type="windows_phone"',
                    body: { device_id: uniqueDeviceId('win'), device_type: 'windows_phone', app_version: '2.5.0' },
                    expectedField: 'device_type',
                },
            ];

            for (const { label, body, expectedField } of invalidPayloads) {
                await test.step(`POST ${label} -> 400 with "${expectedField}" error`, async () => {
                    const res = await notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                        method: 'POST',
                        token: c1Token,
                        body,
                    });
                    registerSafetyCleanupIfCreated(cleanup, notificationsApi, c1Token, label, res);
                    expect([400, 422]).toContain(res.status);
                    expect(res.data).toHaveProperty(expectedField);
                    assertNoServerInfoLeak(res.data);
                });
            }

            await test.step('Unsupported methods (PATCH detail, DELETE collection) return 405 and unknown UUID returns 404', async () => {
                const patchRes = await notificationsApi.probeDeviceUidsRaw(
                    `/v1/notifications/uids/${created.device.id}/`,
                    { method: 'PATCH', token: c1Token, body: { app_version: '9.9.9' } }
                );
                expect(patchRes.status).toBe(405);
                assertNoServerInfoLeak(patchRes.data);

                const delColRes = await notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                    method: 'DELETE',
                    token: c1Token,
                });
                expect(delColRes.status).toBe(405);
                assertNoServerInfoLeak(delColRes.data);

                const notFoundRes = await notificationsApi.probeDeviceUidsRaw(
                    '/v1/notifications/uids/00000000-0000-4000-8000-000000000000/',
                    { method: 'GET', token: c1Token }
                );
                expect(notFoundRes.status).toBe(404);
                assertNoServerInfoLeak(notFoundRes.data);
            });

            await test.step('Verify existing device state remained intact after rejected BVA and PATCH attempts', async () => {
                const { device: intact } = await notificationsApi.getDeviceUid(c1Token, created.device.id);
                expect(intact.app_version).toBe('2.5.0');
                expect(intact.device_type).toBe('android');
            });
        });

        test('[DSB-PUSH-007] OWASP AuthN, Mass Assignment, and Fuzzing probes prevent unauthorized access and server leaks', async () => {
            const ownerDeviceId = uniqueDeviceId('sec');
            const created = await notificationsApi.registerDeviceUid(c1Token, {
                device_id: ownerDeviceId,
                device_type: 'ios',
                app_version: '2.5.0',
            });
            cleanup.register(`delete sec device ${created.device.id}`, async () => {
                await notificationsApi.deleteDeviceUid(c1Token, created.device.id);
            });

            await test.step('Unauthenticated GET/POST/DELETE and malformed Bearer token return 401 without leaks', async () => {
                const unauthGet = await notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                    method: 'GET',
                });
                expect(unauthGet.status).toBe(401);
                assertNoServerInfoLeak(unauthGet.data);

                const malformedGet = await notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                    method: 'GET',
                    token: 'invalid.jwt.token',
                });
                expect(malformedGet.status).toBe(401);
                assertNoServerInfoLeak(malformedGet.data);

                const unauthPost = await notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                    method: 'POST',
                    body: { device_id: uniqueDeviceId('noauth'), device_type: 'ios', app_version: '2.5.0' },
                });
                expect(unauthPost.status).toBe(401);
                assertNoServerInfoLeak(unauthPost.data);

                const unauthDel = await notificationsApi.probeDeviceUidsRaw(
                    `/v1/notifications/uids/${created.device.id}/`,
                    { method: 'DELETE' }
                );
                expect(unauthDel.status).toBe(401);
                assertNoServerInfoLeak(unauthDel.data);
            });

            await test.step('Mass assignment of user field in POST body is ignored (bound to authenticated user)', async () => {
                const spoofedUserId = '00000000-0000-4000-8000-000000000001';
                const massRes = await notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                    method: 'POST',
                    token: c1Token,
                    body: {
                        device_id: uniqueDeviceId('mass'),
                        device_type: 'ios',
                        app_version: '2.5.0',
                        user: spoofedUserId,
                    },
                });
                registerSafetyCleanupIfCreated(cleanup, notificationsApi, c1Token, 'mass-assignment', massRes);
                expect(massRes.status).toBe(201);
                const parsedMass = assertSchema(
                    deviceUidSchema,
                    massRes.data,
                    'POST /v1/notifications/uids/ (mass assignment)'
                );
                expect(parsedMass.user).toBe(created.device.user);
                expect(parsedMass.user).not.toBe(spoofedUserId);
            });

            await test.step('Fuzzing invalid device_type with SQLi/XSS/oversized/null-byte payloads returns 4xx without 5xx or info leak', async () => {
                for (const { label, value } of SECURITY_FUZZ_PAYLOADS) {
                    const res = await notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                        method: 'POST',
                        token: c1Token,
                        body: {
                            device_id: uniqueDeviceId('fuzz'),
                            device_type: value,
                            app_version: '2.5.0',
                        },
                    });
                    registerSafetyCleanupIfCreated(cleanup, notificationsApi, c1Token, `fuzz-${label}`, res);
                    expect([400, 422], `Fuzz probe "${label}" must return 400/422`).toContain(res.status);
                    expect(res.data).toHaveProperty('device_type');
                    assertNoServerInfoLeak(res.data);
                }
            });

            await test.step('Fuzzing app_version with oversized (2048 chars) and null-byte payloads returns 400 without 5xx or info leak', async () => {
                const rejectingAppVersionProbes = SECURITY_FUZZ_PAYLOADS.filter(
                    (p) => p.label.includes('Oversized') || p.label.includes('Null byte')
                );
                for (const { label, value } of rejectingAppVersionProbes) {
                    const res = await notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                        method: 'POST',
                        token: c1Token,
                        body: {
                            device_id: uniqueDeviceId('fuzz-av'),
                            device_type: 'ios',
                            app_version: value,
                        },
                    });
                    registerSafetyCleanupIfCreated(cleanup, notificationsApi, c1Token, `fuzz-av-${label}`, res);
                    expect([400, 422], `app_version probe "${label}" must return 400/422`).toContain(res.status);
                    expect(res.data).toHaveProperty('app_version');
                    assertNoServerInfoLeak(res.data);
                }
            });
        });

        test('[DSB-PUSH-008] OWASP BOLA/IDOR: Contractor 2 cannot GET, DELETE, or overwrite Contractor 1 device', async () => {
            const ownerDeviceId = uniqueDeviceId('bola');
            const created = await notificationsApi.registerDeviceUid(c1Token, {
                device_id: ownerDeviceId,
                device_type: 'ios',
                app_version: '2.5.0',
            });
            cleanup.register(`delete bola device ${created.device.id}`, async () => {
                await notificationsApi.deleteDeviceUid(c1Token, created.device.id);
            });

            await test.step('Contractor 2 GET and DELETE on Contractor 1 device UUID return 403/404', async () => {
                const bolaGet = await notificationsApi.probeDeviceUidsRaw(
                    `/v1/notifications/uids/${created.device.id}/`,
                    { method: 'GET', token: c2Token }
                );
                expect([403, 404]).toContain(bolaGet.status);
                assertNoServerInfoLeak(bolaGet.data);

                const bolaDel = await notificationsApi.probeDeviceUidsRaw(
                    `/v1/notifications/uids/${created.device.id}/`,
                    { method: 'DELETE', token: c2Token }
                );
                expect([403, 404]).toContain(bolaDel.status);
                assertNoServerInfoLeak(bolaDel.data);
            });

            await test.step('Contractor 2 POST with Contractor 1 device_id + app_version returns 400 and leaves owner device intact', async () => {
                const bolaHijack = await notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                    method: 'POST',
                    token: c2Token,
                    body: {
                        device_id: ownerDeviceId,
                        device_type: 'android',
                        app_version: '9.9.9-hijack',
                    },
                });
                registerSafetyCleanupIfCreated(
                    cleanup,
                    notificationsApi,
                    c2Token,
                    'bola-hijack',
                    bolaHijack,
                    created.device.id
                );
                expect(bolaHijack.status).toBe(400);
                expect(bolaHijack.data).toHaveProperty('device_id');
                assertNoServerInfoLeak(bolaHijack.data);

                const { device: stillIntact } = await notificationsApi.getDeviceUid(c1Token, created.device.id);
                expect(stillIntact.app_version).toBe('2.5.0');
                expect(stillIntact.device_type).toBe('ios');
            });
        });
    }
);
