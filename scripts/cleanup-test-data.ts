import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { ContractorsApi } from '@shared/api/ds/contractorsApi.js';
import { DjangoAdminApi } from '@shared/api/common/djangoAdminApi.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { buildDsbAuthOverrides, findProtectedNdOrderIds } from '@shared/helpers/ndProtection.js';
import { loadTrackedOrders, removeTrackedOrders } from '@shared/helpers/orderTracker.js';

interface CleanupCliOptions {
    env?: string;
    contractorSlots: Array<2 | 3>;
    explicitPhones: string[];
    includeOrders: boolean;
    hardDeleteOrders: boolean;
    dryRun: boolean;
}

function printUsage(): void {
    console.log(`Usage: npm run cleanup:data -- --env=<dev|staging> [options]

Required:
  --env=dev | --env=staging    Target environment (prod is strictly blocked)

Options:
  --contractors=2,3            Test contractor slots to delete (default: 2,3; never touches slot 1)
  --phone=+380XXXXXXXXX        Additional explicit contractor phone to delete (repeatable)
  --no-orders                  Skip deleting/archiving tracked & shift orders
  --soft-only                  Only soft-delete orders via CRM API (skip Django Admin physical delete)
  --dry-run                    Preview contractors, shifts, and orders without deleting
`);
}

function parseArgs(argv: string[]): CleanupCliOptions {
    const opts: CleanupCliOptions = {
        contractorSlots: [2, 3],
        explicitPhones: [],
        includeOrders: true,
        hardDeleteOrders: true,
        dryRun: false,
    };

    for (const arg of argv) {
        if (arg === '--help' || arg === '-h') {
            printUsage();
            process.exit(0);
        } else if (arg.startsWith('--env=')) {
            opts.env = arg.slice('--env='.length).trim().toLowerCase();
        } else if (arg.startsWith('--contractors=')) {
            const raw = arg.slice('--contractors='.length).trim();
            if (!raw || raw === 'none') {
                opts.contractorSlots = [];
            } else {
                const parts = raw.split(',').map((s) => s.trim());
                const slots: Array<2 | 3> = [];
                for (const part of parts) {
                    const n = Number(part);
                    if (n !== 2 && n !== 3) {
                        console.error(
                            `[cleanup:data] ERROR: Invalid contractor slot "${part}". Only slots 2 and 3 (or "none") are allowed (slot 1 is protected).`
                        );
                        process.exit(1);
                    }
                    slots.push(n);
                }
                opts.contractorSlots = [...new Set(slots)];
            }
        } else if (arg.startsWith('--phone=')) {
            const phone = arg.slice('--phone='.length).trim();
            if (phone) {
                opts.explicitPhones.push(phone);
            }
        } else if (arg === '--no-orders') {
            opts.includeOrders = false;
        } else if (arg === '--soft-only') {
            opts.hardDeleteOrders = false;
        } else if (arg === '--dry-run') {
            opts.dryRun = true;
        } else {
            console.error(`[cleanup:data] ERROR: Unknown flag "${arg}". Refusing to run destructive cleanup.`);
            printUsage();
            process.exit(1);
        }
    }

    return opts;
}

async function discoverOrderIdsForContractor(
    authApi: ToworkAuthApi,
    shiftsApi: ShiftsApi,
    phone: string,
    otp?: string
): Promise<string[]> {
    if (!otp) return [];
    try {
        const { token } = await authApi.loginContractorWithOtp(phone, otp);
        const found = new Set<string>();
        // Query contractor's own shifts via GET /v1/orders/contractor/shifts/my/
        const env = getEnv();
        const res = await fetch(`${env.ADMIN_API_URL}/v1/orders/contractor/shifts/my/?limit=100`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(30_000),
        });
        if (!res.ok) return [];
        const raw = (await res.json()) as
            { results?: Array<{ order?: string | { id?: string } }> } | Array<{ order?: string | { id?: string } }>;
        const list = Array.isArray(raw) ? raw : (raw?.results ?? []);
        for (const item of list) {
            const orderId = typeof item.order === 'string' ? item.order : item.order?.id;
            if (orderId) {
                found.add(orderId);
            }
        }
        // Keep shiftsApi referenced for future shift-level teardown if needed
        void shiftsApi;
        return [...found];
    } catch {
        return [];
    }
}

