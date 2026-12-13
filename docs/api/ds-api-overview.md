# Towork / До Справи (DS) API Catalog (DEV)

- **Base URL:** `https://dev.dospravy.com.ua/api`
- **Auth:** `Authorization: Bearer <token>`
- **Coverage:** 194 paths, 221 operations, 163 schemas
- **Inspect any endpoint schema:** `npm run api:lookup -- <path-or-keyword> [--product=ds]`
- **Refresh schema:** `npm run api:sync -- --refresh`

## Address (1)

| Method | Path                            | Summary          |
| ------ | ------------------------------- | ---------------- |
| `GET`  | `/v1/address/addresses/search/` | Search addresses |

## Auth (1)

| Method | Path               | Summary                     |
| ------ | ------------------ | --------------------------- |
| `POST` | `/v1/users/login/` | Login with email & password |

## Category (2)

| Method | Path                         | Summary               |
| ------ | ---------------------------- | --------------------- |
| `GET`  | `/v1/categories/categories/` | List all categories   |
| `POST` | `/v1/categories/categories/` | Create a new category |

## Company (10)

| Method  | Path                                                                 | Summary                                           |
| ------- | -------------------------------------------------------------------- | ------------------------------------------------- |
| `GET`   | `/v1/companies/company/`                                             | Get list of companies                             |
| `POST`  | `/v1/companies/company/`                                             | Create a new company                              |
| `GET`   | `/v1/companies/company/autocomplete/`                                | Search companies by name (autocomplete)           |
| `GET`   | `/v1/companies/company/external/{id}/`                               | Business portal: user profile and client UI flags |
| `GET`   | `/v1/companies/company/{id}/`                                        | Get company details                               |
| `PATCH` | `/v1/companies/company/{id}/`                                        | Partially update a company                        |
| `POST`  | `/v1/companies/company/{id}/add_contacts/`                           | Add contact person for a company                  |
| `GET`   | `/v1/companies/company/{id}/contractor-shift/{contractor_shift_id}/` | Get contractor shift detail for a company order   |
| `GET`   | `/v1/companies/company/{id}/order-cities/`                           | List cities for company orders filter             |
| `GET`   | `/v1/companies/company/{id}/orders/`                                 | List orders for a company                         |

## Contact Person (8)

| Method | Path                                       | Summary                            |
| ------ | ------------------------------------------ | ---------------------------------- |
| `POST` | `/v1/users/contact-person/login/`          | Contact person login               |
| `GET`  | `/v1/users/contact-person/me/`             | Retrieve contact person settings   |
| `POST` | `/v1/users/contact-person/otp/request/`    | Request contact person OTP         |
| `POST` | `/v1/users/contact-person/otp/verify/`     | Retrieve contact person JWT tokens |
| `POST` | `/v1/users/contact-person/password/reset/` | Reset password (forgot password)   |
| `POST` | `/v1/users/contact-person/password/set/`   | Set password (first login)         |
| `GET`  | `/v1/users/contact-person/supervisors/`    | List supervisors                   |
| `POST` | `/v1/users/contact-person/supervisors/`    | Create supervisor                  |

## Contractor (17)

