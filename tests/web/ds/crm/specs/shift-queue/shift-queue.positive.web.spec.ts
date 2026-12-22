import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@shared/fixtures/apiTest.js';
import { requireDsCrmWebEnv } from '@config/env.js';
import { ShiftsApi } from '@shared/api/common/shiftsApi.js';
import {
    ensureDualCrmQueueActors,
    seedCoreCrmShiftQueueDataset,
    seedEmptyOverlapOrderDataset,
} from '@shared/helpers/crmShiftQueueSetup.js';
import { getKyivDateOffset } from '@shared/helpers/feedCalendarCases.js';
import { CrmShiftQueuePage } from '@tests/web/ds/crm/pages/CrmShiftQueuePage.js';

test.describe(
    'DS CRM Shift Queue Demo E2E (Web UI) — https://redmine.eco-n-tech.co.uk/issues/23595',
    {
        tag: [
            '@ds_crm', // product
            '@mutating', // safety
            '@smoke', // level
            '@positive', // type
            '@orders', // feature
        ],
    },
    () => {
        test('[CRM-QUEUE-001] Demo E2E: API seed first -> open browser & record -> disabled tab (D3) -> active 2/4 shifts (D2) -> full guard (1/1) -> overlap (0/1) -> confirm A -> refuse B', async ({
            browser,
            cleanup,
            leaseSlot,
        }) => {
            test.setTimeout(180_000);
            await leaseSlot('ds-contractor-1');
            await leaseSlot('ds-contractor-2');
            const crmEnv = requireDsCrmWebEnv();
            const shiftsApi = new ShiftsApi(crmEnv.apiUrl);

            // Seed ALL test data on a clean future window BEFORE opening browser or starting video recording.
            const actors = await ensureDualCrmQueueActors(cleanup);
            const dayOffset = 28;
            const day2Str = getKyivDateOffset(dayOffset + 1);
            const d3 = await seedEmptyOverlapOrderDataset({
                testId: 'DEMO-001',
                cleanup,
                day2Str,
                actorB: actors.actorB,
                categoryId: actors.categoryId,
                categoryName: actors.categoryName,
            });
            const d2 = await seedCoreCrmShiftQueueDataset({
                testId: 'DEMO-001',
                cleanup,
                dayOffset,
                actors,
            });

            const videoDir = path.resolve(process.cwd(), 'TaskVideo/23595');
            fs.mkdirSync(videoDir, { recursive: true });
            const context = await browser.newContext({
                viewport: { width: 1440, height: 900 },
                recordVideo: { dir: videoDir, size: { width: 1440, height: 900 } },
            });
            const page = await context.newPage();
            const queuePage = new CrmShiftQueuePage(page, crmEnv.crmWebUrl);
            queuePage.startRuntimeGuard();
            try {
                await test.step('1. Логін у CRM та перевірка неактивної вкладки на ордері без черги (D3)', async () => {
                    await queuePage.loginAs(crmEnv.agentEmail, crmEnv.agentPassword);
                    await queuePage.gotoOrdersList();
                    await queuePage.selectOrderByName(d3.orderName, d3.orderId);
                    await queuePage.assertQueueTabDisabled();
                });

                await test.step('2. Відкриття ордера з чергою (D2): показуються лише 2 із 4 змін (1/1 та 0/1)', async () => {
                    await queuePage.selectOrderByName(d2.orderName, d2.orderId);
                    await queuePage.openQueueTab();
                    await queuePage.assertVisibleShiftCount(2);
                });

                await test.step('3. Заповнена зміна (1/1): бейдж «Підтверджено» + заблокована кнопка «Підтвердити»', async () => {
                    await queuePage.selectShiftCard(d2.orderId, d2.fullQueueShiftId, /1\/1/);
                    await queuePage.assertConfirmedBadgeCount(1);
                    await queuePage.clickCandidateByIndex(1);
                    await queuePage.assertFullShiftGuard();
                });

                await test.step('4. Відкрита зміна (0/1): FIFO черга (A без перетину, B з трикутником перетину) та підтвердження A', async () => {
                    await queuePage.selectShiftCard(d2.orderId, d2.openQueueShiftId, /0\/1/);
                    await queuePage.assertConfirmedBadgeCount(0);
                    await queuePage.assertNoOverlapIconOnCandidate(0);
                    await queuePage.assertOverlapIconOnCandidate(1);
                    await queuePage.clickCandidateByIndex(0);
                    await queuePage.approveSelectedCandidate(d2.actorA.contractorId);
                    await queuePage.assertConfirmedBadgeCount(1);
                    expect((await shiftsApi.getContractorShiftDetail(d2.actorA.token, d2.csAOpenId)).status).toBe(
                        'assigned'
                    );
                });

                await test.step('5. Відмова кандидату B на заповненій зміні (09:00–13:00): зміна зникає з черги', async () => {
                    await queuePage.selectShiftCard(d2.orderId, d2.fullQueueShiftId, /09:00/);
                    await queuePage.clickCandidateByIndex(1);
                    await queuePage.refuseSelectedCandidate(d2.actorB.contractorId);
                    await queuePage.assertVisibleShiftCount(1);
                    expect((await shiftsApi.getContractorShiftDetail(d2.actorB.token, d2.csBFullId)).status).toBe(
                        'refused'
                    );
                });

                queuePage.assertZeroRuntimeErrors();
            } finally {
                queuePage.stopRuntimeGuard();
                await queuePage.finalizeDemoVideo(context, videoDir, 'crm-queue-demo.webm');
            }
        });
    }
);
