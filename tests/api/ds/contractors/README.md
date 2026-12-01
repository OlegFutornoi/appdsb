# API — Contractors Registration (`tests/api/ds/contractors/`)

## Команди запуску

| Тест                                                                   | Команда                                                                                                       |
| :--------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ |
| Позитивний (створення контрактора + max collection BVA)                | `npm run run:tests -- --env=dev --spec=tests/api/ds/contractors/contractor-registration.positive.api.spec.ts` |
| Негативний (BVA, дублікат телефону, не-leaf категорії, type confusion) | `npm run run:tests -- --env=dev --spec=tests/api/ds/contractors/contractor-registration.negative.api.spec.ts` |
| Усі API-тести реєстрації                                               | `npm run run:tests -- --env=dev --tag=@ds_crm_api,@registration`                                              |

## Що покриває

- **`contractor-registration.positive.api.spec.ts`** (`[API-REG-001]`, `[API-REG-007]`): створення контрактора через CRM API з динамічними спеціалізаціями (та граничний кейс — усі затверджені спеціалізації), перевірка збереження в БД і повний cleanup.
- **`contractor-registration.negative.api.spec.ts`** (`[API-REG-002]`..`[API-REG-006]`, `[API-REG-008]`): відсутні обов'язкові поля, граничні довжини імені/міста, дублікат телефону, `null`/type-confusion пейлоади, відхилення не-leaf категорій (Level-0/Level-1).
