import { expect, test } from '@shared/fixtures/apiTest.js';
import { requireDsHrWebEnv } from '@config/env.js';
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
import { HrOrderCriteriaPage } from '@tests/web/ds/hr/pages/HrOrderCriteriaPage.js';

const ISSUE_URL = 'https://redmine.eco-n-tech.co.uk/issues/23615';

test.describe(
    `HR Web Cancelled Order & Live Shift Visibility — ${ISSUE_URL}`,
    {
        tag: [
            '@ds_hr', // product
            '@mutating', // safety
            '@regression', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test.describe.configure({ timeout: 180_000 });

        test('[HR-ORDERCANCEL-001] Cancelled order with live working shift remains accessible in HR Web UI with zero runtime errors (B7)', async ({
            page,
            cleanup,
            leaseSlot,
        }) => {
            await leaseSlot('ds-contractor-1');
            const hrEnv = requireDsHrWebEnv();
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
                testId: `HR-ORDERCANCEL-001-${Date.now()}`,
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
            await ordersApi.changeOrderStatusAsCrm(orderId, 'cancelled', true);
            expect((await shiftsApi.getHrShiftDetail(csWorking)).status).toBe('working');

            const hrPage = new HrOrderCriteriaPage(page, hrEnv.businessWebUrl);
            hrPage.startRuntimeGuard();
            try {
                await hrPage.loginWithPhoneOtp(hrEnv.hrPhone, hrEnv.hrOtp);
                await hrPage.openCancelledOrderAndVerifyWorkingShift({
                    formNumber: detail.form_number,
                    street: uniqueStreet,
                });
                hrPage.assertZeroRuntimeErrors();
            } finally {
                hrPage.stopRuntimeGuard();
            }
        });
    }
);
