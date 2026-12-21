import { z } from 'zod';
import assert from 'node:assert/strict';

export function cardContainsBadge(label: string, badge: string): boolean {
    return label.split(/\r?\n/).some((line) => line.trim() === badge);
}

export function campaignBadge(token: string, length: number, wide = false): string {
    if (length === 1) return 'Я';
    const prefix = `QA ${token} `;
    return prefix.padEnd(length - 1, wide ? 'Ш' : '!') + 'Я';
}

export const badgeFieldsSchema = z.object({
    is_campaign_promo: z.boolean(),
    promo_badge_text: z.string().nullable(),
    promo_campaign: z
        .object({
            id: z.uuid(),
            reward_type: z.literal('cashback_bonus'),
            reward_value: z.union([z.string(), z.number()]),
            badge_text: z.string(),
        })
        .nullable(),
});

export function formatKyivIsoDate(offsetDays = 0, baseDate = new Date()): string {
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', dateStyle: 'short' });
    const today = formatter.format(baseDate);
    const utc = new Date(today + 'T12:00:00Z');
    utc.setUTCDate(utc.getUTCDate() + offsetDays);
    return formatter.format(utc);
}

export function assertPromoFields(input: unknown, expected: { id: string; badge: string } | null): void {
    const payload = badgeFieldsSchema.parse(input);
    assert.equal(payload.is_campaign_promo, expected !== null);
    assert.equal(payload.promo_badge_text, expected?.badge ?? null);
    if (expected === null) {
        assert.equal(payload.promo_campaign, null);
        return;
    }
    assert.ok(payload.promo_campaign, 'Campaign metadata is missing');
    assert.equal(payload.promo_campaign.id, expected.id);
    assert.equal(payload.promo_campaign.badge_text, expected.badge);
    assert.equal(payload.promo_campaign.reward_type, 'cashback_bonus');
    assert.equal(Number(payload.promo_campaign.reward_value), 10);
}
