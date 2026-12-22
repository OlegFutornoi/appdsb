import { expect, test } from '@shared/fixtures/apiTest.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';
import {
    INVALID_DEVICE_UID_PAYLOAD_CASES,
    ORDER_INVITE_INVALID_UUID_CASES,
} from '@tests/api/ds/order-invite-push/support/orderInvitePushCases.js';
import {
    initOrderInvitePushContext,
    registerSafetyNetDeviceUidCleanup,
    seedActiveOrderForInvitePush,
} from '@tests/api/ds/order-invite-push/support/orderInvitePushSetup.js';

test.describe('DS Order Invite Push Dispatch API (Negative & Security) — https://redmine.eco-n-tech.co.uk/issues/23678', () => {
    test.describe.configure({ mode: 'serial' });

    test(
        '[API-INVPUSH-003] Auth 401, Contractor BFLA 403, invalid/nil UUIDs, duplicate invite guard, and invalid device_uid payloads return 4xx without 500 or stack leaks',
        {
            tag: ['@ds_api', '@mutating', '@regression', '@negative', '@boundary', '@security', '@orders'],
        },
        async ({ cleanup, leaseSlot }) => {
            test.setTimeout(90_000);
            await leaseSlot('ds-contractor-1');
            const ctx = await initOrderInvitePushContext(cleanup, 1);

            const seeded = await seedActiveOrderForInvitePush({
                ctx,
                cleanup,
                testId: 'API-INVPUSH-003',
                isOpen: false,
                daysAhead: 4,
            });

            // 1. Unauthenticated 401 on invite trigger
            const unauthRes = await ctx.invitesApi.probeRaw(`/v1/orders/order/${seeded.orderId}/invites/`, {
                method: 'POST',
                role: 'none',
                body: { contractor_id: ctx.contractorId },
            });
            expect(unauthRes.status).toBe(401);
            assertNoServerInfoLeak(JSON.stringify(unauthRes.data));

            // 2. Contractor BFLA 403 on CRM invite trigger
            const bflaRes = await ctx.invitesApi.probeRaw(`/v1/orders/order/${seeded.orderId}/invites/`, {
                method: 'POST',
                token: ctx.contractorToken,
                body: { contractor_id: ctx.contractorId },
            });
            expect(bflaRes.status).toBe(403);
            assertNoServerInfoLeak(JSON.stringify(bflaRes.data));

            // 3. Invalid & nil UUIDs on invite trigger (exact 404)
            for (const c of ORDER_INVITE_INVALID_UUID_CASES) {
                const res = await ctx.invitesApi.probeRaw(`/v1/orders/order/${c.orderId}/invites/`, {
                    method: 'POST',
                    role: 'agent',
                    body: { contractor_id: ctx.contractorId },
                });
                expect(res.status, `${c.label}: expected 404`).toBe(404);
                assertNoServerInfoLeak(JSON.stringify(res.data));
            }

            // 4. Duplicate invite guard (exact 409, single CRM invite record)
            const first = await ctx.invitesApi.createInviteAsCrm(seeded.orderId, ctx.contractorId);
            expect(first.invite_id).toBeTruthy();

            const dupRes = await ctx.invitesApi.probeRaw(`/v1/orders/order/${seeded.orderId}/invites/`, {
                method: 'POST',
                role: 'agent',
                body: { contractor_id: ctx.contractorId },
            });
            expect(dupRes.status).toBe(409);
            assertNoServerInfoLeak(JSON.stringify(dupRes.data));

            const crmInvites = await ctx.invitesApi.listOrderInvitesAsCrm(seeded.orderId);
            const matching = crmInvites.filter((inv) => inv.contractor.id === ctx.contractorId);
            expect(matching).toHaveLength(1);

            // 5. Invalid device_uid BVA payloads on POST /v1/notifications/uids/ (with AP-007 safety-net cleanup)
            for (const c of INVALID_DEVICE_UID_PAYLOAD_CASES) {
                const res = await ctx.notificationsApi.probeDeviceUidsRaw('/v1/notifications/uids/', {
                    method: 'POST',
                    token: ctx.contractorToken,
                    body: c.body,
                });
                registerSafetyNetDeviceUidCleanup(
                    cleanup,
                    ctx.notificationsApi,
                    ctx.contractorToken,
                    res.status,
                    res.data
                );
                expect(res.status, `${c.label}: expected 400`).toBe(400);
                assertNoServerInfoLeak(JSON.stringify(res.data));
            }
        }
    );
});