| Method   | Path                                                         | Summary                                          |
| -------- | ------------------------------------------------------------ | ------------------------------------------------ |
| `POST`   | `/v1/users/contractor/`                                      | Create new contractor                            |
| `POST`   | `/v1/users/contractor/appsflyer/`                            | Upsert AppsFlyer install snapshot                |
| `POST`   | `/v1/users/contractor/appsflyer/events/`                     | Ingest mobile analytics events for admin audit   |
| `GET`    | `/v1/users/contractor/by-order/`                             | Get contractors prioritized by relation to order |
| `GET`    | `/v1/users/contractor/documents/`                            | v1_users_contractor_documents_read               |
| `POST`   | `/v1/users/contractor/documents/`                            | v1_users_contractor_documents_create             |
| `DELETE` | `/v1/users/contractor/documents/{document_id}/`              | v1_users_contractor_delete_document              |
| `POST`   | `/v1/users/contractor/location-permission/`                  | Upsert own location permission                   |
| `GET`    | `/v1/users/contractor/me/`                                   | Retrieve contractor settings                     |
| `PUT`    | `/v1/users/contractor/me/`                                   | Update contractor settings                       |
| `PATCH`  | `/v1/users/contractor/me/`                                   | Update contractor name/region/categories         |
| `POST`   | `/v1/users/contractor/me/add_termination_comment/`           | v1_users_contractor_me_add_termination_comment   |
| `POST`   | `/v1/users/contractor/me/request_deletion/`                  | Request account deletion                         |
| `POST`   | `/v1/users/contractor/otp/request/`                          | Request contractor OTP                           |
| `POST`   | `/v1/users/contractor/otp/verify/`                           | Retrieve contractor JWT tokens                   |
| `GET`    | `/v1/users/contractor/{id}/download_document/{document_id}/` | v1_users_contractor_download_document            |
| `PUT`    | `/v1/users/contractor/{id}/update_categories/`               | Update contractor categories                     |

## Contractor -> Passport (4)

| Method | Path                                                 | Summary                                                 |
| ------ | ---------------------------------------------------- | ------------------------------------------------------- |
| `GET`  | `/v1/users/contractor/{id}/passport/`                | Get contractor passport                                 |
| `POST` | `/v1/users/contractor/{id}/passport/`                | Create or update contractor passport                    |
| `POST` | `/v1/users/contractor/{id}/passport/retry-contract/` | Retry SERVICE_CONTRACT create after verify              |
| `POST` | `/v1/users/contractor/{id}/passport/verify/`         | Verify contractor passport and send document to dubidoc |

## Contractor Import (1)

| Method | Path                                        | Summary                                 |
| ------ | ------------------------------------------- | --------------------------------------- |
| `POST` | `/v1/relationship/contractor-import/parse/` | v1_relationship_contractor-import_parse |

## Contractor–Order Relationships (9)

| Method   | Path                                                             | Summary                                          |
| -------- | ---------------------------------------------------------------- | ------------------------------------------------ |
| `GET`    | `/v1/relationship/contractor-orders/`                            | v1_relationship_contractor-orders_list           |
| `POST`   | `/v1/relationship/contractor-orders/`                            | v1_relationship_contractor-orders_create         |
| `GET`    | `/v1/relationship/contractor-orders/{id}/`                       | v1_relationship_contractor-orders_read           |
| `PATCH`  | `/v1/relationship/contractor-orders/{id}/`                       | v1_relationship_contractor-orders_partial_update |
| `POST`   | `/v1/relationship/contractor-orders/{id}/comments/`              | Add comment to contractor order relationships    |
| `DELETE` | `/v1/relationship/contractor-orders/{id}/comments/{comment_id}/` | Delete a specific comment from contractor order  |
| `PATCH`  | `/v1/relationship/contractor-orders/{id}/order_shifts/`          | Bulk update OrderShifts for contractor order     |
| `GET`    | `/v1/relationship/rejected-reasons/`                             | v1_relationship_rejected-reasons_list            |
| `GET`    | `/v1/relationship/rejected-reasons/{id}/`                        | v1_relationship_rejected-reasons_read            |

## CRM (18)

