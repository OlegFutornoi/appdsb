import type { DeviceType } from '@shared/api/common/schemas/notification.schema.js';

export interface InvitePushDeviceProfile {
    label: string;
    devices: ReadonlyArray<{
        deviceType: DeviceType;
        appVersion: string | null;
    }>;
}

export const ORDER_INVITE_PUSH_DEVICE_PROFILES: readonly InvitePushDeviceProfile[] = [
    {
        label: 'iOS legacy app_version (1.7.0 — no order_invite.caf bundled)',
        devices: [{ deviceType: 'ios', appVersion: '1.7.0' }],
    },
    {
        label: 'Android legacy app_version (1.7.0 — no order_invite channel)',
        devices: [{ deviceType: 'android', appVersion: '1.7.0' }],
    },
    {
        label: 'Android target app_version (1.8.0)',
        devices: [{ deviceType: 'android', appVersion: '1.8.0' }],
    },
    {
        label: 'Multi-device fan-out (iOS + Android simultaneously)',
        devices: [
            { deviceType: 'ios', appVersion: '1.8.0' },
            { deviceType: 'android', appVersion: '1.8.0' },
        ],
    },
];

export const ORDER_INVITE_PUSH_NIL_UUID = '00000000-0000-0000-0000-000000000000';

export interface InvalidDeviceUidPayloadCase {
    label: string;
    body: Record<string, unknown>;
}

export const INVALID_DEVICE_UID_PAYLOAD_CASES: readonly InvalidDeviceUidPayloadCase[] = [
    {
        label: 'invalid device_type enum',
        body: {
            device_id: 'aqatest-invalid-type-device',
            device_type: 'windows_phone',
            app_version: '1.8.0',
        },
    },
    {
        label: 'empty device_id',
        body: {
            device_id: '',
            device_type: 'ios',
            app_version: '1.8.0',
        },
    },
    {
        label: 'oversized device_id (>255 chars)',
        body: {
            device_id: `aqatest-${'x'.repeat(260)}`,
            device_type: 'android',
            app_version: '1.8.0',
        },
    },
];

export const ORDER_INVITE_INVALID_UUID_CASES: readonly { label: string; orderId: string }[] = [
    { label: 'nil UUID', orderId: ORDER_INVITE_PUSH_NIL_UUID },
    { label: 'malformed UUID', orderId: 'not-a-valid-uuid' },
];
