## Run Commands

| Scenario         | Command                                                                          |
| ---------------- | -------------------------------------------------------------------------------- |
| Live CRM preview | `npm run run:tests -- --env=prod --spec=tests/web/dsb/crm/specs/promo-campaigns` |

## Coverage

[Promotion #23679](https://redmine.eco-n-tech.co.uk/issues/23679) — DSBCRM-PROMO-001 checks the live list and four-step cashback preview for AQTEST. Requires the test store and admin access. Stops before launch and checks for unexpected campaign writes.
