import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/admin/ordersApi.js';
import { loadTrackedOrders, removeTrackedOrders } from '@shared/helpers/orderTracker.js';

function parseArgs(argv: string[]): { env?: string; dryRun: boolean; status: 'archived' | 'deleted' } {
    const opts: { env?: string; dryRun: boolean; status: 'archived' | 'deleted' } = {
        dryRun: false,
        status: 'archived',
    };
    for (const arg of argv) {
        if (arg.startsWith('--env=')) {
            opts.env = arg.slice('--env='.length).toLowerCase();
        } else if (arg === '--dry-run') {
            opts.dryRun = true;
        } else if (arg === '--delete') {
            opts.status = 'deleted';
        }
    }
    return opts;
}

async function main(): Promise<void> {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.env) {
        process.env.TEST_ENV = opts.env;
    }
    const env = getEnv();
    const tracked = loadTrackedOrders();
    const targetOrders = tracked.filter((o) => o.env === env.TEST_ENV);

    if (targetOrders.length === 0) {
        console.log(`[cleanup:orders] No tracked test orders for env="${env.TEST_ENV}".`);
        return;
    }

    console.log(
        `[cleanup:orders] Found ${targetOrders.length} tracked order(s) for env="${env.TEST_ENV}" (action=${opts.status}${opts.dryRun ? ', DRY RUN' : ''}):`
    );
    for (const o of targetOrders) {
        console.log(`  - ${o.orderId} | ${o.testId} | ${o.name} | created=${o.createdAt}`);
    }

    if (opts.dryRun) {
        return;
    }

    const ordersApi = new OrdersApi(env.ADMIN_API_URL);
    const cleanedIds: string[] = [];

    for (const o of targetOrders) {
        try {
            await ordersApi.changeOrderStatusAsCrm(o.orderId, opts.status, true);
            cleanedIds.push(o.orderId);
            console.log(`  [OK] ${o.orderId} -> ${opts.status}`);
        } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            if (opts.status === 'deleted') {
                // Fallback to archived if backend blocks direct deleted transition
                try {
                    await ordersApi.changeOrderStatusAsCrm(o.orderId, 'archived', true);
                    cleanedIds.push(o.orderId);
                    console.log(`  [OK fallback=archived] ${o.orderId}`);
                    continue;
                } catch {
                    // fall through to warning
                }
            }
            console.warn(`  [WARN] Failed to clean ${o.orderId}: ${msg}`);
        }
    }

    if (cleanedIds.length > 0) {
        removeTrackedOrders(cleanedIds);
    }
    console.log(`[cleanup:orders] Cleaned ${cleanedIds.length}/${targetOrders.length} order(s).`);
}

main().catch((err) => {
    console.error('[cleanup:orders] Fatal error:', err);
    process.exit(1);
});
