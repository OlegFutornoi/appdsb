import { getEnv } from '@config/env.js';
import { DjangoAdminApi } from '@shared/api/common/djangoAdminApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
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
        } else {
            console.error(`[cleanup:orders] ERROR: Unknown flag "${arg}". Refusing to run destructive cleanup.`);
            process.exit(1);
        }
    }
    return opts;
}

async function main(): Promise<void> {
    const opts = parseArgs(process.argv.slice(2));
    const targetEnv = (opts.env ?? '').toLowerCase();
    if (!targetEnv || !['dev', 'staging', 'prod'].includes(targetEnv)) {
        console.error(
            `[cleanup:orders] ERROR: Explicit --env=<dev|staging|prod> is required (received: "${targetEnv}").`
        );
        process.exit(1);
    }
    process.env.TEST_ENV = targetEnv;
    if (targetEnv === 'prod') {
        process.env.ALLOW_PROD_HARD_DELETE = 'true';
    }
    const env = getEnv();
    if (!env.ADMIN_API_URL) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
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
    const dsDjango = DjangoAdminApi.isConfigured('ds') ? new DjangoAdminApi({ product: 'ds' }) : null;
    const dsbDjango = DjangoAdminApi.isConfigured('dsb') ? new DjangoAdminApi({ product: 'dsb' }) : null;
    const expectedProdCompanyId = targetEnv === 'prod' ? (await ordersApi.getHrProfile()).company.id : undefined;
    const cleanedIds: string[] = [];

    for (const o of targetOrders) {
        const isDsb = /^DSB-/i.test(o.testId);
        const django = isDsb ? dsbDjango : dsDjango;
        try {
            if (django) {
                let ownership: { expectedClientId?: string; actualClientId?: string } | undefined;
                if (targetEnv === 'prod') {
                    const detail = await ordersApi.getCrmOrderDetail(o.orderId);
                    const actualClientId = typeof detail.client === 'string' ? detail.client : detail.client?.id;
                    ownership = { expectedClientId: expectedProdCompanyId, actualClientId };
                }
                const outcome = await django.hardDeleteOrder(o.orderId, true, ownership);
                cleanedIds.push(o.orderId);
                console.log(
                    `  [OK ${isDsb ? 'DSB' : 'DS'}] ${o.orderId} -> ${outcome === 'hard_deleted' ? 'hard_deleted (Django Admin)' : 'pruned 404'}`
                );
                continue;
            }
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
                } catch (archiveErr) {
                    console.warn(
                        `  [WARN] Archive fallback failed for ${o.orderId}:`,
                        archiveErr instanceof Error ? archiveErr.message : String(archiveErr)
                    );
                }
            }
            if (msg.includes('(404)')) {
                cleanedIds.push(o.orderId);
                console.log(`  [PRUNED 404] ${o.orderId} (already absent on ${env.TEST_ENV})`);
                continue;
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