| Method   | Path                                          | Summary                                                |
| -------- | --------------------------------------------- | ------------------------------------------------------ |
| `GET`    | `/v1/users/crm/contractor-analytics/`         | Get contractor analytics                               |
| `GET`    | `/v1/users/crm/contractor-analytics/export/`  | Export contractor analytics                            |
| `GET`    | `/v1/users/crm/contractor-analytics/summary/` | Get contractor analytics summary                       |
| `GET`    | `/v1/users/crm/contractors/`                  | List contractors for CRM                               |
| `POST`   | `/v1/users/crm/contractors/`                  | Create contractor manually in CRM                      |
| `GET`    | `/v1/users/crm/contractors/agents/`           | List CRM agents for contractor filters                 |
| `GET`    | `/v1/users/crm/contractors/check-name/`       | Check for existing contractors with the same name      |
| `GET`    | `/v1/users/crm/contractors/check-phone/`      | Check phone availability for CRM contractor create     |
| `GET`    | `/v1/users/crm/contractors/cities/`           | Distinct desired cities for CRM contractor filters     |
| `PATCH`  | `/v1/users/crm/contractors/red-flags/`        | Update a set of red flags to contractor                |
| `PATCH`  | `/v1/users/crm/contractors/set-approval/`     | Set approval status for client-contractor relationship |
| `GET`    | `/v1/users/crm/contractors/{id}/`             | Retrieve contractor by ID                              |
| `PATCH`  | `/v1/users/crm/contractors/{id}/`             | Partially update contractor                            |
| `DELETE` | `/v1/users/crm/contractors/{id}/`             | Delete contractor                                      |
| `GET`    | `/v1/users/crm/contractors/{id}/history/`     | Contractor work history                                |
| `GET`    | `/v1/users/crm/contractors/{id}/notes/`       | List contractor agent notes                            |
| `POST`   | `/v1/users/crm/contractors/{id}/notes/`       | Add contractor agent note                              |
| `GET`    | `/v1/users/portal-features/`                  | Get portal feature flags                               |

## CRM > Portal > Agent (4)

| Method | Path                                                                    | Summary                        |
| ------ | ----------------------------------------------------------------------- | ------------------------------ |
| `GET`  | `/v1/users/agent/orders/`                                               | Get all orders                 |
| `GET`  | `/v1/users/agent/orders/cities/`                                        | Get available cities           |
| `GET`  | `/v1/users/agent/orders/contractor-shift/{contractor_shift_id}/`        | Get contractor shift detail    |
| `POST` | `/v1/users/agent/orders/contractor-shift/{contractor_shift_id}/status/` | Change status contractor shift |

## CRM > Portal > Contact Person (9)

| Method | Path                                                                             | Summary                          |
| ------ | -------------------------------------------------------------------------------- | -------------------------------- |
| `GET`  | `/v1/users/contact-person/contractor-analytics/`                                 | Get contractor analytics         |
| `GET`  | `/v1/users/contact-person/contractor-analytics/export/`                          | Export contractor analytics      |
| `GET`  | `/v1/users/contact-person/contractor-analytics/summary/`                         | Get contractor analytics summary |
| `GET`  | `/v1/users/contact-person/orders/`                                               | Get own orders                   |
| `GET`  | `/v1/users/contact-person/orders/cities/`                                        | Get available cities             |
| `GET`  | `/v1/users/contact-person/orders/contractor-shift/{contractor_shift_id}/`        | Get contractor shift detail      |
| `POST` | `/v1/users/contact-person/orders/contractor-shift/{contractor_shift_id}/rate/`   | Rate contractor shift            |
| `POST` | `/v1/users/contact-person/orders/contractor-shift/{contractor_shift_id}/status/` | Change status contractor shift   |
| `GET`  | `/v1/users/contact-person/orders/pre-moderation/`                                | Get pre-moderation orders        |

## CRM > Portal > For Review (2)

| Method | Path                                                                                   | Summary                                |
| ------ | -------------------------------------------------------------------------------------- | -------------------------------------- |
| `POST` | `/v1/users/contact-person/shift-rating/contractor-shift/{contractor_shift_id}/rate/`   | Rate contractor shift                  |
| `POST` | `/v1/users/contact-person/shift-rating/contractor-shift/{contractor_shift_id}/status/` | Confirm or compliance contractor shift |

## CRM > Portal > Supervisor (5)

| Method | Path                                                                         | Summary                        |
| ------ | ---------------------------------------------------------------------------- | ------------------------------ |
| `GET`  | `/v1/users/supervisor/orders/`                                               | Get own orders                 |
| `GET`  | `/v1/users/supervisor/orders/cities/`                                        | Get available cities           |
| `GET`  | `/v1/users/supervisor/orders/contractor-shift/{contractor_shift_id}/`        | Get contractor shift detail    |
| `POST` | `/v1/users/supervisor/orders/contractor-shift/{contractor_shift_id}/rate/`   | Rate contractor shift          |
| `POST` | `/v1/users/supervisor/orders/contractor-shift/{contractor_shift_id}/status/` | Change status contractor shift |

