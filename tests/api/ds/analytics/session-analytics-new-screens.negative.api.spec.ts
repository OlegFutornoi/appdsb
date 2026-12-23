import crypto from 'node:crypto';
import { expect, test } from '@playwright/test';
import { AnalyticsApi } from '@shared/api/ds/analyticsApi.js';
import { assertNoServerInfoLeak } from '@shared/helpers/testDataGenerators.js';
import {
    buildNewScreensMixedBatch,
    buildNewScreensNegativeCases,
    buildNewScreensSecurityFuzzEvents,
} from '@tests/api/ds/analytics/support/analyticsNewScreensCases.js';
import { requireAnalyticsNewScreensApiUrl } from '@tests/api/ds/analytics/support/analyticsNewScreensSetup.js';

test.describe(
    'DS Product Analytics New Screens API (Negative, Boundary & Security) — https://redmine.eco-n-tech.co.uk/issues/23713',
    {
        tag: [
            '@ds_api', // product / layer
            '@mutating', // safety
            '@regression', // suite level
            '@negative', // test type
            '@boundary', // boundary inputs
            '@security', // injection & validation guardrails
            '@orders', // feature
        ],
    },
    () => {
        test('[API-ANALYTICS-022] Rejects empty/>32 type, action_type <= 0 or non-integer, negative flags, and unchanged server-only/onboarding invalid events while handling SQLi/XSS safely', async () => {
            const analyticsApi = new AnalyticsApi(requireAnalyticsNewScreensApiUrl());
            const installId = crypto.randomUUID();
            const sessionId = crypto.randomUUID();
            const searchId = crypto.randomUUID();
            const jdpId = crypto.randomUUID();
            const orderId = crypto.randomUUID();
            const now = new Date().toISOString();

            const invalidCases = buildNewScreensNegativeCases({ sessionId, searchId, jdpId, orderId, now });
            const negRes = await analyticsApi.sendSessionEvents(
                { installId, sessionId },
                invalidCases.map((c) => c.event)
            );
            assertNoServerInfoLeak(negRes.data);
            expect(negRes.data.accepted).toBe(0);
            expect(negRes.data.rejected).toHaveLength(invalidCases.length);
            for (let i = 0; i < invalidCases.length; i += 1) {
                expect(negRes.data.rejected[i].index, invalidCases[i].label).toBe(i);
                expect(negRes.data.rejected[i].errors, invalidCases[i].label).toHaveProperty(
                    invalidCases[i].expectedErrorKey
                );
            }

            const mixed = buildNewScreensMixedBatch({ sessionId, searchId, jdpId, now });
            const mixedRes = await analyticsApi.sendSessionEvents({ installId, sessionId }, mixed.events);
            assertNoServerInfoLeak(mixedRes.data);
            expect(mixedRes.data.accepted).toBe(mixed.expectedAccepted);
            expect(mixedRes.data.rejected).toHaveLength(mixed.expectedRejections.length);
            for (let i = 0; i < mixed.expectedRejections.length; i += 1) {
                const expectedRej = mixed.expectedRejections[i];
                expect(mixedRes.data.rejected[i].index, expectedRej.label).toBe(expectedRej.index);
                expect(mixedRes.data.rejected[i].errors, expectedRej.label).toHaveProperty(
                    expectedRej.expectedErrorKey
                );
            }

            const fuzzEvents = buildNewScreensSecurityFuzzEvents({ sessionId, searchId, now });
            const fuzzRes = await analyticsApi.probeRaw(
                {
                    'X-Install-ID': installId,
                    'X-Session-ID': sessionId,
                    'X-OS-Type': 'ios',
                    'X-App-Version': '1.7.8',
                },
                { events: fuzzEvents }
            );
            expect([200, 201, 400]).toContain(fuzzRes.status);
            expect(fuzzRes.status).toBeLessThan(500);
            assertNoServerInfoLeak(fuzzRes.data);
        });
    }
);
