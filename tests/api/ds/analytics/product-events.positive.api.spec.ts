import crypto from 'node:crypto';
import { expect, test } from '@playwright/test';
import { getEnv } from '@config/env.js';
import { ToworkAuthApi } from '@shared/api/common/authApi.js';
import { DjangoAdminApi, type DjangoProductEventRow } from '@shared/api/common/djangoAdminApi.js';
import { AnalyticsApi } from '@shared/api/ds/analyticsApi.js';
import {
    PRODUCT_EVENT_CLIENT_NAMES,
    PRODUCT_EVENTS_MAX_BATCH_SIZE,
    type ProductEventClientName,
} from '@shared/api/ds/schemas/analyticsCatalog.js';
import { pollUntil } from '@shared/helpers/polling.js';

function requireApiUrl(): string {
    const env = getEnv();
    if (!env.ADMIN_API_URL) {
        throw new Error(`Missing ADMIN_API_URL for TEST_ENV=${env.TEST_ENV}`);
    }
    return env.ADMIN_API_URL;
}

function requireContractorAuthEnv(): { apiUrl: string; phone: string; otp: string } {
    const env = getEnv();
    if (!env.ADMIN_API_URL || !env.DS_CONTRACTOR_PHONE || !env.DS_CONTRACTOR_OTP) {
        throw new Error(`Missing ADMIN_API_URL or DS_CONTRACTOR_PHONE/OTP for TEST_ENV=${env.TEST_ENV}`);
    }
    return {
        apiUrl: env.ADMIN_API_URL,
        phone: env.DS_CONTRACTOR_PHONE,
        otp: env.DS_CONTRACTOR_OTP,
    };
}

async function pollProductEvents(
    djangoAdmin: DjangoAdminApi,
    installId: string,
    expectedEvents: readonly ProductEventClientName[]
): Promise<DjangoProductEventRow[]> {
    return pollUntil<DjangoProductEventRow[]>(
        async () => {
            const rows = await djangoAdmin.listProductEventsByInstallId(installId);
            const names = new Set(rows.map((r) => r.eventName));
            const allPresent = expectedEvents.every((name) => names.has(name));
            return allPresent ? rows : null;
        },
        {
            timeoutMs: 25_000,
            intervalMs: 1500,
            description: `analytics_productevent rows [${expectedEvents.join(', ')}] for install_id=${installId}`,
        }
    );
}