## Dubidoc Intagration (7)

| Method | Path                                                                     | Summary                                                         |
| ------ | ------------------------------------------------------------------------ | --------------------------------------------------------------- |
| `POST` | `/v1/dubidoc/callback/`                                                  | v1_dubidoc_callback_create                                      |
| `GET`  | `/v1/dubidoc/contractors/my/documents/`                                  | v1_dubidoc_contractors_my_documents_list                        |
| `POST` | `/v1/dubidoc/contractors/my/documents/create_termination_document/`      | v1_dubidoc_contractors_my_documents_create_termination_document |
| `GET`  | `/v1/dubidoc/contractors/my/documents/{id}/`                             | v1_dubidoc_contractors_my_documents_read                        |
| `GET`  | `/v1/dubidoc/contractors/{contractor_id}/documents/`                     | v1_dubidoc_contractors_documents_list                           |
| `POST` | `/v1/dubidoc/contractors/{contractor_id}/documents/add_document_by_url/` | v1_dubidoc_contractors_documents_add_document_by_url            |
| `GET`  | `/v1/dubidoc/contractors/{contractor_id}/documents/{id}/`                | v1_dubidoc_contractors_documents_read                           |

## Languages (3)

| Method   | Path                            | Summary                 |
| -------- | ------------------------------- | ----------------------- |
| `PUT`    | `/v1/users/crm/languages/{id}/` | Update language         |
| `PATCH`  | `/v1/users/crm/languages/{id}/` | Partial update language |
| `DELETE` | `/v1/users/crm/languages/{id}/` | Delete language         |

## Mobile Invites (4)

| Method  | Path                              | Summary                                            |
| ------- | --------------------------------- | -------------------------------------------------- |
| `GET`   | `/v1/mobile/invites/orders/`      | List invited orders for contractor                 |
| `GET`   | `/v1/mobile/invites/{id}/`        | Get invite detail with order and selectable shifts |
| `PATCH` | `/v1/mobile/invites/{id}/`        | Confirm or reject contractor invite                |
| `GET`   | `/v1/mobile/invites/{id}/shifts/` | List shifts for an invite order (confirm picker)   |

## Open Orders (5)

| Method  | Path                                     | Summary                                                      |
| ------- | ---------------------------------------- | ------------------------------------------------------------ |
| `GET`   | `/v1/orders/apply-requests/`             | CRM-ready list of contractor shifts grouped by apply request |
| `GET`   | `/v1/orders/open-shift/{id}/chronology/` | Contractor response-card chronology                          |
| `GET`   | `/v1/orders/open-shift/{id}/history/`    | Get contractor aggregated shift history                      |
| `GET`   | `/v1/orders/open-shift/{id}/open/`       | Get current contractor open shifts                           |
| `PATCH` | `/v1/orders/open-shift/{id}/open/`       | Apply or refuse contractor for open shifts                   |

## Orders (31)

