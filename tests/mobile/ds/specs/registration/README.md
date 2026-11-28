# Mobile DS (iOS) — Registration (`tests/mobile/ds/specs/registration/`)

## Команди запуску

| Тест                                                                | Команда                                                                                                             |
| :------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------ |
| Позитивний (UI-реєстрація Contractor 2 + перевірка в CRM + cleanup) | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/registration/contractor-registration.positive.spec.ts` |
| Негативний (порожній сабміт + захист від обходу при перезапуску)    | `npm run run:tests -- --env=dev --spec=tests/mobile/ds/specs/registration/contractor-registration.negative.spec.ts` |
| Усі registration-тести DS                                           | `npm run run:tests -- --env=dev --tag=@ds,@registration`                                                            |

## Що покриває

- **`contractor-registration.positive.spec.ts`** (`[DS-REG-001]`): повна реєстрація контрактора через нативний iOS UI (ПІБ, місто, динамічні спеціалізації), крос-перевірка створення в CRM API і чисте видалення.
- **`contractor-registration.negative.spec.ts`** (`[DS-REG-002]`): валідація всіх обов'язкових полів при порожньому сабміті та перевірка, що перезапуск додатку не дозволяє обійти екран реєстрації.
