import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { E2eTelemetry } from '@shared/helpers/e2eTelemetry.js';

export function requireApiUrl(): { apiUrl: string; envName: string } {
    const env = getEnv();
    if (!env.ADMIN_API_URL) {
        throw new Error(`Missing ADMIN_API_URL for ${env.TEST_ENV}`);
    }
    return { apiUrl: env.ADMIN_API_URL, envName: env.TEST_ENV };
}

export function extractCreatedId(ok: boolean, data: Record<string, unknown> | undefined): string | undefined {
    return ok && typeof data?.id === 'string' ? data.id : undefined;
}

export function extractCompanyList(
    data: { results?: Array<{ id: string }> } | Array<{ id: string }> | undefined
): Array<{ id: string }> {
    return Array.isArray(data) ? data : (data?.results ?? []);
}

export function recordOrderCreationHoleIfAny(params: {
    cleanup: CleanupRegistry;
    ordersApi: OrdersApi;
    telemetry: E2eTelemetry;
    holes: Array<{ label: string; status: number; createdId?: string }>;
    label: string;
    ok: boolean;
    status: number;
    data: Record<string, unknown> | undefined;
}): string | undefined {
    const { cleanup, ordersApi, telemetry, holes, label, ok, status, data } = params;
    const createdId = extractCreatedId(ok, data);
    if (createdId) {
        cleanup.register(`Cleanup leaked order (${label}: ${createdId})`, async () => {
            await ordersApi.cleanupOrderAsCrm(createdId);
        });
        holes.push({ label, status, createdId });
        telemetry.recordAnomaly(
            'bug',
            `ORDER_VALIDATION_HOLE_${label.toUpperCase()}`,
            `POST /v1/orders/external/ accepted invalid payload "${label}" with HTTP ${status}`,
            { orderId: createdId }
        );
    } else if (![400, 422].includes(status)) {
        holes.push({ label, status });
        telemetry.recordAnomaly(
            'bug',
            `ORDER_UNEXPECTED_STATUS_${label.toUpperCase()}`,
            `POST /v1/orders/external/ returned unexpected HTTP ${status} on "${label}"`
        );
    }
    return createdId;
}

export function registerIdorLeakIfCreated(params: {
    cleanup: CleanupRegistry;
    ordersApi: OrdersApi;
    telemetry: E2eTelemetry;
    hrCompanyId: string;
    foreignCompanyId: string;
    ok: boolean;
    status: number;
    data: Record<string, unknown> | undefined;
}): string | undefined {
    const { cleanup, ordersApi, telemetry, hrCompanyId, foreignCompanyId, ok, status, data } = params;
    const createdId = extractCreatedId(ok, data);
    if (createdId) {
        cleanup.register(`Cleanup IDOR leaked order (${createdId})`, async () => {
            await ordersApi.cleanupOrderAsCrm(createdId);
        });
        telemetry.recordAnomaly(
            'bug',
            'CROSS_COMPANY_ORDER_CREATE_IDOR',
            `HR from company ${hrCompanyId} created order ${createdId} for foreign company ${foreignCompanyId} (HTTP ${status})`
        );
    }
    return createdId;
}
