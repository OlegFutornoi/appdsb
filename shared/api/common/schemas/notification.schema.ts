import { z } from 'zod';

export const wsNotificationSchema = z.looseObject({
    id: z.string().min(1),
    notification_type: z.string().min(1),
    data: z.record(z.string(), z.unknown()).nullable().optional(),
    is_read: z.boolean().optional(),
    created_at: z.string().min(1),
});

export const wsNotificationsResponseSchema = z.union([
    z.array(wsNotificationSchema),
    z.looseObject({
        count: z.number().int().nonnegative().optional(),
        results: z.array(wsNotificationSchema),
    }),
]);

export type WsNotification = z.infer<typeof wsNotificationSchema>;

export const DEVICE_TYPES = ['ios', 'android'] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];

export const deviceUidSchema = z.looseObject({
    id: z.string().uuid(),
    user: z.string().uuid(),
    device_id: z.string().min(1),
    device_type: z.enum(DEVICE_TYPES),
    app_version: z.string().nullable().optional(),
});

export const deviceUidListResponseSchema = z.looseObject({
    count: z.number().int().nonnegative(),
    next: z.string().nullable(),
    previous: z.string().nullable(),
    results: z.array(deviceUidSchema),
});

export type DeviceUid = z.infer<typeof deviceUidSchema>;
export type DeviceUidListResponse = z.infer<typeof deviceUidListResponseSchema>;