| Method   | Path                                            | Summary                                             |
| -------- | ----------------------------------------------- | --------------------------------------------------- |
| `GET`    | `/v1/orders/complete-reason/`                   | Complete reasons list.                              |
| `GET`    | `/v1/orders/crm/agent/order/{id}/`              | Get order details for CRM agent (HR-shaped payload) |
| `GET`    | `/v1/orders/expirience-requirements/`           | Experience requirements list.                       |
| `POST`   | `/v1/orders/external/`                          | Create a company order request                      |
| `GET`    | `/v1/orders/external/addresses/`                | Previous order addresses for current company        |
| `GET`    | `/v1/orders/external/shifts/`                   | Find a shift by integration reference               |
| `GET`    | `/v1/orders/external/{id}/`                     | Get order details for HR/HR-supervisor              |
| `PATCH`  | `/v1/orders/external/{id}/`                     | Update an existing order request                    |
| `POST`   | `/v1/orders/external/{id}/archive/`             | Archive order                                       |
| `POST`   | `/v1/orders/external/{id}/change-status/`       | Change order status                                 |
| `POST`   | `/v1/orders/external/{id}/shifts/`              | Add order shift                                     |
| `PUT`    | `/v1/orders/external/{id}/shifts/{shift_id}/`   | Update order shift                                  |
| `DELETE` | `/v1/orders/external/{id}/shifts/{shift_id}/`   | Delete order shift                                  |
| `GET`    | `/v1/orders/key-requirements/`                  | Key requirements list.                              |
| `GET`    | `/v1/orders/order-advantages/`                  | Order advantages list.                              |
| `GET`    | `/v1/orders/order-search-reason/`               | Order search reasons list.                          |
| `GET`    | `/v1/orders/order/`                             | Orders list (role-scoped)                           |
| `GET`    | `/v1/orders/order/my/`                          | User orders                                         |
| `GET`    | `/v1/orders/order/open/`                        | Open orders                                         |
| `GET`    | `/v1/orders/order/{id}/`                        | Get order                                           |
| `POST`   | `/v1/orders/order/{id}/clone/`                  | Clone an order                                      |
| `GET`    | `/v1/orders/order/{id}/invites/`                | List contractor invites for order                   |
| `POST`   | `/v1/orders/order/{id}/invites/`                | Send contractor invite push for order               |
| `GET`    | `/v1/orders/order/{id}/matched-contractors/`    | List matched contractors for order                  |
| `GET`    | `/v1/orders/order/{id}/shift-queue/`            | Shift queue of the order (CRM)                      |
| `GET`    | `/v1/orders/order/{id}/shift-queue/{shift_id}/` | Applications in the queue of one shift (CRM)        |
| `GET`    | `/v1/orders/order/{id}/shifts/`                 | Get shifts for the order                            |
| `GET`    | `/v1/orders/pause-reason/`                      | Pause reasons list.                                 |
| `GET`    | `/v1/orders/proposed-candidates/`               | Proposed candidates list.                           |
| `GET`    | `/v1/orders/required-documents/`                | Required documents list.                            |
| `GET`    | `/v1/orders/required-documents2/`               | Required documents 2 list.                          |

## R2R (3)

| Method | Path                       | Summary                |
| ------ | -------------------------- | ---------------------- |
| `POST` | `/v1/users/r2r/import/`    | Import R2R data        |
| `GET`  | `/v1/users/r2r/tags/`      | v1_users_r2r_tags_list |
| `GET`  | `/v1/users/r2r/tags/{id}/` | v1_users_r2r_tags_read |

## Reference (8)

| Method | Path                                    | Summary                                          |
| ------ | --------------------------------------- | ------------------------------------------------ |
| `GET`  | `/v1/reference/desired-schedules/`      | v1_reference_desired-schedules_list              |
| `GET`  | `/v1/reference/desired-schedules/{id}/` | v1_reference_desired-schedules_read              |
| `GET`  | `/v1/reference/metro-stations/`         | List all metro stations grouped by city and line |
| `GET`  | `/v1/reference/metro-stations/{id}/`    | Retrieve a metro station                         |
| `GET`  | `/v1/reference/red-flags/`              | List red flags                                   |
| `GET`  | `/v1/reference/red-flags/{id}/`         | Retrieve red flag                                |
| `GET`  | `/v1/users/crm/languages/`              | List languages                                   |
| `GET`  | `/v1/users/crm/languages/{id}/`         | Retrieve language                                |

## Sales Manager (3)

| Method | Path                                   | Summary                           |
| ------ | -------------------------------------- | --------------------------------- |
| `GET`  | `/v1/users/sales-manager/me/`          | Retrieve sales manager settings   |
| `POST` | `/v1/users/sales-manager/otp/request/` | Request sales manager OTP         |
| `POST` | `/v1/users/sales-manager/otp/verify/`  | Retrieve sales manager JWT tokens |

## Shifts (12)

