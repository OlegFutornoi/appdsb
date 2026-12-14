import { expect, test } from '@shared/fixtures/apiTest.js';
import { requireDsCrmWebEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import {
    buildNearNowOrderSchedule,
    createActiveOrderWithCleanup,
    disableSecurityCheckTemporarily,
    ensureSingleContractorSession,
    seedContractorShiftStatus,
} from '@shared/helpers/orderCancelGuardSetup.js';
import { ActiveOrdersPage } from '@tests/web/ds/crm/pages/ActiveOrdersPage.js';

const ISSUE_URL = 'https://redmine.eco-n-tech.co.uk/issues/23615';

test.describe(
    `CRM Order Cancel & Live Shift Visibility (Positive) — ${ISSUE_URL}`,
    {
        tag: [
            '@ds_crm', // product
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 180_000 });

        test('[CRM-ORDERCANCEL-002] Cancelled order with live working shift remains visible and inspectable in CRM Web UI with zero runtime errors (B7)', async ({
            page,
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('ds-contractor-1');
            const crmEnv = requireDsCrmWebEnv();
            const ordersApi = new OrdersApi();
            const shiftsApi = new ShiftsApi();
            const securityApi = new CompanySecurityApi();

            const ctx = await ensureSingleContractorSession(cleanup);
            await disableSecurityCheckTemporarily(ordersApi, securityApi, cleanup);

            const uniqueStreet = `Хрещатик${Date.now() % 100000}`;
            const { explicitSchedule } = buildNearNowOrderSchedule(1);
            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                street: uniqueStreet,
                testId: `CRM-ORDERCANCEL-002-${Date.now()}`,
                explicitSchedule,
            });
            const csWorking = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'working',
            });

            const detail = await ordersApi.getCrmOrderDetail(orderId);
            expect(detail.status).toBe('active');
            expect((await shiftsApi.getHrShiftDetail(csWorking)).status).toBe('working');

            const crmPage = new ActiveOrdersPage(page, crmEnv.crmWebUrl);
            crmPage.startRuntimeGuard();
            try {
                await crmPage.loginAs(crmEnv.agentEmail, crmEnv.agentPassword);
                await crmPage.gotoActiveOrdersTabAndCapture();
                const captured = await crmPage.searchOrdersAndCapture(uniqueStreet);
                expect(captured.items.some((i) => i.id === orderId)).toBe(true);
                await crmPage.assertOrderHeaderVisible(detail.form_number);
                const cancelStatus = await crmPage.cancelSelectedOrderAndCapture(orderId);
                expect(cancelStatus).toBe(200);

                expect((await ordersApi.getCrmOrderDetail(orderId)).status).toBe('cancelled');
                expect((await shiftsApi.getHrShiftDetail(csWorking)).status).toBe('working');
                crmPage.assertZeroRuntimeErrors();
            } finally {
                crmPage.stopRuntimeGuard();
            }
        });
    }
);
