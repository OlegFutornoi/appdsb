import { expect, test } from '@playwright/test';
import { assertSchema } from '@shared/api/common/schemas/core.schema.js';
import { deviceUidSchema } from '@shared/api/common/schemas/notification.schema.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';
import {
    APP_UPDATE_PUSH_DEVICE_EXISTS_ERROR,
    APP_UPDATE_PUSH_MALFORMED_JWT,
    APP_UPDATE_PUSH_NIL_UUID,
    createDsbPushApiContext,
    DEVICE_UID_BVA_CASES,
    DEVICE_UID_FUZZ_CASES,
    generateSyntheticDeviceId,
    LEGACY_REREGISTER_CASES,
    loginDsbContractorSlot,
    registerSafetyNetDeviceCleanup,
    serializeResponseBody,
    type DsbPushApiContext,
} from '@shared/helpers/appUpdatePushCases.js';

test.describe(
    'DSB App Update Push — Device app_version API (Negative, BVA & Security) — https://redmine.eco-n-tech.co.uk/issues/23382',
    {
        tag: [
            '@dsb_api', // Product/Layer
            '@mutating', // Safety
            '@regression', // Level
            '@negative', // Type
            '@auth', // Feature
        ],
    },
    () => {
        let ctx: DsbPushApiContext;
        let actorBToken: string;
        let cleanup: CleanupRegistry;

        test.beforeAll(async () => {
            ctx = await createDsbPushApiContext();
            const actorB = await loginDsbContractorSlot(2);
            actorBToken = actorB.token;
        });

        test.beforeEach(() => {
            cleanup = new CleanupRegistry();
        });

        test.afterEach(async () => {
            await cleanup.runAll();
        });

        test(
            '[DSB-PUSH-005] Legacy backward-compatibility: re-registering existing device without app_version or with empty/null/whitespace returns 400 without mutating stored app_version',
            {
                tag: [
                    '@dsb_api', // Product/Layer
                    '@mutating', // Safety
                    '@regression', // Level
                    '@negative', // Type
                    '@auth', // Feature
                ],
            },
            async () => {
                const deviceId = generateSyntheticDeviceId('legacy-400');
                const initialVersion = '1.1.0-initial';

                const created = await ctx.notificationsApi.registerDeviceUid(ctx.actorAToken, {
                    device_id: deviceId,
                    device_type: 'ios',
                    app_version: initialVersion,
                });
                cleanup.register(`Delete legacy-400 device ${created.device.id}`, async () => {
                    await ctx.notificationsApi.deleteDeviceUid(ctx.actorAToken, created.device.id);
                });

                for (const legacyCase of LEGACY_REREGISTER_CASES) {
                    const res = await ctx.notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                        method: 'POST',
                        token: ctx.actorAToken,
                        body: legacyCase.buildBody(deviceId),
                    });
                    expect(res.status, `Expected 400 for ${legacyCase.label}`).toBe(400);
                    expect(
                        serializeResponseBody(res.data),
                        `Expected Device already exists error for ${legacyCase.label}`
                    ).toContain(APP_UPDATE_PUSH_DEVICE_EXISTS_ERROR);
                    assertNoServerInfoLeak(serializeResponseBody(res.data));
                }

                const persisted = await ctx.notificationsApi.getDeviceUid(ctx.actorAToken, created.device.id);
                expect(persisted.device.app_version).toBe(initialVersion);
                expect(persisted.device.device_type).toBe('ios');
            }
        );

        test(
            '[DSB-PUSH-006] BVA & method validation: rejects 256-char app_version, invalid device_id/device_type, unsupported PATCH/collection DELETE (405), and nil UUID (404)',
            {
                tag: [
                    '@dsb_api', // Product/Layer
                    '@mutating', // Safety
                    '@regression', // Level
                    '@negative', // Type
                    '@boundary', // Type
                    '@auth', // Feature
                ],
            },
            async () => {
                const seedDeviceId = generateSyntheticDeviceId('bva-seed');
                const seeded = await ctx.notificationsApi.registerDeviceUid(ctx.actorAToken, {
                    device_id: seedDeviceId,
                    device_type: 'ios',
                    app_version: '1.1.0-stable',
                });
                cleanup.register(`Delete BVA seed device ${seeded.device.id}`, async () => {
                    await ctx.notificationsApi.deleteDeviceUid(ctx.actorAToken, seeded.device.id);
                });

                const uniqueBase = generateSyntheticDeviceId('bva');
                for (const bvaCase of DEVICE_UID_BVA_CASES) {
                    const res = await ctx.notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                        method: 'POST',
                        token: ctx.actorAToken,
                        body: bvaCase.buildBody(uniqueBase),
                    });
                    registerSafetyNetDeviceCleanup(
                        cleanup,
                        ctx.notificationsApi,
                        ctx.actorAToken,
                        res.status,
                        res.data,
                        bvaCase.label
                    );
                    expect([400, 422], `Expected 400/422 for ${bvaCase.label}`).toContain(res.status);
                    assertNoServerInfoLeak(serializeResponseBody(res.data));
                }

                // Unsupported methods on detail & collection
                const patchRes = await ctx.notificationsApi.probeDeviceUidsRaw(
                    `/v1/notifications/uids/${seeded.device.id}/`,
                    {
                        method: 'PATCH',
                        token: ctx.actorAToken,
                        body: { app_version: '9.9.9' },
                    }
                );
                expect(patchRes.status).toBe(405);
                assertNoServerInfoLeak(serializeResponseBody(patchRes.data));

                const colDeleteRes = await ctx.notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                    method: 'DELETE',
                    token: ctx.actorAToken,
                });
                expect(colDeleteRes.status).toBe(405);
                assertNoServerInfoLeak(serializeResponseBody(colDeleteRes.data));

                // Non-existent nil UUID
                const nilGetRes = await ctx.notificationsApi.probeDeviceUidsRaw(
                    `/v1/notifications/uids/${APP_UPDATE_PUSH_NIL_UUID}/`,
                    { method: 'GET', token: ctx.actorAToken }
                );
                expect(nilGetRes.status).toBe(404);
                assertNoServerInfoLeak(serializeResponseBody(nilGetRes.data));

                // Verify seeded device remained untouched after negative probes
                const afterProbes = await ctx.notificationsApi.getDeviceUid(ctx.actorAToken, seeded.device.id);
                expect(afterProbes.device.app_version).toBe('1.1.0-stable');
            }
        );

        test(
            '[DSB-PUSH-007] OWASP AuthN (401), BOPLA mass-assignment protection, and input fuzzing without server info leaks',
            {
                tag: [
                    '@dsb_api', // Product/Layer
                    '@mutating', // Safety
                    '@regression', // Level
                    '@security', // Type
                    '@auth', // Feature
                ],
            },
            async () => {
                // API2:2023 — Unauthenticated & malformed JWT must return 401
                const unauthGet = await ctx.notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                    method: 'GET',
                });
                expect(unauthGet.status).toBe(401);
                assertNoServerInfoLeak(serializeResponseBody(unauthGet.data));

                const unauthPost = await ctx.notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                    method: 'POST',
                    body: { device_id: generateSyntheticDeviceId('unauth'), device_type: 'ios', app_version: '1.1.0' },
                });
                expect(unauthPost.status).toBe(401);
                assertNoServerInfoLeak(serializeResponseBody(unauthPost.data));

                const unauthDelete = await ctx.notificationsApi.probeDeviceUidsRaw(
                    `/v1/notifications/uids/${APP_UPDATE_PUSH_NIL_UUID}/`,
                    { method: 'DELETE' }
                );
                expect(unauthDelete.status).toBe(401);
                assertNoServerInfoLeak(serializeResponseBody(unauthDelete.data));

                const badJwtRes = await ctx.notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                    method: 'GET',
                    token: APP_UPDATE_PUSH_MALFORMED_JWT,
                });
                expect(badJwtRes.status).toBe(401);
                assertNoServerInfoLeak(serializeResponseBody(badJwtRes.data));

                // API3:2023 — BOPLA mass assignment of `user` must be ignored and bound to authenticated Actor A
                const boplaDeviceId = generateSyntheticDeviceId('bopla');
                const boplaRes = await ctx.notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                    method: 'POST',
                    token: ctx.actorAToken,
                    body: {
                        device_id: boplaDeviceId,
                        device_type: 'ios',
                        app_version: '1.1.0',
                        user: APP_UPDATE_PUSH_NIL_UUID,
                    },
                });
                registerSafetyNetDeviceCleanup(
                    cleanup,
                    ctx.notificationsApi,
                    ctx.actorAToken,
                    boplaRes.status,
                    boplaRes.data,
                    'bopla'
                );
                expect(boplaRes.status).toBe(201);
                const parsedBopla = assertSchema(
                    deviceUidSchema,
                    boplaRes.data,
                    'POST /v1/notifications/uids/ (BOPLA)'
                );
                expect(parsedBopla.user).toBe(ctx.actorAUserId);
                expect(parsedBopla.user).not.toBe(APP_UPDATE_PUSH_NIL_UUID);

                // API8:2023 — Security fuzzing payloads (SQLi, XSS, 2048-char, null byte)
                const fuzzBase = generateSyntheticDeviceId('fuzz');
                for (const fuzzCase of DEVICE_UID_FUZZ_CASES) {
                    const res = await ctx.notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                        method: 'POST',
                        token: ctx.actorAToken,
                        body: fuzzCase.buildBody(fuzzBase),
                    });
                    registerSafetyNetDeviceCleanup(
                        cleanup,
                        ctx.notificationsApi,
                        ctx.actorAToken,
                        res.status,
                        res.data,
                        fuzzCase.label
                    );
                    expect([400, 422], `Expected 400/422 for ${fuzzCase.label}`).toContain(res.status);
                    assertNoServerInfoLeak(serializeResponseBody(res.data));
                }
            }
        );

        test(
            '[DSB-PUSH-008] OWASP BOLA/IDOR: Actor B cannot GET (404), DELETE (404), or overwrite (400) Actor A device',
            {
                tag: [
                    '@dsb_api', // Product/Layer
                    '@mutating', // Safety
                    '@regression', // Level
                    '@security', // Type
                    '@auth', // Feature
                ],
            },
            async () => {
                const deviceId = generateSyntheticDeviceId('bola');
                const initialVersion = '1.1.0-owner';

                const created = await ctx.notificationsApi.registerDeviceUid(ctx.actorAToken, {
                    device_id: deviceId,
                    device_type: 'ios',
                    app_version: initialVersion,
                });
                cleanup.register(`Delete BOLA device ${created.device.id}`, async () => {
                    await ctx.notificationsApi.deleteDeviceUid(ctx.actorAToken, created.device.id);
                });

                const bolaGet = await ctx.notificationsApi.probeDeviceUidsRaw(
                    `/v1/notifications/uids/${created.device.id}/`,
                    { method: 'GET', token: actorBToken }
                );
                expect(bolaGet.status).toBe(404);
                assertNoServerInfoLeak(serializeResponseBody(bolaGet.data));

                const bolaDelete = await ctx.notificationsApi.probeDeviceUidsRaw(
                    `/v1/notifications/uids/${created.device.id}/`,
                    { method: 'DELETE', token: actorBToken }
                );
                expect(bolaDelete.status).toBe(404);
                assertNoServerInfoLeak(serializeResponseBody(bolaDelete.data));

                const bolaOverwrite = await ctx.notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                    method: 'POST',
                    token: actorBToken,
                    body: {
                        device_id: deviceId,
                        device_type: 'android',
                        app_version: '9.9.9-hijacked',
                    },
                });
                registerSafetyNetDeviceCleanup(
                    cleanup,
                    ctx.notificationsApi,
                    actorBToken,
                    bolaOverwrite.status,
                    bolaOverwrite.data,
                    'bola-overwrite'
                );
                expect(bolaOverwrite.status).toBe(400);
                assertNoServerInfoLeak(serializeResponseBody(bolaOverwrite.data));

                // Verify Actor A's device is still intact with original version
                const persisted = await ctx.notificationsApi.getDeviceUid(ctx.actorAToken, created.device.id);
                expect(persisted.device.app_version).toBe(initialVersion);
                expect(persisted.device.device_type).toBe('ios');
                expect(persisted.device.user).toBe(ctx.actorAUserId);
            }
        );
    }
);