| Method | Path                                          | Summary                                                 |
| ------ | --------------------------------------------- | ------------------------------------------------------- |
| `GET`  | `/v1/orders/contractor/shifts/`               | Contractor shifts list (without restrictions for now)   |
| `POST` | `/v1/orders/contractor/shifts/apply/`         | Contractor can apply to open shift                      |
| `GET`  | `/v1/orders/contractor/shifts/current/`       | Current contractor shift                                |
| `GET`  | `/v1/orders/contractor/shifts/my/`            | Contractor shifts                                       |
| `POST` | `/v1/orders/contractor/shifts/withdraw/`      | Withdraw every unconfirmed shift from one apply request |
| `GET`  | `/v1/orders/contractor/shifts/{id}/`          | Get shift                                               |
| `POST` | `/v1/orders/contractor/shifts/{id}/add-time/` | Add extra time                                          |
| `GET`  | `/v1/orders/contractor/shifts/{id}/qr/`       | Get code data by QR code link                           |
| `POST` | `/v1/orders/contractor/shifts/{id}/qr/`       | Confirm shift by QR code link                           |
| `POST` | `/v1/orders/contractor/shifts/{id}/rate/`     | Rate contractor shift                                   |
| `POST` | `/v1/orders/contractor/shifts/{id}/transit/`  | Contractor shift transition                             |
| `POST` | `/v1/orders/contractor/shifts/{id}/withdraw/` | Withdraw one unconfirmed application                    |

## Site settings (1)

| Method | Path                 | Summary       |
| ------ | -------------------- | ------------- |
| `GET`  | `/v1/site_settings/` | Add device id |

## Supervisor (1)

| Method | Path                       | Summary                     |
| ------ | -------------------------- | --------------------------- |
| `GET`  | `/v1/users/supervisor/me/` | Retrieve supervisor profile |

## Telegram (11)

| Method | Path                                              | Summary                                                       |
| ------ | ------------------------------------------------- | ------------------------------------------------------------- |
| `POST` | `/v1/orders/telegram/`                            | Create an order from the Telegram bot                         |
| `GET`  | `/v1/orders/telegram/addresses/`                  | Previous order addresses for the Telegram bot                 |
| `GET`  | `/v1/orders/telegram/assigned-orders/`            | Orders that currently have assigned/auto_assigned contractors |
| `GET`  | `/v1/orders/telegram/assigned-orders/{order_id}/` | Assigned/auto_assigned contractors for one order              |
| `GET`  | `/v1/orders/telegram/categories/`                 | Search approved leaf categories for the Telegram bot          |
| `GET`  | `/v1/orders/telegram/dictionaries/`               | Order form dictionaries for the Telegram bot                  |
| `POST` | `/v1/orders/telegram/ending-reminder/cancel/`     | Cancel an order from the ending-reminder button               |
| `GET`  | `/v1/orders/telegram/templates/{order_id}/`       | Order template for Telegram bot (copy previous vacancy)       |
| `GET`  | `/v1/orders/telegram/vacancies/`                  | Unique company vacancies for the Telegram bot                 |
| `POST` | `/v1/users/telegram/link/`                        | Link a Telegram chat to a user (bot)                          |
| `POST` | `/v1/users/telegram/miniapp-auth/`                | Authenticate the Mini App via Telegram initData               |

## User devices (4)

| Method   | Path                           | Summary       |
| -------- | ------------------------------ | ------------- |
| `GET`    | `/v1/notifications/uids/`      | Devices list  |
| `POST`   | `/v1/notifications/uids/`      | Add device id |
| `GET`    | `/v1/notifications/uids/{id}/` | Get device    |
| `DELETE` | `/v1/notifications/uids/{id}/` | Delete device |

## users (2)

| Method | Path                     | Summary                     |
| ------ | ------------------------ | --------------------------- |
| `POST` | `/v1/users/otp/request/` | v1_users_otp_request_create |
| `POST` | `/v1/users/otp/verify/`  | v1_users_otp_verify_create  |

## v1 (24)

