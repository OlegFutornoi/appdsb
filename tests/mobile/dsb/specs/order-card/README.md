# DSB iOS Order Card and Shift Selection (#23703)

## Run Commands

| Scenario         | DEV command                                                                                                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Order card suite | `TEST_ENV=dev npm run test:dsb -- --spec ./tests/mobile/dsb/specs/order-card/order-card.positive.spec.ts --spec ./tests/mobile/dsb/specs/order-card/order-card.negative.spec.ts` |

## Coverage Summary

[Redmine #23703](https://redmine.eco-n-tech.co.uk/issues/23703)

Tests check feed copy and order identity, the sticky rate, date and time selection, the counter, exact submitted shift IDs, empty selection, reselection after withdrawal, and invitation/Shift navigation. The iPhone 12 fallback for date controls is used only when the live build exposes those controls without accessibility labels.
