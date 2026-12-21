# DSB iOS campaign badges

| Scope                 | Run command                                                                                                                                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| iPhone staging suite  | `TEST_ENV=staging npx wdio run ./config/wdio.dsb.conf.ts --spec tests/mobile/dsb/specs/promo-badges/promo-badges.positive.spec.ts --spec tests/mobile/dsb/specs/promo-badges/promo-badges.negative.spec.ts` |
| Disable and re-enable | `TEST_ENV=staging npx wdio run ./config/wdio.dsb.conf.ts --spec tests/mobile/dsb/specs/promo-badges/promo-badges.negative.spec.ts --mochaOpts.grep DSB-BADGE-006`                                           |

Covers issue [#23671](https://redmine.eco-n-tech.co.uk/issues/23671) on iOS. Seeds orders, invitations and campaigns through the staging API. Asserts the API tuple and checks the matching device card by company, category and start date. Captures screenshots for the visual portions of the text-length and promotion checks.

The active case reuses an existing active campaign at the configured test store and creates only a temporary order. Compare screenshots separately for clipping and placement.