| Method | Path                                                               | Summary                                                                          |
| ------ | ------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `POST` | `/v1/analytics/events/`                                            | v1_analytics_events_create                                                       |
| `POST` | `/v1/analytics/install-referrer/`                                  | v1_analytics_install-referrer_create                                             |
| `POST` | `/v1/analytics/sessions/events/`                                   | POST /api/v1/analytics/sessions/events/ — session statistics, routed by `table`. |
| `PUT`  | `/v1/companies/company/{id}/`                                      | v1_companies_company_update                                                      |
| `GET`  | `/v1/jobs/{id}/`                                                   | v1_jobs_read                                                                     |
| `POST` | `/v1/jobs/{id}/run/`                                               | v1_jobs_run                                                                      |
| `GET`  | `/v1/mobile/invites/`                                              | v1_mobile_invites_list                                                           |
| `POST` | `/v1/orders/apply-requests/{apply_request}/dismiss/`               | v1_orders_apply-requests_dismiss_create                                          |
| `POST` | `/v1/orders/contractor-shifts/{id}/{action}-security-check/`       | Manual security check confirmation/rejection by moderator.                       |
| `POST` | `/v1/orders/unitalk/callback/`                                     | v1_orders_unitalk_callback_create                                                |
| `GET`  | `/v1/tags/tags/`                                                   | v1_tags_tags_list                                                                |
| `GET`  | `/v1/tags/tags/{id}/`                                              | v1_tags_tags_read                                                                |
| `GET`  | `/v1/users/contact-person/contractor-analytics/contractor-search/` | Search contractors for analytics filter                                          |
| `GET`  | `/v1/users/contact-person/shift-rating/`                           | Unified 'На оцінку' endpoint for HR and Supervisor.                              |
| `GET`  | `/v1/users/crm/appsflyer/campaigns/`                               | v1_users_crm_appsflyer_campaigns_list                                            |
| `GET`  | `/v1/users/crm/contractor-analytics/contractor-search/`            | Search contractors for analytics filter                                          |
| `PUT`  | `/v1/users/crm/contractors/{id}/`                                  | v1_users_crm_contractors_update                                                  |
| `POST` | `/v1/users/orchestrator/bind/`                                     | v1_users_orchestrator_bind_create                                                |
| `POST` | `/v1/users/orchestrator/candidates/verified/`                      | POST /users/orchestrator/candidates/verified/                                    |
| `GET`  | `/v1/users/orchestrator/clients/{client_id}/`                      | v1_users_orchestrator_clients_read                                               |
| `POST` | `/v1/users/token/logout/`                                          | Invalidate token                                                                 |
| `POST` | `/v1/users/token/refresh/`                                         | Refresh access token                                                             |
| `POST` | `/v1/users/token/verify/`                                          | Verify access or refresh token                                                   |
| `POST` | `/v1/webhooks/appsflyer/`                                          | v1_webhooks_appsflyer_create                                                     |

## v2 (2)

| Method | Path                                 | Summary                          |
| ------ | ------------------------------------ | -------------------------------- |
| `GET`  | `/v2/orders/contractor/shifts/`      | v2_orders_contractor_shifts_list |
| `GET`  | `/v2/orders/contractor/shifts/{id}/` | v2_orders_contractor_shifts_read |

## V2 Orders (4)

| Method | Path                             | Summary                     |
| ------ | -------------------------------- | --------------------------- |
| `GET`  | `/v2/orders/order/feed-filters/` | Feed quick filters (mobile) |
| `GET`  | `/v2/orders/order/open/`         | Open orders (mobile)        |
| `GET`  | `/v2/orders/order/{id}/`         | Get order (mobile)          |
| `GET`  | `/v2/orders/order/{id}/shifts/`  | Get order shifts (mobile)   |

## V2 Shifts (1)

| Method | Path                               | Summary                    |
| ------ | ---------------------------------- | -------------------------- |
| `GET`  | `/v2/orders/contractor/shifts/my/` | Contractor shifts (mobile) |

## WebSocket (4)

| Method | Path                              | Summary                        |
| ------ | --------------------------------- | ------------------------------ |
| `GET`  | `/v1/ws/notifications/`           | List notifications             |
| `POST` | `/v1/ws/notifications/read-all/`  | Mark all notifications as read |
| `POST` | `/v1/ws/notifications/{id}/read/` | Mark notification as read      |
| `POST` | `/v1/ws/publish/`                 | Publish notification to a user |
