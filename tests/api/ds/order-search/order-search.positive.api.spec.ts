import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { requireDefined, type CrmOrderDetail } from '@shared/api/common/schemas/order.schema.js';

function extractClientName(client: CrmOrderDetail['client']): string {
    if (!client || typeof client === 'string') return '';
    return (client.name ?? '').trim();
}

async function verifyOptionalAddressAndClientSearch(ordersApi: OrdersApi, candidate: CrmOrderDetail): Promise<void> {
    const addr = candidate.addresses?.find((a) => (a.street || a.city || '').trim().length >= 3);
    if (addr) {
        const addrQuery = (addr.street?.trim() || addr.city?.trim() || '').slice(0, 12);
        const byAddress = await ordersApi.listCrmOrders({ limit: 50, search: addrQuery });
        if (!byAddress.some((o) => o.id === candidate.id)) {
            throw new Error(`Searching by address "${addrQuery}" must find order ${candidate.id}`);
        }
    }

    const clientName = extractClientName(candidate.client);
    if (clientName.length >= 3) {
        const clientQuery = clientName.slice(0, 12);
        const byClient = await ordersApi.listCrmOrders({ limit: 50, search: clientQuery });
        if (!byClient.some((o) => o.id === candidate.id)) {
            throw new Error(`Searching by client name "${clientQuery}" must find order ${candidate.id}`);
        }
    }
}

async function verifySalesRoleSearchIfConfigured(email?: string, password?: string): Promise<void> {
    if (!email || !password) return;
    const salesOrdersApi = new OrdersApi(undefined, undefined, { agent: { email, password } });
    const salesBaseline = await salesOrdersApi.listCrmOrders({ limit: 10 });
    if (salesBaseline.length === 0) return;

    const target = salesBaseline[0];
    const query = target.name.trim().slice(0, 10);
    const salesSearch = await salesOrdersApi.listCrmOrders({ limit: 50, search: query });
    if (!salesSearch.some((o) => o.id === target.id)) {
        throw new Error(`Sales search by "${query}" must find order ${target.id}`);
    }
}

test.describe(
    'DS CRM Order Search API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23536 https://redmine.eco-n-tech.co.uk/issues/23538',
    {
        tag: [
            '@ds_crm_api', // product
            '@prod', // env
            '@prod_safe', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test(
            '[API-ORDERSEARCH-001] CRM Agent searches orders by title, address, and client company name',
            { tag: ['@smoke'] },
            async () => {
                const ordersApi = new OrdersApi();
                const baseline = await ordersApi.listCrmOrders({ limit: 50 });
                expect(baseline.length, 'Expected at least 1 CRM order on environment').toBeGreaterThan(0);

                const candidate = requireDefined(
                    baseline.find(
                        (o) =>
                            o.name.trim().length >= 3 &&
                            extractClientName(o.client).length >= 3 &&
                            Boolean(o.addresses?.some((a) => (a.street || a.city || '').trim().length >= 3))
                    ) ?? baseline[0],
                    'Expected at least 1 searchable CRM order'
                );

                const titleQuery = candidate.name.trim().slice(0, 12);
                const byTitle = await ordersApi.listCrmOrders({ limit: 50, search: titleQuery });
                expect(
                    byTitle.some((o) => o.id === candidate.id),
                    `Searching by title "${titleQuery}" must find order ${candidate.id}`
                ).toBe(true);

                await verifyOptionalAddressAndClientSearch(ordersApi, candidate);
            }
        );

        test('[API-ORDERSEARCH-002] Non-matching search returns empty list and Sales role can search when configured', async () => {
            const env = getEnv();
            const ordersApi = new OrdersApi();

            const emptyRes = await ordersApi.listCrmOrders({
                limit: 20,
                search: '__AQA_NO_SUCH_ORDER_99999__',
            });
            expect(emptyRes, 'Non-matching search must return 0 orders').toHaveLength(0);

            await verifySalesRoleSearchIfConfigured(env.CRM_SALES_EMAIL, env.CRM_SALES_PASSWORD);
        });
    }
);
