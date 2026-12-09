# DS HR WorkSpace Order Criteria Web UI (`#23553`)

> **Source of Truth:** [Redmine #23553](https://redmine.eco-n-tech.co.uk/issues/23553)

## Run Commands

| Scope                                 | Command                                                                                                                                                         |
| :------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All HR order criteria Web tests (dev) | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-criteria/`                                    |
| Positive UI spec only                 | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-criteria/order-criteria.positive.web.spec.ts` |
| Negative & security UI spec only      | `TEST_ENV=dev npx playwright test --config=./config/playwright.config.ts --project=hr tests/web/ds/hr/specs/order-criteria/order-criteria.negative.web.spec.ts` |
| Staging run                           | `npm run run:tests -- --env=staging --tag=@ds_hr,@orders`                                                                                                       |

## Coverage Summary

- **`order-criteria.positive.web.spec.ts`**:
    - `[HR-CRITERIA-001]` Logs into HR WorkSpace, captures live BE dictionaries (`order-advantages`, `key-requirements`, `expirience-requirements`), verifies Step 2 (`Переваги замовлення`) renders `З проживанням`, `З бронюванням`, `Нічні зміни`, `На вихідні`, `Робота для підлітків` and Step 3 renders `Своє авто` (`Ключові вимоги`) and `Без досвіду` (`Досвід`) with interactive selection and zero runtime/console/API errors.
- **`order-criteria.negative.web.spec.ts`**:
    - `[HR-CRITERIA-002]` Verifies unauthenticated `/workspace` redirects to `/login` and never exposes criteria controls or dictionary responses.
