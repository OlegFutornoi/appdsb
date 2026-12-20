import { type OpenOrderItem } from '@shared/api/common/schemas/order.schema.js';

export const DOSPRAVY_DEPRIORITIZED_CLIENT_ID = 'eca648bf-92d0-429c-b430-6564d45b716c';

export function assertProdFeedDeprioritization(feed: OpenOrderItem[], isProd: boolean): void {
    if (!isProd) return;
    const deprioritizedIndexes: number[] = [];
    const regularIndexes: number[] = [];

    feed.forEach((order, idx) => {
        if (order.client?.id?.toLowerCase() === DOSPRAVY_DEPRIORITIZED_CLIENT_ID) {
            deprioritizedIndexes.push(idx);
        } else {
            regularIndexes.push(idx);
        }
    });

    if (deprioritizedIndexes.length === 0) {
        throw new Error('Expected at least 1 ДоСправи order in PROD open feed (limit=200) to verify deprioritization');
    }
    if (regularIndexes.length === 0) return;

    const firstDeprioritized = deprioritizedIndexes[0];
    const lastRegular = regularIndexes[regularIndexes.length - 1];
    if (firstDeprioritized <= lastRegular) {
        throw new Error(
            `First ДоСправи order at index ${firstDeprioritized} must appear strictly after last regular order at index ${lastRegular}`
        );
    }
}

export function assertProdJoobleCompanyDisplay(feed: OpenOrderItem[], isProd: boolean): void {
    const dospravyOrders = feed.filter((o) => o.client?.id?.toLowerCase() === DOSPRAVY_DEPRIORITIZED_CLIENT_ID);
    if (!isProd) return;
    if (dospravyOrders.length === 0) {
        throw new Error(
            'Expected at least 1 ДоСправи/Jooble order in PROD open feed (limit=200) to verify display name'
        );
    }

    const withRealName = dospravyOrders.filter((o) => {
        const displayName = (o.order_display_company_name || o.client?.name || '').trim();
        return displayName.length > 0 && !/^до\s*справи$/i.test(displayName);
    });
    if (withRealName.length === 0) {
        throw new Error(
            `Expected mapped Jooble/ДоСправи orders on PROD to expose real company names, found 0/${dospravyOrders.length}`
        );
    }

    for (const order of withRealName) {
        const logo = order.order_display_company_logo ?? order.client?.logo ?? order.client?.image;
        if (logo && !/^https?:\/\/.+/i.test(logo)) {
            throw new Error(`Order ${order.id} logo must be a valid HTTP(S) URL, got "${logo}"`);
        }
    }
}
