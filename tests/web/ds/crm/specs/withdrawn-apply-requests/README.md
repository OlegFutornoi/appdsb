# DS CRM Withdrawn Apply Requests Web UI Tests (`#23571`)

> **Source of Truth:** Redmine [#23571](https://redmine.eco-n-tech.co.uk/issues/23571) (related: [#23149](https://redmine.eco-n-tech.co.uk/issues/23149), [#23335](https://redmine.eco-n-tech.co.uk/issues/23335)). Uses Hybrid API+UI pattern: seeds orders/shifts via API and verifies CRM UI rendering + backend persistence, cleaning up all created orders in `finally`.

## Run Commands

| Scenario / Suite                               | Command                                                                                                                                   |
| :--------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------- |
| All CRM Withdrawn Apply Requests Web UI (dev)  | `npm run run:tests -- web --env=dev --spec=tests/web/ds/crm/specs/withdrawn-apply-requests`                                               |
| Positive suite (`CRM-WITHDRAW-001..002`) (dev) | `npm run run:tests -- web --env=dev --spec=tests/web/ds/crm/specs/withdrawn-apply-requests/withdrawn-apply-requests.positive.web.spec.ts` |

## Coverage Summary

- **`withdrawn-apply-requests.positive.web.spec.ts`** (`@ds_crm @mutating @regression @positive @orders`):
    - `[CRM-WITHDRAW-001]` Full-withdraw card renders «Відгук відкликано» with timestamp; clicking delete triggers `POST /v1/orders/apply-requests/{uuid}/dismiss/` (`200`), removes card from DOM, hides it in API, and keeps shifts `withdrawn`.
    - `[CRM-WITHDRAW-002]` Partial-withdraw card renders «Кандидат змінив відгук» block; clicking «Підтвердити» assigns only remaining `applied` shifts while keeping the withdrawn shift `withdrawn`.
