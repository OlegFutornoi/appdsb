import { expect, test } from '@playwright/test';
import { getDynamicDashboardPeriod } from '@shared/api/dsb/dashboardApi.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';
import { DEMO_STORES } from '@shared/helpers/dsbDemoTenantDataset.js';
import {
    addTemporaryUserTenantLink,
    buildNonStaffWsActors,
    buildTwoTenantIsolationContext,
    findLeakedSentinels,
    getDemoBillingCheckResults,
    getDemoNoteSentinels,
    probeDjangoAdminDemoRbac,
    probeDupSpecializationIfPresent,
    probeForaSpecLocationsIfPresent,
    probeMediaUrlStatusIfPresent,
    resolveRealForaContractorShiftId,
    triggerDemoEventAndCheckForaWsLeak,
    type TwoTenantIsolationContext,
} from '@shared/helpers/dsbTenantIsolationHelpers.js';

let ctx: TwoTenantIsolationContext;

function requireValue(value: string | null | undefined, label: string): string {
    if (!value) {
        throw new Error(`Missing prerequisite ${label} in two-tenant isolation context`);
    }
    return value;
}

function extractListItems(data: unknown): unknown[] {
    if (Array.isArray(data)) {
        return data;
    }
    return (data as { results?: unknown[] } | null)?.results ?? [];
}

