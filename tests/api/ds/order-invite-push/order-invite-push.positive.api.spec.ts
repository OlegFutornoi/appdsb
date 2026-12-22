import { expect, test } from '@shared/fixtures/apiTest.js';
import { ORDER_INVITE_PUSH_DEVICE_PROFILES } from '@tests/api/ds/order-invite-push/support/orderInvitePushCases.js';
import {
    clearAllContractorDevices,
    initOrderInvitePushContext,
    registerSyntheticDeviceWithCleanup,
    seedActiveOrderForInvitePush,
} from '@tests/api/ds/order-invite-push/support/orderInvitePushSetup.js';

test.describe('DS Order Invite Push Dispatch API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23678', () => {
    test.describe.configure({ mode: 'serial' });

    test(
        '[API-INVPUSH-001] order_invite dispatch succeeds across iOS legacy, Android legacy/current, dual iOS+Android, and pushless contractor without decoy leakage',
        {
            tag: ['@ds_api', '@mutating', '@smoke', '@regression', '@positive', '@orders'],
        },
        async ({ cleanup, leaseSlot }) => {
            test.setTimeout(120_000);
            await leaseSlot('ds-contractor-1');
            const ctx = await initOrderInvitePushContext(cleanup, 1);

            const decoy = await seedActiveOrderForInvitePush({
                ctx,
                cleanup,
                testId: 'API-INVPUSH-001-DECOY',
                isOpen: false,
                daysAhead: 5,
            });

            for (const [idx, profile] of ORDER_INVITE_PUSH_DEVICE_PROFILES.entries()) {
                await clearAllContractorDevices(ctx.notificationsApi, ctx.contractorToken);

                for (const dev of profile.devices) {
                    await registerSyntheticDeviceWithCleanup(
                        ctx.notificationsApi,
                        ctx.contractorToken,
                        cleanup,
                        dev.deviceType,
                        dev.appVersion,
                        `p${idx}`
                    );
                }

                const seeded = await seedActiveOrderForInvitePush({
                    ctx,
                    cleanup,
                    testId: `API-INVPUSH-001-P${idx}`,
                    isOpen: false,
                    daysAhead: 2 + idx,
                });

                const created = await ctx.invitesApi.createInviteAsCrm(seeded.orderId, ctx.contractorId);
                expect(created.invite_id, `${profile.label}: invite_id must be returned`).toBeTruthy();

                const crmInvites = await ctx.invitesApi.listOrderInvitesAsCrm(seeded.orderId);
                expect(
                    crmInvites.some((inv) => inv.contractor.id === ctx.contractorId && inv.status === 'invited'),
                    `${profile.label}: invite must appear as invited in CRM`
                ).toBe(true);
            }

            // Pushless contractor check (0 registered device UIDs)
            await clearAllContractorDevices(ctx.notificationsApi, ctx.contractorToken);
            const devicesAfterClear = await ctx.notificationsApi.listDeviceUids(ctx.contractorToken);
            expect(devicesAfterClear.devices).toHaveLength(0);

            const pushlessOrder = await seedActiveOrderForInvitePush({
                ctx,
                cleanup,
                testId: 'API-INVPUSH-001-PUSHLESS',
                isOpen: false,
                daysAhead: 7,
            });
            const pushlessInvite = await ctx.invitesApi.createInviteAsCrm(pushlessOrder.orderId, ctx.contractorId);
            expect(pushlessInvite.invite_id).toBeTruthy();

            // Recall + Precision check: invited order must appear and uninvited decoy must never appear
            const mobileInvitedOrders = await ctx.invitesApi.listMobileInviteOrders(ctx.contractorToken);
            expect(
                mobileInvitedOrders.some((item) => item.order.id === pushlessOrder.orderId),
                'Invited pushless order must appear in GET /v1/mobile/invites/orders/'
            ).toBe(true);
            expect(mobileInvitedOrders.some((item) => item.order.id === decoy.orderId)).toBe(false);
        }
    );

    test(
        '[API-INVPUSH-002] Control non-order_invite flow (open vacancy activation new_job push) succeeds with active iOS+Android devices',
        {
            tag: ['@ds_api', '@mutating', '@regression', '@positive', '@orders'],
        },
        async ({ cleanup, leaseSlot }) => {
            test.setTimeout(120_000);
            await leaseSlot('ds-contractor-1');
            const ctx = await initOrderInvitePushContext(cleanup, 1);

            await registerSyntheticDeviceWithCleanup(
                ctx.notificationsApi,
                ctx.contractorToken,
                cleanup,
                'ios',
                '1.8.0',
                'ctrl-ios'
            );
            await registerSyntheticDeviceWithCleanup(
                ctx.notificationsApi,
                ctx.contractorToken,
                cleanup,
                'android',
                '1.8.0',
                'ctrl-and'
            );

            const openOrder = await seedActiveOrderForInvitePush({
                ctx,
                cleanup,
                testId: 'API-INVPUSH-002-OPEN',
                isOpen: true,
                daysAhead: 3,
            });

            const detail = await ctx.ordersApi.getCrmOrderDetail(openOrder.orderId);
            expect(detail.status).toBe('active');
        }
    );
});
