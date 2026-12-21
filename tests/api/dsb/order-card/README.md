# DSB Order Card API Tests (#23703)

## Run Commands

| Suite          | DEV command                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| Targeted suite | `TEST_ENV=dev npm run test:api -- tests/api/dsb/order-card --workers=1 --repeat-each=1`                     |
| Positive       | `TEST_ENV=dev npm run test:api -- tests/api/dsb/order-card/order-card.positive.api.spec.ts --repeat-each=1` |
| Negative       | `TEST_ENV=dev npm run test:api -- tests/api/dsb/order-card/order-card.negative.api.spec.ts --repeat-each=1` |

## Coverage Summary

[Redmine #23703](https://redmine.eco-n-tech.co.uk/issues/23703)

- Positive scenarios cover feed/detail parity, filtered pagination, overnight slots, partial withdrawal, group withdrawal, and reapplication with persisted state checks.
- Negative scenarios cover missing orders, date and selection validation, atomic rejection, deactivation, duplicate applications, and authenticated actor isolation.
- Tests use isolated DEV/staging orders and acquire leases for shared OTP accounts. Teardown uses the cleanup registry.
