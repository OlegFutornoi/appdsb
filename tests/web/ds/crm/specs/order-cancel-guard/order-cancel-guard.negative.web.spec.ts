import { expect, test } from '@shared/fixtures/apiTest.js';
import { requireDsCrmWebEnv } from '@config/env.js';
import { OrdersApi } from '@shared/api/common/ordersApi.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import { CompanySecurityApi } from '@shared/api/ds/companySecurityApi.js';
import { ORDER_CANCEL_PINNED_HTTP_CODES } from '@shared/helpers/orderCancelGuardCases.js';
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
    `CRM Order Cancel & Worked-Shift Deletion Guard (Negative) — ${ISSUE_URL}`,
    {
        tag: [
            '@ds_crm', // product
            '@mutating', // safety
            '@regression', // level
            '@negative', // type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 180_000 });

        test('[CRM-ORDERCANCEL-001] Deleting protected agreed shift in CRM Web UI edit mode shows error (400) and preserves shift (V1)', async ({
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
            const { explicitSchedule, extraShifts } = buildNearNowOrderSchedule(2);
            const { orderId, shiftIds } = await createActiveOrderWithCleanup(ordersApi, cleanup, {
                categoryId: ctx.categoryId,
                categoryName: ctx.categoryName,
                street: uniqueStreet,
                testId: `CRM-ORDERCANCEL-001-${Date.now()}`,
                explicitSchedule,
                extraShifts,
            });
            const csAgreed = await seedContractorShiftStatus({
                shiftsApi,
                contractorToken: ctx.tokA,
                contractorId: ctx.idA,
                orderId,
                shiftId: shiftIds[0],
                targetStatus: 'agreed',
            });

            const detail = await ordersApi.getCrmOrderDetail(orderId);
            const crmPage = new ActiveOrdersPage(page, crmEnv.crmWebUrl);
            crmPage.startRuntimeGuard();
            try {
                await crmPage.loginAs(crmEnv.agentEmail, crmEnv.agentPassword);
                await crmPage.gotoActiveOrdersTabAndCapture();
                const captured = await crmPage.searchOrdersAndCapture(uniqueStreet);
                expect(captured.items.some((i) => i.id === orderId)).toBe(true);
                await crmPage.assertOrderHeaderVisible(detail.form_number);

                const outcome = await crmPage.attemptProtectedShiftRemovalInEditUi(orderId);
                expect(outcome.status).toBe(ORDER_CANCEL_PINNED_HTTP_CODES.patchProtectedShift);
                expect(outcome.errorVisible).toBe(true);
                expect((await shiftsApi.getHrShiftDetail(csAgreed)).status).toBe('agreed');
                crmPage.assertZeroRuntimeErrors({ allowedHttpStatuses: [400] });
            } finally {
                crmPage.stopRuntimeGuard();
            }
        });
    }
);