test.describe(
    'DS Product Events API (Positive) — https://redmine.eco-n-tech.co.uk/issues/23541',
    {
        tag: ['@ds_api', '@regression', '@positive', '@mutating', '@orders'],
    },
    () => {
        test('[API-ANALYTICS-015] Deeplink-to-order payload (onboarding_complete + first_order_viewed) persists both events with strictly zero first_feed_viewed @smoke', async () => {
            const analyticsApi = new AnalyticsApi(requireApiUrl());
            const djangoAdmin = new DjangoAdminApi();
            const installId = crypto.randomUUID();
            const orderId = crypto.randomUUID();
            const now = new Date().toISOString();

            const res = await analyticsApi.sendProductEvents({ installId }, [
                {
                    event_id: crypto.randomUUID(),
                    event_name: 'onboarding_complete',
                    occurred_at: now,
                },
                {
                    event_id: crypto.randomUUID(),
                    event_name: 'first_order_viewed',
                    occurred_at: now,
                    order_id: orderId,
                },
            ]);

            expect(res.status).toBe(202);
            expect(res.data.accepted).toBe(2);

            const rows = await pollProductEvents(djangoAdmin, installId, ['onboarding_complete', 'first_order_viewed']);
            expect(rows.length).toBeGreaterThanOrEqual(2);

            const feedRows = rows.filter((r) => r.eventName === 'first_feed_viewed');
            const onboardingRows = rows.filter((r) => r.eventName === 'onboarding_complete');
            const orderRows = rows.filter((r) => r.eventName === 'first_order_viewed');

            expect(onboardingRows).toHaveLength(1);
            expect(orderRows).toHaveLength(1);
            expect(feedRows).toHaveLength(0);
            expect(onboardingRows[0]!.source).toBe('client');
            expect(orderRows[0]!.orderId).toBe(orderId);
        });

        test('[API-ANALYTICS-016] Deferred first_feed_viewed persists once with both event_id retry and per-install deduplication across guest and authenticated ingestion', async () => {
            const { apiUrl, phone, otp } = requireContractorAuthEnv();
            const analyticsApi = new AnalyticsApi(apiUrl);
            const djangoAdmin = new DjangoAdminApi();
            const authApi = new ToworkAuthApi(apiUrl);
            const { token } = await authApi.loginContractorWithOtp(phone, otp);

            // 1. Guest deeplink onboarding -> deferred first_feed_viewed -> retry same event_id + distinct event_id
            const guestInstallId = crypto.randomUUID();
            const now = new Date().toISOString();
            const firstFeedEventId = crypto.randomUUID();

            const onboardingRes = await analyticsApi.sendProductEvents({ installId: guestInstallId }, [
                { event_id: crypto.randomUUID(), event_name: 'onboarding_complete', occurred_at: now },
            ]);
            expect(onboardingRes.status).toBe(202);
            expect(onboardingRes.data.accepted).toBe(1);

            const deferredRes = await analyticsApi.sendProductEvents({ installId: guestInstallId }, [
                { event_id: firstFeedEventId, event_name: 'first_feed_viewed', occurred_at: now },
            ]);
            expect(deferredRes.status).toBe(202);
            expect(deferredRes.data.accepted).toBe(1);

            // Retry with exact same event_id (idempotent retry)
            const retrySameIdRes = await analyticsApi.sendProductEvents({ installId: guestInstallId }, [
                { event_id: firstFeedEventId, event_name: 'first_feed_viewed', occurred_at: now },
            ]);
            expect(retrySameIdRes.status).toBe(202);
            expect(retrySameIdRes.data.accepted).toBe(1);

            // Second submission with a brand-new event_id for the same install + event_name (per-install dedup)
            const dupDistinctIdRes = await analyticsApi.sendProductEvents({ installId: guestInstallId }, [
                { event_id: crypto.randomUUID(), event_name: 'first_feed_viewed', occurred_at: now },
                { event_id: crypto.randomUUID(), event_name: 'first_order_viewed', occurred_at: now },
            ]);
            expect(dupDistinctIdRes.status).toBe(202);
            expect(dupDistinctIdRes.data.accepted).toBe(2);

            // Poll until sentinel first_order_viewed commits, guaranteeing earlier duplicate Celery tasks ran too
            const guestRows = await pollProductEvents(djangoAdmin, guestInstallId, [
                'onboarding_complete',
                'first_feed_viewed',
                'first_order_viewed',
            ]);
            expect(guestRows.filter((r) => r.eventName === 'first_feed_viewed')).toHaveLength(1);
            expect(guestRows.filter((r) => r.eventName === 'onboarding_complete')).toHaveLength(1);
            expect(guestRows.filter((r) => r.eventName === 'first_order_viewed')).toHaveLength(1);

            // 2. Authenticated contractor JWT ingestion
            const authInstallId = crypto.randomUUID();
            const authRes = await analyticsApi.sendProductEvents({ installId: authInstallId, token }, [
                { event_id: crypto.randomUUID(), event_name: 'onboarding_complete', occurred_at: now },
                { event_id: crypto.randomUUID(), event_name: 'first_feed_viewed', occurred_at: now },
            ]);
            expect(authRes.status).toBe(202);
            expect(authRes.data.accepted).toBe(2);

            const authRows = await pollProductEvents(djangoAdmin, authInstallId, [
                'onboarding_complete',
                'first_feed_viewed',
            ]);
            expect(authRows.filter((r) => r.eventName === 'first_feed_viewed')).toHaveLength(1);
            expect(authRows.some((r) => r.userId !== null)).toBe(true);
        });

        test('[API-ANALYTICS-017] Accepts full organic catalog batch with order_id UUID and exact max batch size boundary (50 events)', async () => {
            const analyticsApi = new AnalyticsApi(requireApiUrl());
            const djangoAdmin = new DjangoAdminApi();
            const organicInstallId = crypto.randomUUID();
            const orderId = crypto.randomUUID();
            const now = new Date().toISOString();

            expect(PRODUCT_EVENT_CLIENT_NAMES.length).toBeGreaterThan(0);
            const catalogEvents = PRODUCT_EVENT_CLIENT_NAMES.map((eventName) => ({
                event_id: crypto.randomUUID(),
                event_name: eventName,
                occurred_at: now,
                ...(eventName === 'first_order_viewed' ? { order_id: orderId } : {}),
            }));

            const organicRes = await analyticsApi.sendProductEvents({ installId: organicInstallId }, catalogEvents);
            expect(organicRes.status).toBe(202);
            expect(organicRes.data.accepted).toBe(PRODUCT_EVENT_CLIENT_NAMES.length);

            const rows = await pollProductEvents(djangoAdmin, organicInstallId, PRODUCT_EVENT_CLIENT_NAMES);
            expect(rows).toHaveLength(PRODUCT_EVENT_CLIENT_NAMES.length);
            for (const eventName of PRODUCT_EVENT_CLIENT_NAMES) {
                expect(rows.filter((r) => r.eventName === eventName)).toHaveLength(1);
            }

            // Exact max batch boundary (50 events)
            const boundaryInstallId = crypto.randomUUID();
            const maxBatch = Array.from({ length: PRODUCT_EVENTS_MAX_BATCH_SIZE }, (_, idx) => ({
                event_id: crypto.randomUUID(),
                event_name: PRODUCT_EVENT_CLIENT_NAMES[idx % PRODUCT_EVENT_CLIENT_NAMES.length]!,
                occurred_at: now,
            }));

            const boundaryRes = await analyticsApi.sendProductEvents({ installId: boundaryInstallId }, maxBatch);
            expect(boundaryRes.status).toBe(202);
            expect(boundaryRes.data.accepted).toBe(PRODUCT_EVENTS_MAX_BATCH_SIZE);
        });
    }
);
