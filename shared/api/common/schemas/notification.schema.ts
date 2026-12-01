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