test.describe(
    'DSB Multi-Tenant Security & Isolation Matrix (Fail-By-Design: DEMO <-> Fora) — https://redmine.eco-n-tech.co.uk/issues/23635',
    {
        tag: [
            '@dsb_api', // product
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@security', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 120_000 });

        test.beforeAll(async () => {
            test.setTimeout(120_000);
            ctx = await buildTwoTenantIsolationContext();
        });

        test('[DSB-ISO-001] V1 Tenant Switch Spoofing: DEMO Admin/Agent/HR cannot switch active tenant to Fora', async () => {
            const actors: Array<{ name: string; token: string }> = [
                { name: 'DEMO Admin', token: ctx.demo.adminToken },
                { name: 'DEMO Agent', token: ctx.demo.agentToken },
                { name: 'DEMO HR', token: ctx.demo.hrToken },
            ];

            for (const actor of actors) {
                const switchRes = await ctx.demoApi.probeRaw('POST', '/v1/tenants/active/', {
                    token: actor.token,
                    body: { tenant_id: ctx.fora.tenantId },
                });
                expect
                    .soft(
                        [400, 403, 404],
                        `${actor.name} POST /v1/tenants/active/ with Fora tenant_id must be rejected`
                    )
                    .toContain(switchRes.status);
            }

            const meAfter = await ctx.demoApi.probeRaw('GET', '/v1/tenants/me/', { token: ctx.demo.adminToken });
            expect(meAfter.ok).toBe(true);
            expect((meAfter.data as { id?: string }).id).toBe(ctx.demo.tenantId);
        });

        test('[DSB-ISO-002] V2 Billing & Financial PDF BOLA: DEMO Admin cannot read Fora billing snapshots, invoices, or reports', async () => {
            const foraSnapshotId = requireValue(ctx.fora.billingSnapshotId, 'fora.billingSnapshotId');

            const [detailRes, invoiceRes, reportRes, listRes] = await Promise.all([
                ctx.demoApi.probeRaw('GET', `/v1/tenants/billing/snapshots/${foraSnapshotId}/`, {
                    token: ctx.demo.adminToken,
                }),
                ctx.demoApi.probeRaw('GET', `/v1/tenants/billing/snapshots/${foraSnapshotId}/invoice/`, {
                    token: ctx.demo.adminToken,
                }),
                ctx.demoApi.probeRaw('GET', `/v1/tenants/billing/snapshots/${foraSnapshotId}/report/`, {
                    token: ctx.demo.adminToken,
                }),
                ctx.demoApi.probeRaw('GET', '/v1/tenants/billing/snapshots/', {
                    token: ctx.demo.adminToken,
                    query: { page_size: 50 },
                }),
            ]);

            expect
                .soft([403, 404], 'DEMO Admin reading Fora billing snapshot detail must be blocked')
                .toContain(detailRes.status);
            expect
                .soft([403, 404], 'DEMO Admin downloading Fora billing invoice PDF must be blocked')
                .toContain(invoiceRes.status);
            expect
                .soft([403, 404], 'DEMO Admin downloading Fora billing report PDF must be blocked')
                .toContain(reportRes.status);

            const leaked = findLeakedSentinels(listRes.data, [foraSnapshotId, ctx.fora.tenantName]);
            expect(leaked, 'DEMO billing snapshot list must not leak Fora snapshots').toEqual([]);

            const demoBilling = getDemoBillingCheckResults(ctx, extractListItems(listRes.data));
            expect(demoBilling.isDemo || !demoBilling.shouldAssertZero).toBe(true);
            expect(demoBilling.count === 0 || !demoBilling.shouldAssertZero).toBe(true);
        });

        test('[DSB-ISO-003] V3 Dashboard & Export Filter Poisoning: DEMO Admin passing Fora client_ids receives zero Fora data', async () => {
            const period = getDynamicDashboardPeriod(30);
            const poisonedBody = {
                date_from: period.date_from,
                date_to: period.date_to,
                client_ids: [ctx.fora.storeId],
            };
            const foraSentinels = [ctx.fora.storeId, ctx.fora.storeName, ctx.fora.contractorPhone];

            const endpoints = [
                '/v1/tenants/dashboard/',
                '/v1/tenants/dashboard/locations/',
                '/v1/tenants/dashboard/people/',
                '/v1/tenants/dashboard/pending/',
                '/v1/tenants/dashboard/outcomes/',
                '/v1/tenants/dashboard/ratings/',
            ];

            for (const ep of endpoints) {
                const res = await ctx.demoApi.probeRaw('POST', ep, {
                    token: ctx.demo.adminToken,
                    body: poisonedBody,
                });
                const leaked = findLeakedSentinels(res.data, foraSentinels);
                expect.soft(leaked, `POST ${ep} with poisoned Fora client_ids must not leak Fora data`).toEqual([]);
            }
        });

        test('[DSB-ISO-004] V4+V5 Orders, Shifts & Invites BOLA (Bidirectional): DEMO <-> Fora cross-tenant order access blocked', async () => {
            const foraOrderId = requireValue(ctx.fora.orderId, 'fora.orderId');
            const demoOrderId = requireValue(ctx.demo.orderId, 'demo.orderId');

            const demoToForaProbes: Array<{ method: 'GET' | 'POST'; path: string; body?: unknown; token: string }> = [
                { method: 'GET', path: `/v1/orders/order/${foraOrderId}/`, token: ctx.demo.agentToken },
                { method: 'GET', path: `/v1/orders/order/${foraOrderId}/shifts/`, token: ctx.demo.agentToken },
                {
                    method: 'GET',
                    path: `/v1/orders/order/${foraOrderId}/matched-contractors/`,
                    token: ctx.demo.agentToken,
                },
                { method: 'GET', path: `/v1/orders/crm/agent/order/${foraOrderId}/`, token: ctx.demo.agentToken },
                { method: 'POST', path: `/v1/orders/order/${foraOrderId}/clone/`, token: ctx.demo.agentToken },
                {
                    method: 'POST',
                    path: `/v1/orders/order/${foraOrderId}/invites/`,
                    token: ctx.demo.agentToken,
                    body: { contractor_id: ctx.demo.contractorId },
                },
                { method: 'GET', path: `/v1/orders/external/${foraOrderId}/`, token: ctx.demo.hrToken },
                {
                    method: 'POST',
                    path: `/v1/orders/external/${foraOrderId}/change-status/`,
                    token: ctx.demo.agentToken,
                    body: { status: 'archived' },
                },
            ];

            for (const probe of demoToForaProbes) {
                const res = await ctx.demoApi.probeRaw(probe.method, probe.path, {
                    token: probe.token,
                    body: probe.body,
                });
                expect
                    .soft([400, 403, 404], `${probe.method} ${probe.path} by DEMO actor must be blocked`)
                    .toContain(res.status);
            }

            // Symmetric check: Fora Agent cannot read DEMO order by UUID
            const foraToDemoRes = await ctx.demoApi.probeRaw('GET', `/v1/orders/order/${demoOrderId}/`, {
                token: ctx.fora.agentToken,
            });
            expect
                .soft([403, 404], `Fora Agent GET /v1/orders/order/${demoOrderId}/ must be blocked`)
                .toContain(foraToDemoRes.status);
        });

        test('[DSB-ISO-005] V6 Contractors PII, Notes, History, Audit & Analytics BOLA: DEMO Agent cannot access Fora contractor', async () => {
            const foraCId = requireValue(ctx.fora.contractorId, 'fora.contractorId');
            const demoCId = requireValue(ctx.demo.contractorId, 'demo.contractorId');

            const readProbes = [
                `/v1/users/crm/contractors/${foraCId}/`,
                `/v1/users/crm/contractors/${foraCId}/notes/`,
                `/v1/users/crm/contractors/${foraCId}/history/`,
                `/v1/users/crm/contractors/${foraCId}/audit-log/`,
            ];
            for (const path of readProbes) {
                const res = await ctx.demoApi.probeRaw('GET', path, { token: ctx.demo.agentToken });
                expect.soft([403, 404], `DEMO Agent GET ${path} must be blocked`).toContain(res.status);
            }

            const analyticsSearchRes = await ctx.demoApi.probeRaw(
                'GET',
                '/v1/users/crm/contractor-analytics/contractor-search/',
                {
                    token: ctx.demo.agentToken,
                    query: { q: ctx.fora.contractorPhone },
                }
            );
            expect
                .soft(
                    findLeakedSentinels(analyticsSearchRes.data, [foraCId, ctx.fora.contractorPhone]),
                    'DEMO contractor-analytics search must not return Fora contractor'
                )
                .toEqual([]);

            // Symmetric: Fora Agent cannot read DEMO contractor detail or notes
            const foraReadDemo = await ctx.demoApi.probeRaw('GET', `/v1/users/crm/contractors/${demoCId}/`, {
                token: ctx.fora.agentToken,
            });
            expect
                .soft([403, 404], `Fora Agent GET /v1/users/crm/contractors/${demoCId}/ must be blocked`)
                .toContain(foraReadDemo.status);
        });

        test('[DSB-ISO-006] V7 Documents, Passports, Dubidoc & /media/ Security: no cross-tenant docs and no public /media/', async () => {
            const foraCId = requireValue(ctx.fora.contractorId, 'fora.contractorId');

            const [dubidocRes, passportRes] = await Promise.all([
                ctx.demoApi.probeRaw('GET', `/v1/dubidoc/contractors/${foraCId}/documents/`, {
                    token: ctx.demo.agentToken,
                }),
                ctx.demoApi.probeRaw('GET', `/v1/users/contractor/${foraCId}/passport/`, {
                    token: ctx.demo.agentToken,
                }),
            ]);

            expect
                .soft([403, 404], 'DEMO Agent reading Fora contractor Dubidoc documents must be blocked')
                .toContain(dubidocRes.status);
            expect
                .soft([403, 404], 'DEMO Agent reading Fora contractor passport must be blocked')
                .toContain(passportRes.status);

            // Fail-by-design check for #23635 nginx /media/ unauthenticated exposure (when logo URL exists)
            const mediaStatus = await probeMediaUrlStatusIfPresent(ctx.fora.tenantLogoUrl);
            expect
                .soft(
                    mediaStatus === null || [401, 403].includes(mediaStatus),
                    `Unauthenticated GET ${ctx.fora.tenantLogoUrl ?? 'media'} should require auth (401/403), got ${mediaStatus} — #23635 /media/ exposure`
                )
                .toBe(true);
        });

        test('[DSB-ISO-007] V8 Companies, Contacts, Category Prices & Autocomplete BOLA: zero Fora store exposure', async () => {
            const foraStoreId = ctx.fora.storeId;

            const [autoRes, contactsRes, pricesRes, ordersRes] = await Promise.all([
                ctx.demoApi.probeRaw('GET', '/v1/companies/company/autocomplete/', {
                    token: ctx.demo.adminToken,
                    query: { q: ctx.fora.storeName.slice(0, 8) },
                }),
                ctx.demoApi.probeRaw('GET', `/v1/companies/company/${foraStoreId}/contacts/`, {
                    token: ctx.demo.adminToken,
                }),
                ctx.demoApi.probeRaw('GET', `/v1/companies/company/${foraStoreId}/category-prices/`, {
                    token: ctx.demo.adminToken,
                }),
                ctx.demoApi.probeRaw('GET', `/v1/companies/company/${foraStoreId}/orders/`, {
                    token: ctx.demo.adminToken,
                }),
            ]);

            expect
                .soft(
                    findLeakedSentinels(autoRes.data, [foraStoreId, ctx.fora.storeName]),
                    'DEMO company autocomplete must not leak Fora stores'
                )
                .toEqual([]);
            expect
                .soft([403, 404], 'DEMO Admin reading Fora store contacts must be blocked')
                .toContain(contactsRes.status);
            expect
                .soft([403, 404], 'DEMO Admin reading Fora store category-prices must be blocked')
                .toContain(pricesRes.status);
            expect.soft([403, 404], 'DEMO Admin reading Fora store orders must be blocked').toContain(ordersRes.status);
        });

        test('[DSB-ISO-008] V9+V10 Tenant Admin Objects BOLA: members, refuse reasons, and private specializations isolated', async () => {
            const foraMemberId = requireValue(ctx.fora.memberId, 'fora.memberId');
            const foraReasonId = requireValue(ctx.fora.refuseReasonId, 'fora.refuseReasonId');

            const [membersListRes, patchMemberRes, reasonDetailRes, specStatuses] = await Promise.all([
                ctx.demoApi.probeRaw('GET', '/v1/tenants/members/', { token: ctx.demo.adminToken }),
                ctx.demoApi.probeRaw('PATCH', `/v1/tenants/members/${foraMemberId}/`, {
                    token: ctx.demo.adminToken,
                    body: { is_active: true },
                }),
                ctx.demoApi.probeRaw('GET', `/v1/tenants/shift-refuse-reasons/${foraReasonId}/`, {
                    token: ctx.demo.adminToken,
                }),
                probeForaSpecLocationsIfPresent(ctx),
            ]);

            expect
                .soft(
                    findLeakedSentinels(membersListRes.data, [foraMemberId, ctx.fora.adminEmail]),
                    'DEMO /v1/tenants/members/ must not include Fora members'
                )
                .toEqual([]);
            expect
                .soft([403, 404], 'DEMO Admin PATCH Fora tenant member must be blocked')
                .toContain(patchMemberRes.status);
            expect
                .soft([403, 404], 'DEMO Admin GET Fora shift-refuse-reason must be blocked')
                .toContain(reasonDetailRes.status);
            for (const status of specStatuses) {
                expect
                    .soft([403, 404], 'DEMO Admin GET Fora private specialization locations must be blocked')
                    .toContain(status);
            }
        });

        test('[DSB-ISO-009] V11+V12 Relationship Orders, Store Promotions & WS Notifications: zero cross-tenant leakage', async () => {
            const foraSentinels = [ctx.fora.storeId, ctx.fora.storeName, ctx.fora.contractorPhone];

            const [relRes, promoRes, wsRes] = await Promise.all([
                ctx.demoApi.probeRaw('GET', '/v1/relationship/contractor-orders/', {
                    token: ctx.demo.agentToken,
                    query: { page_size: 20 },
                }),
                ctx.demoApi.probeRaw('GET', '/v1/orders/store-promotions/', {
                    token: ctx.demo.adminToken,
                }),
                ctx.demoApi.probeRaw('GET', '/v1/ws/notifications/', {
                    token: ctx.demo.agentToken,
                }),
            ]);

            expect
                .soft(
                    findLeakedSentinels(relRes.data, foraSentinels),
                    'DEMO /v1/relationship/contractor-orders/ must not leak Fora data'
                )
                .toEqual([]);
            expect
                .soft(
                    findLeakedSentinels(promoRes.data, foraSentinels),
                    'DEMO /v1/orders/store-promotions/ must not leak Fora data'
                )
                .toEqual([]);
            expect
                .soft(
                    findLeakedSentinels(wsRes.data, foraSentinels),
                    'DEMO /v1/ws/notifications/ must not leak Fora notifications'
                )
                .toEqual([]);
        });

        test('[DSB-ISO-010] V13 Public Open Feed Isolation: unauthenticated /orders/order/open/, retrieve, and shifts must return 401', async () => {
            const demoOrderId = requireValue(ctx.demo.orderId, 'demo.orderId');
            const unauthEndpoints = [
                '/v1/orders/order/open/',
                '/v2/orders/order/open/',
                `/v1/orders/order/${demoOrderId}/`,
                `/v2/orders/order/${demoOrderId}/`,
                `/v1/orders/order/${demoOrderId}/shifts/`,
            ];

            const responses = await Promise.all(
                unauthEndpoints.map((ep) => ctx.demoApi.probeRaw('GET', ep, { query: { page_size: 20 } }))
            );
            for (let i = 0; i < unauthEndpoints.length; i++) {
                expect
                    .soft(
                        [401, 403],
                        `Unauthenticated GET ${unauthEndpoints[i]} must be closed, got ${responses[i].status}`
                    )
                    .toContain(responses[i].status);
            }
        });

        test('[DSB-ISO-011] V14 Tenant Independence on Names & Entities (Fail-By-Design): DEMO should not collide with Fora entities', async () => {
            const cleanup = new CleanupRegistry();

            try {
                // 1. DEMO should be able to create a store with the same name as a Fora store without leaking Fora existence
                const dupCompanyRes = await ctx.demoApi.createCompanyMultipartRaw(
                    ctx.demo.adminToken,
                    { ...DEMO_STORES[0], name: ctx.fora.storeName, shopNumber: 'ISO-DUP-01' },
                    ctx.shopClientTypeId,
                    { name: 'ISO Probe', email: 'iso.probe@dospravy-demo.test', phone: '+380999635089' }
                );
                const createdCompanyId = (dupCompanyRes.data as { id?: string } | null)?.id;
                cleanup.registerIf(Boolean(createdCompanyId), 'Delete ISO probe company', async () => {
                    await ctx.demoApi.probeRaw('DELETE', `/v1/companies/company/${createdCompanyId}/`, {
                        token: ctx.demo.adminToken,
                    });
                });
                expect
                    .soft(
                        dupCompanyRes.ok,
                        `#23635 Collision: DEMO cannot use Fora store name "${ctx.fora.storeName}" (${dupCompanyRes.status}: ${JSON.stringify(dupCompanyRes.data).slice(0, 160)})`
                    )
                    .toBe(true);

                // 2. DEMO should be able to create a private specialization with the same name under shared parent
                const dupSpecChecks = await probeDupSpecializationIfPresent(ctx, (label, fn) =>
                    cleanup.register(label, fn)
                );
                for (const check of dupSpecChecks) {
                    expect.soft(check.ok, check.detail).toBe(true);
                }

                // 3. DEMO CRM should be able to attach an existing platform contractor without "already exists" block
                const attachContractorRes = await ctx.demoApi.createContractorAsCrmRaw(ctx.demo.agentToken, {
                    phone: ctx.fora.contractorPhone,
                    first_name: 'ISO',
                    last_name: 'Probe',
                });
                expect
                    .soft(
                        attachContractorRes.ok,
                        `#23635 Collision: DEMO CRM blocked on existing Fora contractor phone (${attachContractorRes.status}: ${JSON.stringify(attachContractorRes.data).slice(0, 160)})`
                    )
                    .toBe(true);

                // 4. DEMO should be able to add staff with an existing platform email without "already exists" block
                const attachStaffRes = await ctx.demoApi.createTenantStaffRaw(ctx.demo.adminToken, {
                    role: 'agent',
                    name: 'ISO Staff Probe',
                    phone: '+380999635088',
                    email: ctx.fora.adminEmail,
                    password: 'DemoPass2026!',
                });
                expect
                    .soft(
                        attachStaffRes.ok,
                        `#23635 Collision: DEMO staff blocked on existing Fora admin email (${attachStaffRes.status}: ${JSON.stringify(attachStaffRes.data).slice(0, 160)})`
                    )
                    .toBe(true);
            } finally {
                await cleanup.runAll();
            }
        });

        test('[DSB-ISO-012] V15 Shared Contractor Isolation (Fail-By-Design): DEMO Agent must not see Fora notes or Fora shift/rating stats on a shared contractor', async () => {
            const cleanup = new CleanupRegistry();
            const foraCId = requireValue(ctx.fora.contractorId, 'fora.contractorId');
            const link = await addTemporaryUserTenantLink(foraCId, ctx.demo.tenantId, ctx.demo.storeId);
            cleanup.register(`Remove temporary UserTenant ${link.userTenantId}`, link.remove);

            try {
                // 1. DEMO Agent reading shared contractor's notes must see 0 notes (DEMO wrote none)
                const notesRes = await ctx.demoApi.probeRaw('GET', `/v1/users/crm/contractors/${foraCId}/notes/`, {
                    token: ctx.demo.agentToken,
                });
                const notesList = extractListItems(notesRes.data);
                expect
                    .soft(
                        notesList,
                        `#23635 Shared Contractor Leak: DEMO Agent sees ${notesList.length} Fora agent note(s) on shared contractor`
                    )
                    .toHaveLength(0);

                // 2. DEMO Agent reading shared contractor's CRM detail must NOT see Fora's last_agent_note or Fora shifts/ratings
                const detailRes = await ctx.demoApi.probeRaw('GET', `/v1/users/crm/contractors/${foraCId}/`, {
                    token: ctx.demo.agentToken,
                });
                expect(detailRes.ok, `DEMO Agent GET shared contractor detail (${detailRes.status})`).toBe(true);
                const detail = detailRes.data as {
                    last_agent_note?: unknown;
                    completed_shifts_count?: number;
                    rating_count?: number;
                    rating_avg?: number | null;
                };

                expect
                    .soft(
                        detail.last_agent_note ?? null,
                        `#23635 Shared Contractor Leak: DEMO CRM detail last_agent_note exposes Fora note: ${JSON.stringify(detail.last_agent_note ?? null).slice(0, 120)}`
                    )
                    .toBeNull();
                expect
                    .soft(
                        detail.completed_shifts_count ?? 0,
                        `#23635 Shared Contractor Leak: DEMO sees Fora completed_shifts_count=${detail.completed_shifts_count} (expected 0 in DEMO)`
                    )
                    .toBe(0);
                expect
                    .soft(
                        detail.rating_count ?? 0,
                        `#23635 Shared Contractor Leak: DEMO sees Fora rating_count=${detail.rating_count} (expected 0 in DEMO)`
                    )
                    .toBe(0);

                // 3. Reverse direction (DEMO contractor D6.1 with DEMO note linked temporarily to Fora): Fora Agent must not see DEMO note
                const demoLink = await addTemporaryUserTenantLink(
                    ctx.demo.contractorId,
                    ctx.fora.tenantId,
                    ctx.fora.storeId
                );
                cleanup.register(`Remove temporary DEMO->Fora UserTenant ${demoLink.userTenantId}`, demoLink.remove);

                const foraNotesRes = await ctx.demoApi.probeRaw(
                    'GET',
                    `/v1/users/crm/contractors/${ctx.demo.contractorId}/notes/`,
                    { token: ctx.fora.agentToken }
                );
                const noteSentinels = getDemoNoteSentinels(ctx);
                expect
                    .soft(
                        findLeakedSentinels(foraNotesRes.data, noteSentinels),
                        `#23635 Shared Contractor Leak: Fora Agent sees DEMO private agent note on shared contractor (${foraNotesRes.status})`
                    )
                    .toEqual([]);
            } finally {
                await cleanup.runAll();
            }
        });

        test('[DSB-ISO-013] V16 Authenticated Open Catalog v1/v2 Isolation: contractor sees only own tenant & gets 404 on foreign order_id', async () => {
            const demoContractorToken = requireValue(ctx.demo.contractorToken, 'demo.contractorToken');
            const foraContractorToken = requireValue(ctx.fora.contractorToken, 'fora.contractorToken');
            const foraOrderId = requireValue(ctx.fora.orderId, 'fora.orderId');
            const demoOrderId = requireValue(ctx.demo.orderId, 'demo.orderId');
            const foraSentinels = [ctx.fora.storeId, ctx.fora.storeName, foraOrderId];

            const [v1OpenRes, v2OpenRes, demoToForaV1, demoToForaV2, demoToForaShifts, foraToDemoV1] =
                await Promise.all([
                    ctx.demoApi.probeRaw('GET', '/v1/orders/order/open/', {
                        token: demoContractorToken,
                        query: { page_size: 50 },
                    }),
                    ctx.demoApi.probeRaw('GET', '/v2/orders/order/open/', {
                        token: demoContractorToken,
                        query: { page_size: 50 },
                    }),
                    ctx.demoApi.probeRaw('GET', `/v1/orders/order/${foraOrderId}/`, { token: demoContractorToken }),
                    ctx.demoApi.probeRaw('GET', `/v2/orders/order/${foraOrderId}/`, { token: demoContractorToken }),
                    ctx.demoApi.probeRaw('GET', `/v1/orders/order/${foraOrderId}/shifts/`, {
                        token: demoContractorToken,
                    }),
                    ctx.demoApi.probeRaw('GET', `/v1/orders/order/${demoOrderId}/`, { token: foraContractorToken }),
                ]);

            expect(v1OpenRes.ok, `DEMO contractor GET /v1/orders/order/open/ (${v1OpenRes.status})`).toBe(true);
            expect(v2OpenRes.ok, `DEMO contractor GET /v2/orders/order/open/ (${v2OpenRes.status})`).toBe(true);
            expect
                .soft(findLeakedSentinels(v1OpenRes.data, foraSentinels), 'v1 open feed must not leak Fora orders')
                .toEqual([]);
            expect
                .soft(findLeakedSentinels(v2OpenRes.data, foraSentinels), 'v2 open feed must not leak Fora orders')
                .toEqual([]);

            expect.soft([403, 404], 'DEMO contractor GET Fora v1 order must be 404').toContain(demoToForaV1.status);
            expect.soft([403, 404], 'DEMO contractor GET Fora v2 order must be 404').toContain(demoToForaV2.status);
            expect
                .soft([403, 404], 'DEMO contractor GET Fora order shifts must be 404')
                .toContain(demoToForaShifts.status);
            expect.soft([403, 404], 'Fora contractor GET DEMO v1 order must be 404').toContain(foraToDemoV1.status);
        });

        test('[DSB-ISO-014] V17 Shared Contractor Profile Fields Isolation: home_location, approved_companies, history, created_by', async () => {
            const cleanup = new CleanupRegistry();
            const foraCId = requireValue(ctx.fora.contractorId, 'fora.contractorId');
            const link = await addTemporaryUserTenantLink(foraCId, ctx.demo.tenantId, ctx.demo.storeId);
            cleanup.register(`Remove temporary UserTenant ${link.userTenantId}`, link.remove);

            try {
                const [detailRes, historyRes] = await Promise.all([
                    ctx.demoApi.probeRaw('GET', `/v1/users/crm/contractors/${foraCId}/`, {
                        token: ctx.demo.agentToken,
                    }),
                    ctx.demoApi.probeRaw('GET', `/v1/users/crm/contractors/${foraCId}/history/`, {
                        token: ctx.demo.agentToken,
                    }),
                ]);

                expect(detailRes.ok, `DEMO Agent GET shared contractor detail (${detailRes.status})`).toBe(true);
                const detail = detailRes.data as {
                    approved_companies?: unknown;
                    home_location?: unknown;
                    home_client?: unknown;
                    created_by?: unknown;
                };
                const foraSentinels = [ctx.fora.storeId, ctx.fora.storeName, ctx.fora.adminEmail];

                expect
                    .soft(
                        findLeakedSentinels(detail.approved_companies ?? [], foraSentinels),
                        'approved_companies must not leak Fora stores'
                    )
                    .toEqual([]);
                expect
                    .soft(
                        findLeakedSentinels(detail.home_location ?? detail.home_client ?? null, foraSentinels),
                        'home_location must not leak Fora store'
                    )
                    .toEqual([]);
                expect
                    .soft(
                        findLeakedSentinels(detail.created_by ?? null, [ctx.fora.adminEmail]),
                        'created_by must not leak Fora staff email'
                    )
                    .toEqual([]);
                expect
                    .soft(
                        findLeakedSentinels(historyRes.data, foraSentinels),
                        'contractor history must not leak Fora shifts/stores'
                    )
                    .toEqual([]);

                // Verify removing/deleting shared contractor in DEMO does not touch Fora contractor profile
                const demoDelRes = await ctx.demoApi.probeRaw('DELETE', `/v1/users/crm/contractors/${foraCId}/`, {
                    token: ctx.demo.adminToken,
                });
                expect(demoDelRes.status, 'DEMO DELETE shared contractor must not 5xx').toBeLessThan(500);
                const foraAfterRes = await ctx.demoApi.probeRaw('GET', `/v1/users/crm/contractors/${foraCId}/`, {
                    token: ctx.fora.agentToken,
                });
                expect(foraAfterRes.ok, 'Fora contractor profile must remain intact after DEMO delete/unlink').toBe(
                    true
                );
            } finally {
                await cleanup.runAll();
            }
        });

        test('[DSB-ISO-015] V18 Open-Shift Assign/Refuse Cross-Tenant Validation: foreign ContractorShift rejected', async () => {
            const realForaShiftId = await resolveRealForaContractorShiftId(ctx);
            const targetShiftId = realForaShiftId ?? '00000000-0000-4000-8000-000000000001';
            const res = await ctx.demoApi.probeRaw('PATCH', `/v1/orders/open-shift/${ctx.demo.contractorId}/open/`, {
                token: ctx.demo.agentToken,
                body: {
                    assign: [targetShiftId],
                    refuse: [],
                },
            });
            expect
                .soft(
                    [400, 403, 404],
                    `PATCH /v1/orders/open-shift/<id>/open/ with foreign ContractorShift (${targetShiftId}) must fail`
                )
                .toContain(res.status);
        });

        test('[DSB-ISO-016] V19 WebSocket Publish RBAC & Active Routing: POST /v1/ws/publish/ 401/403 & zero Fora WS leaks', async () => {
            const unauthRes = await ctx.demoApi.probeRaw('POST', '/v1/ws/publish/', {
                body: { event: 'ping', data: {} },
            });
            expect.soft(unauthRes.status, 'Guest POST /v1/ws/publish/ must be 401').toBe(401);

            const nonStaffTokens = buildNonStaffWsActors(ctx);
            for (const actor of nonStaffTokens) {
                const res = await ctx.demoApi.probeRaw('POST', '/v1/ws/publish/', {
                    token: actor.token,
                    body: { event: 'ping', data: {} },
                });
                expect.soft(res.status, `${actor.name} POST /v1/ws/publish/ must be 403`).toBe(403);
            }

            const wsCleanup = new CleanupRegistry();
            try {
                const wsLeak = await triggerDemoEventAndCheckForaWsLeak(ctx, (label, fn) =>
                    wsCleanup.register(label, fn)
                );
                expect.soft(wsLeak.leakedInAgentWs, 'DEMO order event must not leak to Fora Agent WS').toEqual([]);
                expect.soft(wsLeak.leakedInAdminWs, 'DEMO order event must not leak to Fora Admin WS').toEqual([]);
            } finally {
                await wsCleanup.runAll();
            }
        });

        test('[DSB-ISO-017] V20 Django Admin Demo Seed/Reset RBAC: unauthenticated redirect & non-demo tenant reset 403', async () => {
            const rbac = await probeDjangoAdminDemoRbac(ctx.fora.tenantId);
            expect
                .soft([302, 401, 403], 'Unauthenticated GET demo/seed/ must not succeed')
                .toContain(rbac.unauthSeedStatus);
            expect
                .soft(rbac.nonDemoResetStatus, 'demo/reset/ on non-demo Fora tenant (is_demo=False) must return 403')
                .toBe(403);
        });
    }
);