async function main(): Promise<void> {
    const opts = parseArgs(process.argv.slice(2));

    if (!opts.env || !['dev', 'staging'].includes(opts.env)) {
        console.error(
            `[cleanup:data] ERROR: Valid --env=<dev|staging> is required (received: "${opts.env ?? ''}"). Production ("prod") is strictly blocked.`
        );
        printUsage();
        process.exit(1);
    }

    process.env.TEST_ENV = opts.env;
    const env = getEnv();

    if (!env.ADMIN_API_URL) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }

    console.log(`[cleanup:data] ENV=${env.TEST_ENV} | API=${env.ADMIN_API_URL}${opts.dryRun ? ' | DRY RUN' : ''}`);

    const authApi = new ToworkAuthApi(env.ADMIN_API_URL);
    const contractorsApi = new ContractorsApi(env.ADMIN_API_URL);
    const ordersApi = new OrdersApi(env.ADMIN_API_URL);
    const shiftsApi = new ShiftsApi(env.ADMIN_API_URL);

    const normalizePhone = (phone: string): string => phone.replace(/\D/g, '');
    const reservedPhoneDigits = env.DS_CONTRACTOR_PHONE ? normalizePhone(env.DS_CONTRACTOR_PHONE) : '';
    const ndPhoneDigits = env.DSB_CONTRACTOR_ND_PHONE ? normalizePhone(env.DSB_CONTRACTOR_ND_PHONE) : '';
    const isReservedPhone = (phone: string): boolean => {
        const normalized = normalizePhone(phone);
        return Boolean(
            (reservedPhoneDigits && normalized === reservedPhoneDigits) ||
            (ndPhoneDigits && normalized === ndPhoneDigits)
        );
    };

    // 1. Resolve target contractor phones (slot 2, slot 3, and any explicit --phone)
    const targets: Array<{ label: string; phone: string; otp?: string }> = [];
    for (const slot of opts.contractorSlots) {
        const phone = slot === 2 ? env.DS_CONTRACTOR_2_PHONE : env.DS_CONTRACTOR_1_PHONE;
        const otp = slot === 2 ? env.DS_CONTRACTOR_2_OTP : env.DS_CONTRACTOR_1_OTP;
        if (!phone) continue;
        if (isReservedPhone(phone)) {
            console.warn(
                `[cleanup:data] Skipping Contractor ${slot} (${phone}) — matches reserved DS_CONTRACTOR_PHONE.`
            );
            continue;
        }
        targets.push({ label: `Contractor ${slot}`, phone, otp });
    }
    for (const phone of opts.explicitPhones) {
        if (isReservedPhone(phone)) {
            console.warn(`[cleanup:data] Skipping DS_CONTRACTOR_PHONE (${phone}) — reserved prod-safe auth account.`);
            continue;
        }
        if (!targets.some((t) => normalizePhone(t.phone) === normalizePhone(phone))) {
            targets.push({ label: 'Explicit phone', phone });
        }
    }

    // 2. Discover existing contractors & their attached shift order IDs
    const existingTargets: Array<{ label: string; phone: string; contractorId: string; orderIds: string[] }> = [];
    for (const t of targets) {
        const search = await contractorsApi.findByPhone(t.phone);
        const match = search.results.find((c) => normalizePhone(c.phone ?? '') === normalizePhone(t.phone));
        if (!match) {
            console.log(`  [SKIP] ${t.label} (${t.phone}) — not found on ${env.TEST_ENV}`);
            continue;
        }
        const orderIds = opts.includeOrders
            ? await discoverOrderIdsForContractor(authApi, shiftsApi, t.phone, t.otp)
            : [];
        existingTargets.push({ label: t.label, phone: t.phone, contractorId: match.id, orderIds });
        console.log(`  [FOUND] ${t.label} (${t.phone}) -> id=${match.id} | linked shift orders=${orderIds.length}`);
    }

    // 3. Collect orders from 4 sources:
    //    (a) All active/non-archived orders of our HR test company via HR/CRM API
    //    (b) All orders (including soft-deleted/archived) of our test company in Django Admin
    //        (both by `client__id__exact` and `?q=AQATEST` across all pages)
    //    (c) Orders linked to target contractors' shifts
    //    (d) Locally tracked test orders for this env (split DS vs DSB)
    const useDjangoHardDelete = opts.hardDeleteOrders && DjangoAdminApi.isConfigured('ds');
    const djangoAdmin = useDjangoHardDelete ? new DjangoAdminApi({ product: 'ds' }) : null;
    const useDsbDjangoHardDelete = opts.hardDeleteOrders && DjangoAdminApi.isConfigured('dsb');
    const dsbDjangoAdmin = useDsbDjangoHardDelete ? new DjangoAdminApi({ product: 'dsb' }) : null;
    const orderIdSet = new Set<string>();
    const dsbOrderIdSet = new Set<string>();
    if (opts.includeOrders) {
        let testCompanyId = '';
        let testCompanyName = 'AQATEST';
        try {
            const companyOrders = await ordersApi.listActiveTestCompanyOrderIds();
            testCompanyId = companyOrders.companyId || '';
            testCompanyName = companyOrders.companyName || testCompanyName;
            console.log(
                `  [COMPANY API] "${companyOrders.companyName}" (${companyOrders.companyId}) -> active/pending orders=${companyOrders.orderIds.length}`
            );
            for (const oid of companyOrders.orderIds) {
                orderIdSet.add(oid);
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.warn(`  [WARN COMPANY API] Failed to query test company orders: ${msg}`);
        }

        if (djangoAdmin) {
            if (!/AQATEST/i.test(testCompanyName)) {
                console.warn(
                    `  [SAFETY SKIP DJANGO ADMIN] Refusing broad Django Admin search for non-test company "${testCompanyName}" (must match /AQATEST/i).`
                );
            } else {
                try {
                    const adminOrderIds = new Set<string>();
                    if (testCompanyId) {
                        for (const oid of await djangoAdmin.findOrderIdsByClientId(testCompanyId)) {
                            adminOrderIds.add(oid);
                        }
                    }
                    for (const oid of await djangoAdmin.findOrderIdsByQuery(testCompanyName)) {
                        adminOrderIds.add(oid);
                    }
                    console.log(
                        `  [DJANGO ADMIN DS] "${testCompanyName}" -> orders in DB (incl. soft-deleted)=${adminOrderIds.size}`
                    );
                    for (const oid of adminOrderIds) {
                        orderIdSet.add(oid);
                    }
                } catch (err) {
                    const msg = err instanceof Error ? err.message : String(err);
                    console.warn(`  [WARN DJANGO ADMIN DS] Failed to query orders: ${msg}`);
                }
            }
        }

        if (dsbDjangoAdmin) {
            try {
                const dsbAdminOrderIds = await dsbDjangoAdmin.findOrderIdsByQuery('AQATEST');
                console.log(
                    `  [DJANGO ADMIN DSB] "AQATEST" -> orders in DB (incl. soft-deleted)=${dsbAdminOrderIds.length}`
                );
                for (const oid of dsbAdminOrderIds) {
                    dsbOrderIdSet.add(oid);
                }
            } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                console.warn(`  [WARN DJANGO ADMIN DSB] Failed to query orders: ${msg}`);
            }
        }

        const trackedOrders = loadTrackedOrders().filter((o) => o.env === env.TEST_ENV);
        for (const o of trackedOrders) {
            if (/^DSB-/i.test(o.testId) && dsbDjangoAdmin) {
                dsbOrderIdSet.add(o.orderId);
            } else {
                orderIdSet.add(o.orderId);
            }
        }
        for (const c of existingTargets) {
            for (const oid of c.orderIds) {
                orderIdSet.add(oid);
            }
        }
    }
    const rawDsOrderIds = [...orderIdSet];
    const rawDsbOrderIds = [...dsbOrderIdSet];

    const dsbAuth = buildDsbAuthOverrides();
    const dsbOrdersApi = env.DSB_ADMIN_API_URL ? new OrdersApi(env.DSB_ADMIN_API_URL, undefined, dsbAuth) : ordersApi;
    const [dsNd, dsbNd] = await Promise.all([
        rawDsOrderIds.length > 0
            ? findProtectedNdOrderIds({
                  apiUrl: env.ADMIN_API_URL,
                  ordersApi,
                  candidateOrderIds: rawDsOrderIds,
              })
            : Promise.resolve({ protectedIds: new Set<string>() }),
        rawDsbOrderIds.length > 0
            ? findProtectedNdOrderIds({
                  apiUrl: env.DSB_ADMIN_API_URL ?? env.ADMIN_API_URL,
                  ordersApi: dsbOrdersApi,
                  candidateOrderIds: rawDsbOrderIds,
                  authOverrides: dsbAuth,
              })
            : Promise.resolve({ protectedIds: new Set<string>() }),
    ]);

    const allOrderIds = rawDsOrderIds.filter((oid) => {
        if (dsNd.protectedIds.has(oid)) {
            console.log(
                `  [PROTECTED ND] Skipping DS order ${oid} (linked to DSB_CONTRACTOR_ND_PHONE or [ND] marker).`
            );
            return false;
        }
        return true;
    });
    const allDsbOrderIds = rawDsbOrderIds.filter((oid) => {
        if (dsbNd.protectedIds.has(oid)) {
            console.log(
                `  [PROTECTED ND] Skipping DSB order ${oid} (linked to DSB_CONTRACTOR_ND_PHONE or [ND] marker).`
            );
            return false;
        }
        return true;
    });

    console.log(
        `[cleanup:data] Summary: ${existingTargets.length} contractor(s), ${allOrderIds.length} DS order(s) & ${allDsbOrderIds.length} DSB order(s) queued for cleanup on ${env.TEST_ENV} (mode=${djangoAdmin ? 'django-hard-delete' : 'crm-soft-delete'}).`
    );

    if (opts.dryRun) {
        for (const oid of allOrderIds) {
            console.log(`  [DRY-RUN DS ORDER] ${oid}`);
        }
        for (const oid of allDsbOrderIds) {
            console.log(`  [DRY-RUN DSB ORDER] ${oid}`);
        }
        return;
    }

    // 4. Clean up DS orders/shifts first (Django Admin hard-delete when configured, else CRM soft-delete; prune 404s)
    const cleanedOrderIds: string[] = [];
    const prunedStaleIds: string[] = [];
    for (const orderId of allOrderIds) {
        try {
            if (djangoAdmin) {
                const outcome = await djangoAdmin.hardDeleteOrder(orderId);
                if (outcome === 'hard_deleted') {
                    cleanedOrderIds.push(orderId);
                    console.log(`  [OK DS ORDER] ${orderId} -> hard_deleted (Django Admin)`);
                } else {
                    prunedStaleIds.push(orderId);
                    console.log(`  [PRUNED 404] ${orderId} (already absent in DS Django Admin)`);
                }
            } else {
                const action = await ordersApi.cleanupOrderAsCrm(orderId, { softOnly: !opts.hardDeleteOrders });
                cleanedOrderIds.push(orderId);
                console.log(`  [OK DS ORDER] ${orderId} -> ${action}`);
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (msg.includes('(404)')) {
                prunedStaleIds.push(orderId);
                console.log(`  [PRUNED 404] ${orderId} (already absent on ${env.TEST_ENV})`);
            } else {
                console.warn(`  [WARN DS ORDER] Failed to clean ${orderId}: ${msg}`);
            }
        }
    }

    // 4b. Clean up DSB orders (Django Admin hard-delete)
    if (dsbDjangoAdmin) {
        for (const orderId of allDsbOrderIds) {
            try {
                const outcome = await dsbDjangoAdmin.hardDeleteOrder(orderId);
                if (outcome === 'hard_deleted') {
                    cleanedOrderIds.push(orderId);
                    console.log(`  [OK DSB ORDER] ${orderId} -> hard_deleted (DSB Django Admin)`);
                } else {
                    prunedStaleIds.push(orderId);
                    console.log(`  [PRUNED 404] ${orderId} (already absent in DSB Django Admin)`);
                }
            } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                console.warn(`  [WARN DSB ORDER] Failed to clean ${orderId}: ${msg}`);
            }
        }
    }
    if (cleanedOrderIds.length > 0 || prunedStaleIds.length > 0) {
        removeTrackedOrders([...cleanedOrderIds, ...prunedStaleIds]);
    }

    // 5. Delete contractors via CRM API using the exact resolved contractorId
    let deletedContractors = 0;
    for (const c of existingTargets) {
        try {
            await contractorsApi.deleteContractor(c.contractorId);
            deletedContractors++;
            console.log(
                `  [OK CONTRACTOR] Deleted ${c.label} (***${c.phone.replace(/\D/g, '').slice(-4)}, id=${c.contractorId})`
            );
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.warn(`  [WARN CONTRACTOR] Failed to delete ${c.label} (id=${c.contractorId}): ${msg}`);
        }
    }

    const totalQueuedOrders = allOrderIds.length + allDsbOrderIds.length;
    console.log(
        `[cleanup:data] Done on ${env.TEST_ENV}: deleted ${deletedContractors}/${existingTargets.length} contractor(s), cleaned ${cleanedOrderIds.length}/${totalQueuedOrders} order(s), pruned ${prunedStaleIds.length} stale 404(s).`
    );
}

main().catch((err) => {
    console.error('[cleanup:data] Fatal error:', err);
    process.exit(1);
});
