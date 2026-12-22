import crypto from 'node:crypto';
import { getEnv } from '@config/env.js';
import { InvitesApi } from '@shared/api/common/invitesApi.js';
import { NotificationsApi } from '@shared/api/common/notificationsApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import type { DeviceType } from '@shared/api/common/schemas/notification.schema.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import type { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { computeFutureKyivDate } from '@shared/helpers/dsCrmInvitesCases.js';

export interface OrderInvitePushApiContext {
    ordersApi: OrdersApi;
    invitesApi: InvitesApi;
    notificationsApi: NotificationsApi;
    contractorToken: string;
    contractorId: string;
    categoryId: string;
    categoryName: string;
}

export async function initOrderInvitePushContext(
    cleanup: CleanupRegistry,
    slot: 1 | 2 = 1
): Promise<OrderInvitePushApiContext> {
    const env = getEnv();
    const apiUrl = env.ADMIN_API_URL;
    const phone = slot === 1 ? env.DS_CONTRACTOR_1_PHONE : env.DS_CONTRACTOR_2_PHONE;
    const otp =
        slot === 1
            ? env.DS_CONTRACTOR_1_OTP || env.DS_CONTRACTOR_OTP || '0000'
            : env.DS_CONTRACTOR_2_OTP || env.DS_CONTRACTOR_OTP || '0000';

    if (!apiUrl || !phone) {
        throw new Error(
            `Missing ADMIN_API_URL or dedicated DS_CONTRACTOR_${slot}_PHONE (never falls back to DS_CONTRACTOR_PHONE) for TEST_ENV=${env.TEST_ENV}`
        );
    }

    const contractorsApi = new ContractorsApi(apiUrl);
    const ordersApi = new OrdersApi(apiUrl);
    const invitesApi = new InvitesApi(apiUrl);
    const notificationsApi = new NotificationsApi(apiUrl);

    const session = await contractorsApi.ensureContractorSession(phone, otp, cleanup);
    const categories = await contractorsApi.getLeafCategories();
    const firstCategory = categories[0];
    if (!firstCategory) {
        throw new Error('No leaf categories returned from GET /v1/categories/categories/');
    }

    return {
        ordersApi,
        invitesApi,
        notificationsApi,
        contractorToken: session.token,
        contractorId: session.contractorId,
        categoryId: firstCategory.id,
        categoryName: firstCategory.name,
    };
}

export async function registerSyntheticDeviceWithCleanup(
    notificationsApi: NotificationsApi,
    contractorToken: string,
    cleanup: CleanupRegistry,
    deviceType: DeviceType,
    appVersion: string | null,
    tag: string
): Promise<string> {
    const tokenSuffix = crypto.randomBytes(6).toString('hex');
    const syntheticDeviceId = `aqatest-invpush-${deviceType}-${tag}-${tokenSuffix}`;
    const registered = await notificationsApi.registerDeviceUid(contractorToken, {
        device_id: syntheticDeviceId,
        device_type: deviceType,
        app_version: appVersion,
    });
    if (registered.status !== 200 && registered.status !== 201) {
        throw new Error(
            `registerDeviceUid(${deviceType}, ${String(appVersion)}) failed with status ${registered.status}`
        );
    }
    const createdId = registered.device?.id;
    if (!createdId) {
        throw new Error(`registerDeviceUid(${deviceType}) did not return a device id`);
    }
    cleanup.register(`delete synthetic ${deviceType} device (${createdId})`, async () => {
        try {
            await notificationsApi.deleteDeviceUid(contractorToken, createdId);
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (!msg.includes('(404)')) {
                throw err;
            }
        }
    });
    return createdId;
}

export async function clearAllContractorDevices(
    notificationsApi: NotificationsApi,
    contractorToken: string
): Promise<number> {
    const existing = await notificationsApi.listDeviceUidsPage(contractorToken);
    let deleted = 0;
    for (const dev of existing.page.results) {
        if (dev.id) {
            await notificationsApi.deleteDeviceUid(contractorToken, dev.id);
            deleted += 1;
        }
    }
    return deleted;
}

export async function seedActiveOrderForInvitePush(params: {
    ctx: OrderInvitePushApiContext;
    cleanup: CleanupRegistry;
    testId: string;
    isOpen: boolean;
    daysAhead?: number;
}): Promise<{ orderId: string; shiftId: string }> {
    const { ctx, cleanup, testId, isOpen, daysAhead = 2 } = params;
    const date = computeFutureKyivDate(daysAhead);
    const { order, shiftId } = await ctx.ordersApi.createVacancyAsHr({
        categoryId: ctx.categoryId,
        categoryName: ctx.categoryName,
        testId,
        explicitSchedule: { dateStr: date.dateStr, startTime: '10:00', endTime: '14:00' },
        extraPayloadFields: { is_open: isOpen },
    });
    cleanup.register(`cleanup order ${order.id} (${testId})`, async () => {
        await ctx.ordersApi.cleanupOrderAsCrm(order.id);
    });
    const active = await ctx.ordersApi.changeOrderStatusAsCrm(order.id, 'active', true);
    if (active.status !== 'active') {
        throw new Error(`Order ${order.id} did not become active (got ${active.status})`);
    }
    return { orderId: order.id, shiftId };
}

export function registerSafetyNetDeviceUidCleanup(
    cleanup: CleanupRegistry,
    notificationsApi: NotificationsApi,
    contractorToken: string,
    status: number,
    data: unknown
): void {
    if (
        (status === 200 || status === 201) &&
        data &&
        typeof data === 'object' &&
        'id' in data &&
        typeof data.id === 'string'
    ) {
        const leakedDeviceId = data.id;
        cleanup.register(`safety-net delete leaked device (${leakedDeviceId})`, async () => {
            await notificationsApi.deleteDeviceUid(contractorToken, leakedDeviceId);
        });
    }
}
