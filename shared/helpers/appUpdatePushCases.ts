import crypto from 'node:crypto';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { buildDsbAuthOverrides } from '@shared/helpers/ndProtection.js';

export const APP_UPDATE_PUSH_NIL_UUID = '00000000-0000-0000-0000-000000000000';
export const APP_UPDATE_PUSH_MALFORMED_JWT = 'not-a-valid-jwt.token.value';
export const APP_UPDATE_PUSH_DEVICE_EXISTS_ERROR = 'Device already exists.';
export const APP_UPDATE_PUSH_MAX_VERSION_LEN = 255;

export interface LegacyReRegisterCase {
    label: string;
    buildBody: (deviceId: string) => Record<string, unknown>;
}

export const LEGACY_REREGISTER_CASES: readonly LegacyReRegisterCase[] = [
    {
        label: 'omitted app_version',
        buildBody: (deviceId) => ({ device_id: deviceId, device_type: 'ios' }),
    },
    {
        label: 'empty string app_version',
        buildBody: (deviceId) => ({ device_id: deviceId, device_type: 'ios', app_version: '' }),
    },
    {
        label: 'null app_version',
        buildBody: (deviceId) => ({ device_id: deviceId, device_type: 'ios', app_version: null }),
    },
    {
        label: 'whitespace-only app_version',
        buildBody: (deviceId) => ({ device_id: deviceId, device_type: 'ios', app_version: '   ' }),
    },
];

export interface DeviceUidBvaCase {
    label: string;
    buildBody: (uniqueId: string) => Record<string, unknown>;
}

export const DEVICE_UID_BVA_CASES: readonly DeviceUidBvaCase[] = [
    {
        label: 'app_version length 256 (exceeds maxLength 255)',
        buildBody: (uniqueId) => ({
            device_id: `${uniqueId}-v256`,
            device_type: 'ios',
            app_version: '9'.repeat(APP_UPDATE_PUSH_MAX_VERSION_LEN + 1),
        }),
    },
    {
        label: 'missing device_id',
        buildBody: () => ({ device_type: 'ios', app_version: '1.1.0' }),
    },
    {
        label: 'empty string device_id',
        buildBody: () => ({ device_id: '', device_type: 'ios', app_version: '1.1.0' }),
    },
    {
        label: 'null device_id',
        buildBody: () => ({ device_id: null, device_type: 'ios', app_version: '1.1.0' }),
    },
    {
        label: 'object type-confusion on app_version',
        buildBody: (uniqueId) => ({
            device_id: `${uniqueId}-obj`,
            device_type: 'ios',
            app_version: { major: 1, minor: 1 },
        }),
    },
    {
        label: 'invalid device_type "web"',
        buildBody: (uniqueId) => ({
            device_id: `${uniqueId}-web`,
            device_type: 'web',
            app_version: '1.1.0',
        }),
    },
    {
        label: 'invalid device_type "windows_phone"',
        buildBody: (uniqueId) => ({
            device_id: `${uniqueId}-wp`,
            device_type: 'windows_phone',
            app_version: '1.1.0',
        }),
    },
];

export interface DeviceUidFuzzCase {
    label: string;
    buildBody: (uniqueId: string) => Record<string, unknown>;
}

export const DEVICE_UID_FUZZ_CASES: readonly DeviceUidFuzzCase[] = [
    {
        label: 'SQLi payload in device_type',
        buildBody: (uniqueId) => ({
            device_id: `${uniqueId}-sqli-dt`,
            device_type: `' OR 1=1 --`,
            app_version: '1.1.0',
        }),
    },
    {
        label: 'XSS payload in device_type',
        buildBody: (uniqueId) => ({
            device_id: `${uniqueId}-xss-dt`,
            device_type: '<script>alert(1)</script>',
            app_version: '1.1.0',
        }),
    },
    {
        label: 'oversized 2048-char app_version',
        buildBody: (uniqueId) => ({
            device_id: `${uniqueId}-v2048`,
            device_type: 'ios',
            app_version: 'A'.repeat(2048),
        }),
    },
    {
        label: 'null byte in app_version',
        buildBody: (uniqueId) => ({
            device_id: `${uniqueId}-nullbyte`,
            device_type: 'ios',
            app_version: '1.1.0\u0000injected',
        }),
    },
];

export interface DsbPushApiContext {
    baseUrl: string;
    notificationsApi: NotificationsApi;
    actorAToken: string;
    actorAUserId: string;
}

export function requireDsbPushBaseUrl(): string {
    const env = getEnv();
    const baseUrl = (env.DSB_ADMIN_API_URL ?? '').replace(/\/$/, '');
    if (!baseUrl) {
        throw new Error(`Missing DSB_ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return baseUrl;
}

export function generateSyntheticDeviceId(prefix: string): string {
    return `aqtest-push-${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

function extractJwtUserId(token: string): string | null {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    try {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
            user_id?: unknown;
            sub?: unknown;
        };
        if (typeof payload.user_id === 'string' && payload.user_id.length > 0) return payload.user_id;
        if (typeof payload.sub === 'string' && payload.sub.length > 0) return payload.sub;
        return null;
    } catch {
        return null;
    }
}

export async function loginDsbContractorSlot(slot: 1 | 2): Promise<{ token: string; userId: string }> {
    const env = getEnv();
    const baseUrl = requireDsbPushBaseUrl();
    const phone = slot === 1 ? env.DSB_CONTRACTOR_1_PHONE : env.DSB_CONTRACTOR_2_PHONE;
    const otp = slot === 1 ? env.DSB_CONTRACTOR_1_OTP : env.DSB_CONTRACTOR_2_OTP;
    if (!phone || !otp) {
        throw new Error(
            `Missing DSB_CONTRACTOR_${slot}_PHONE or DSB_CONTRACTOR_${slot}_OTP for TEST_ENV=${env.TEST_ENV}`
        );
    }
    const authApi = new ToworkAuthApi(baseUrl);
    const { token } = await authApi.loginContractorWithOtp(phone, otp);
    const jwtUserId = extractJwtUserId(token);
    if (jwtUserId) {
        return { token, userId: jwtUserId };
    }
    const profile = await authApi.getContractorProfile(token);
    if (!profile.id) {
        throw new Error(`Contractor profile & JWT for DSB slot ${slot} returned empty user id`);
    }
    return { token, userId: String(profile.id) };
}

export async function createDsbPushApiContext(): Promise<DsbPushApiContext> {
    const baseUrl = requireDsbPushBaseUrl();
    const notificationsApi = new NotificationsApi(baseUrl, undefined, buildDsbAuthOverrides());
    const actorA = await loginDsbContractorSlot(1);
    return {
        baseUrl,
        notificationsApi,
        actorAToken: actorA.token,
        actorAUserId: actorA.userId,
    };
}

export function serializeResponseBody(data: unknown): string {
    return typeof data === 'string' ? data : JSON.stringify(data ?? '');
}

export function registerSafetyNetDeviceCleanup(
    cleanup: CleanupRegistry,
    notificationsApi: NotificationsApi,
    token: string,
    status: number,
    data: unknown,
    label: string
): void {
    if (status < 200 || status >= 300 || !data || typeof data !== 'object') {
        return;
    }
    const maybeId = (data as { id?: unknown }).id;
    if (typeof maybeId === 'string' && maybeId.length > 0) {
        cleanup.register(`Safety-net delete device (${label}) ${maybeId}`, async () => {
            await notificationsApi.deleteDeviceUid(token, maybeId).catch(() => undefined);
        });
    }
}
