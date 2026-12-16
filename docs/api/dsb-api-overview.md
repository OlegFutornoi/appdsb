# До Справи Бізнес (DSB) API Catalog (DEV)

- **Base URL:** `https://dev-business.dospravy.com.ua/api`
- **Auth:** `Authorization: Bearer <token>`
- **Coverage:** 244 paths, 314 operations, 241 schemas
- **Inspect any endpoint schema:** `npm run api:lookup -- <path-or-keyword> [--product=dsb]`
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
| `GET`  | `/v1/categories/categories/` | List categories       |
| `POST` | `/v1/categories/categories/` | Create a new category |

## Company (20)

| Method   | Path                                                                 | Summary                                           |
| -------- | -------------------------------------------------------------------- | ------------------------------------------------- |
| `GET`    | `/v1/companies/client-types/`                                        | List active client types                          |
| `GET`    | `/v1/companies/company/`                                             | Get list of companies                             |
| `POST`   | `/v1/companies/company/`                                             | Create a new company                              |
| `GET`    | `/v1/companies/company/autocomplete/`                                | Search companies by name (autocomplete)           |
| `GET`    | `/v1/companies/company/external/{id}/`                               | Business portal: user profile and client UI flags |
| `GET`    | `/v1/companies/company/{client_id}/contacts/`                        | List company contacts (HR and supervisors)        |
| `POST`   | `/v1/companies/company/{client_id}/contacts/`                        | Create company contact (HR or supervisor)         |
| `GET`    | `/v1/companies/company/{client_id}/contacts/{id}/`                   | Retrieve company contact                          |
| `PUT`    | `/v1/companies/company/{client_id}/contacts/{id}/`                   | Replace company contact                           |
| `PATCH`  | `/v1/companies/company/{client_id}/contacts/{id}/`                   | Update company contact                            |
| `DELETE` | `/v1/companies/company/{client_id}/contacts/{id}/`                   | Delete company contact                            |
| `GET`    | `/v1/companies/company/{id}/`                                        | Get company details                               |
| `PATCH`  | `/v1/companies/company/{id}/`                                        | Partially update a company                        |
| `DELETE` | `/v1/companies/company/{id}/`                                        | Soft-delete a company (location)                  |
| `POST`   | `/v1/companies/company/{id}/add_contacts/`                           | Add contact person for a company                  |
| `GET`    | `/v1/companies/company/{id}/category-prices/`                        | List filial category hourly rates                 |
| `PUT`    | `/v1/companies/company/{id}/category-prices/`                        | Replace filial category hourly rates              |
| `GET`    | `/v1/companies/company/{id}/contractor-shift/{contractor_shift_id}/` | Get contractor shift detail for a company order   |
| `GET`    | `/v1/companies/company/{id}/order-cities/`                           | List cities for company orders filter             |
| `GET`    | `/v1/companies/company/{id}/orders/`                                 | List orders for a company                         |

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

## Contractor (14)

| Method   | Path                                                         | Summary                                          |
| -------- | ------------------------------------------------------------ | ------------------------------------------------ |
| `POST`   | `/v1/users/contractor/`                                      | Create new contractor                            |
| `GET`    | `/v1/users/contractor/by-order/`                             | Get contractors prioritized by relation to order |
| `GET`    | `/v1/users/contractor/documents/`                            | v1_users_contractor_documents_read               |
| `POST`   | `/v1/users/contractor/documents/`                            | v1_users_contractor_documents_create             |
| `DELETE` | `/v1/users/contractor/documents/{document_id}/`              | v1_users_contractor_delete_document              |
| `GET`    | `/v1/users/contractor/me/`                                   | Retrieve contractor settings                     |
| `PUT`    | `/v1/users/contractor/me/`                                   | Update contractor settings                       |
| `PATCH`  | `/v1/users/contractor/me/`                                   | Update contractor name/region/categories         |
| `POST`   | `/v1/users/contractor/me/add_termination_comment/`           | v1_users_contractor_me_add_termination_comment   |
| `POST`   | `/v1/users/contractor/me/request_deletion/`                  | Request account deletion                         |
| `POST`   | `/v1/users/contractor/otp/request/`                          | Request contractor OTP                           |
| `POST`   | `/v1/users/contractor/otp/verify/`                           | Retrieve contractor JWT tokens                   |
| `GET`    | `/v1/users/contractor/{id}/download_document/{document_id}/` | v1_users_contractor_download_document            |
| `PUT`    | `/v1/users/contractor/{id}/update_categories/`               | Update contractor categories                     |

## Contractor -> Passport (3)

| Method | Path                                         | Summary                                                 |
| ------ | -------------------------------------------- | ------------------------------------------------------- |
| `GET`  | `/v1/users/contractor/{id}/passport/`        | Get contractor passport                                 |
| `POST` | `/v1/users/contractor/{id}/passport/`        | Create or update contractor passport                    |
| `POST` | `/v1/users/contractor/{id}/passport/verify/` | Verify contractor passport and send document to dubidoc |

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

## CRM (20)

| Method   | Path                                          | Summary                                                      |
| -------- | --------------------------------------------- | ------------------------------------------------------------ |
| `GET`    | `/v1/users/crm/contractor-analytics/`         | Get contractor analytics                                     |
| `GET`    | `/v1/users/crm/contractor-analytics/export/`  | Export contractor analytics                                  |
| `GET`    | `/v1/users/crm/contractor-analytics/summary/` | Get contractor analytics summary                             |
| `GET`    | `/v1/users/crm/contractors/`                  | List contractors for CRM                                     |
| `POST`   | `/v1/users/crm/contractors/`                  | Create contractor manually in CRM                            |
| `GET`    | `/v1/users/crm/contractors/agents/`           | List CRM agents for contractor filters                       |
| `GET`    | `/v1/users/crm/contractors/check-name/`       | Check for existing contractors with the same name            |
| `GET`    | `/v1/users/crm/contractors/check-phone/`      | Check phone availability for CRM contractor create           |
| `GET`    | `/v1/users/crm/contractors/cities/`           | Distinct desired cities for CRM contractor filters           |
| `GET`    | `/v1/users/crm/contractors/locations/`        | Catalog locations for CRM contractor create/edit and filters |
| `PATCH`  | `/v1/users/crm/contractors/red-flags/`        | Update a set of red flags to contractor                      |
| `PATCH`  | `/v1/users/crm/contractors/set-approval/`     | Set approval status for client-contractor relationship       |
| `GET`    | `/v1/users/crm/contractors/{id}/`             | Retrieve contractor by ID                                    |
| `PATCH`  | `/v1/users/crm/contractors/{id}/`             | Partially update contractor                                  |
| `DELETE` | `/v1/users/crm/contractors/{id}/`             | Delete contractor                                            |
| `GET`    | `/v1/users/crm/contractors/{id}/audit-log/`   | Contractor field audit log                                   |
| `GET`    | `/v1/users/crm/contractors/{id}/history/`     | Contractor work history                                      |
| `GET`    | `/v1/users/crm/contractors/{id}/notes/`       | List contractor agent notes                                  |
| `POST`   | `/v1/users/crm/contractors/{id}/notes/`       | Add contractor agent note                                    |
| `GET`    | `/v1/users/portal-features/`                  | Get portal feature flags                                     |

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

## CRM > Portal > HR / Supervisor (6)

| Method  | Path                                         | Summary                                       |
| ------- | -------------------------------------------- | --------------------------------------------- |
| `GET`   | `/v1/users/contact-person/contractors/`      | List workers of the HR or supervisor location |
| `POST`  | `/v1/users/contact-person/contractors/`      | Add a worker to this location                 |
| `PATCH` | `/v1/users/contact-person/contractors/{id}/` | Update worker phone                           |
| `GET`   | `/v1/users/supervisor/contractors/`          | List workers of the HR or supervisor location |
| `POST`  | `/v1/users/supervisor/contractors/`          | Add a worker to this location                 |
| `PATCH` | `/v1/users/supervisor/contractors/{id}/`     | Update worker phone                           |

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

## External Orders (1)

| Method | Path                                    | Summary                                   |
| ------ | --------------------------------------- | ----------------------------------------- |
| `PUT`  | `/v1/orders/external/store-promotions/` | Import monthly store promotions (partner) |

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

## Open Orders (6)

| Method  | Path                                     | Summary                                                      |
| ------- | ---------------------------------------- | ------------------------------------------------------------ |
| `GET`   | `/v1/orders/apply-requests/`             | CRM-ready list of contractor shifts grouped by apply request |
| `GET`   | `/v1/orders/open-shift/{id}/chronology/` | Contractor response-card chronology                          |
| `GET`   | `/v1/orders/open-shift/{id}/history/`    | Get contractor aggregated shift history                      |
| `GET`   | `/v1/orders/open-shift/{id}/open/`       | Get current contractor open shifts                           |
| `PATCH` | `/v1/orders/open-shift/{id}/open/`       | Apply or refuse contractor for open shifts                   |
| `GET`   | `/v1/orders/shift-refuse-reasons/`       | Shift refuse reasons picker (Agent/HR)                       |

## Orders (31)

| Method   | Path                                          | Summary                                             |
| -------- | --------------------------------------------- | --------------------------------------------------- |
| `GET`    | `/v1/orders/complete-reason/`                 | Complete reasons list.                              |
| `GET`    | `/v1/orders/crm/agent/order/{id}/`            | Get order details for CRM agent (HR-shaped payload) |
| `GET`    | `/v1/orders/expirience-requirements/`         | Experience requirements list.                       |
| `POST`   | `/v1/orders/external/`                        | Create a company order request                      |
| `GET`    | `/v1/orders/external/addresses/`              | Previous order addresses for current company        |
| `GET`    | `/v1/orders/external/{id}/`                   | Get order details for HR/HR-supervisor              |
| `PATCH`  | `/v1/orders/external/{id}/`                   | Update an existing order request                    |
| `POST`   | `/v1/orders/external/{id}/archive/`           | Archive order                                       |
| `POST`   | `/v1/orders/external/{id}/change-status/`     | Change order status                                 |
| `POST`   | `/v1/orders/external/{id}/shifts/`            | Add order shift                                     |
| `PUT`    | `/v1/orders/external/{id}/shifts/{shift_id}/` | Update order shift                                  |
| `DELETE` | `/v1/orders/external/{id}/shifts/{shift_id}/` | Delete order shift                                  |
| `GET`    | `/v1/orders/key-requirements/`                | Key requirements list.                              |
| `GET`    | `/v1/orders/order-advantages/`                | Order advantages list.                              |
| `GET`    | `/v1/orders/order-search-reason/`             | Order search reasons list.                          |
| `GET`    | `/v1/orders/order/`                           | Orders list (role-scoped)                           |
| `GET`    | `/v1/orders/order/my/`                        | User orders                                         |
| `GET`    | `/v1/orders/order/open/`                      | Open orders                                         |
| `GET`    | `/v1/orders/order/{id}/`                      | Get order                                           |
| `POST`   | `/v1/orders/order/{id}/clone/`                | Clone an order                                      |
| `GET`    | `/v1/orders/order/{id}/invites/`              | List contractor invites for order                   |
| `POST`   | `/v1/orders/order/{id}/invites/`              | Send contractor invite push for order               |
| `GET`    | `/v1/orders/order/{id}/matched-contractors/`  | List matched contractors for order                  |
| `GET`    | `/v1/orders/order/{id}/shifts/`               | Get shifts for the order                            |
| `GET`    | `/v1/orders/pause-reason/`                    | Pause reasons list.                                 |
| `GET`    | `/v1/orders/proposed-candidates/`             | Proposed candidates list.                           |
| `GET`    | `/v1/orders/required-documents/`              | Required documents list.                            |
| `GET`    | `/v1/orders/required-documents2/`             | Required documents 2 list.                          |
| `GET`    | `/v1/orders/store-promotions/`                | List store promotions (cabinet)                     |
| `PUT`    | `/v1/orders/store-promotions/`                | Replace store promotions (cabinet)                  |
| `POST`   | `/v1/orders/store-promotions/import/`         | Import store promotions from a file (cabinet)       |

## Partner — Location work permits (3)

| Method  | Path                                      | Summary                                           |
| ------- | ----------------------------------------- | ------------------------------------------------- |
| `GET`   | `/v1/partner/location-work-permits/`      | List location work permits                        |
| `GET`   | `/v1/partner/location-work-permits/{id}/` | Get location work permit (claims new → pending)   |
| `PATCH` | `/v1/partner/location-work-permits/{id}/` | Confirm, claim, or decline a location work permit |

## Partner — Shift events (1)

| Method | Path                        | Summary                                   |
| ------ | --------------------------- | ----------------------------------------- |
| `POST` | `/v1/partner/shift-events/` | Apply an external shift snapshot (#22776) |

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

| Method | Path                                          | Summary                                               |
| ------ | --------------------------------------------- | ----------------------------------------------------- |
| `GET`  | `/v1/orders/contractor/shifts/`               | Contractor shifts list (without restrictions for now) |
| `POST` | `/v1/orders/contractor/shifts/apply/`         | Contractor can apply to open shift                    |
| `GET`  | `/v1/orders/contractor/shifts/current/`       | Current contractor shift                              |
| `GET`  | `/v1/orders/contractor/shifts/my/`            | Contractor shifts                                     |
| `POST` | `/v1/orders/contractor/shifts/withdraw/`      | Withdraw every applied shift from one apply request   |
| `GET`  | `/v1/orders/contractor/shifts/{id}/`          | Get shift                                             |
| `POST` | `/v1/orders/contractor/shifts/{id}/add-time/` | Add extra time                                        |
| `GET`  | `/v1/orders/contractor/shifts/{id}/qr/`       | Get code data by QR code link                         |
| `POST` | `/v1/orders/contractor/shifts/{id}/qr/`       | Confirm shift by QR code link                         |
| `POST` | `/v1/orders/contractor/shifts/{id}/rate/`     | Rate contractor shift                                 |
| `POST` | `/v1/orders/contractor/shifts/{id}/transit/`  | Contractor shift transition                           |
| `POST` | `/v1/orders/contractor/shifts/{id}/withdraw/` | Withdraw one application                              |

## Site settings (1)

| Method | Path                 | Summary            |
| ------ | -------------------- | ------------------ |
| `GET`  | `/v1/site_settings/` | Read site settings |

## Supervisor (1)

| Method | Path                       | Summary                     |
| ------ | -------------------------- | --------------------------- |
| `GET`  | `/v1/users/supervisor/me/` | Retrieve supervisor profile |

## Telegram (8)

| Method | Path                                        | Summary                                                 |
| ------ | ------------------------------------------- | ------------------------------------------------------- |
| `POST` | `/v1/orders/telegram/`                      | Create an order from the Telegram bot                   |
| `GET`  | `/v1/orders/telegram/addresses/`            | Previous order addresses for the Telegram bot           |
| `GET`  | `/v1/orders/telegram/categories/`           | Search approved leaf categories for the Telegram bot    |
| `GET`  | `/v1/orders/telegram/dictionaries/`         | Order form dictionaries for the Telegram bot            |
| `GET`  | `/v1/orders/telegram/templates/{order_id}/` | Order template for Telegram bot (copy previous vacancy) |
| `GET`  | `/v1/orders/telegram/vacancies/`            | Unique company vacancies for the Telegram bot           |
| `POST` | `/v1/users/telegram/link/`                  | Link a Telegram chat to a user (bot)                    |
| `POST` | `/v1/users/telegram/miniapp-auth/`          | Authenticate the Mini App via Telegram initData         |

## Tenant Admin (16)

| Method   | Path                                          | Summary                                                                              |
| -------- | --------------------------------------------- | ------------------------------------------------------------------------------------ |
| `GET`    | `/v1/tenants/api-keys/`                       | List partner ApiKeys for the active tenant                                           |
| `POST`   | `/v1/tenants/api-keys/`                       | Create a partner ApiKey                                                              |
| `DELETE` | `/v1/tenants/api-keys/{id}/`                  | Revoke a partner ApiKey                                                              |
| `GET`    | `/v1/tenants/billing/`                        | Pricing tiers and current-month billing                                              |
| `GET`    | `/v1/tenants/billing/snapshots/`              | List monthly billing snapshots                                                       |
| `GET`    | `/v1/tenants/billing/snapshots/{id}/`         | Get a monthly billing snapshot with its contractors                                  |
| `GET`    | `/v1/tenants/billing/snapshots/{id}/invoice/` | Download the invoice (рахунок) of a monthly billing snapshot                         |
| `GET`    | `/v1/tenants/billing/snapshots/{id}/report/`  | Download the report (звіт) of a monthly billing snapshot with its active contractors |
| `GET`    | `/v1/tenants/me/`                             | Get the active tenant                                                                |
| `PATCH`  | `/v1/tenants/me/`                             | Update the active tenant                                                             |
| `GET`    | `/v1/tenants/members/`                        | List members of the active tenant                                                    |
| `PATCH`  | `/v1/tenants/members/{id}/`                   | Update member is_admin or is_active                                                  |
| `GET`    | `/v1/users/tenant-admin/me/`                  | Get tenant admin profile                                                             |
| `PATCH`  | `/v1/users/tenant-admin/me/`                  | Update tenant admin profile                                                          |
| `POST`   | `/v1/users/tenant-admin/otp/request/`         | Request tenant admin OTP                                                             |
| `POST`   | `/v1/users/tenant-admin/otp/verify/`          | Retrieve tenant admin JWT tokens                                                     |

## Tenant Admin Dashboard (34)

| Method | Path                                              | Summary                                              |
| ------ | ------------------------------------------------- | ---------------------------------------------------- |
| `GET`  | `/v1/tenants/dashboard/`                          | Dashboard overview                                   |
| `POST` | `/v1/tenants/dashboard/`                          | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/daily/`                    | Dashboard daily series                               |
| `POST` | `/v1/tenants/dashboard/daily/`                    | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/filters/`                  | Dashboard location filter options                    |
| `POST` | `/v1/tenants/dashboard/filters/`                  | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/locations/`                | Dashboard locations table                            |
| `POST` | `/v1/tenants/dashboard/locations/`                | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/locations/export/`         | Store activity Excel report                          |
| `POST` | `/v1/tenants/dashboard/locations/export/`         | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/outcomes/`                 | Dashboard confirmed assignment outcomes              |
| `POST` | `/v1/tenants/dashboard/outcomes/`                 | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/outcomes/export/`          | Confirmed assignment outcomes — Excel export         |
| `POST` | `/v1/tenants/dashboard/outcomes/export/`          | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/pending/`                  | Dashboard pending applies                            |
| `POST` | `/v1/tenants/dashboard/pending/`                  | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/people/`                   | Dashboard people aggregates                          |
| `POST` | `/v1/tenants/dashboard/people/`                   | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/people/categories/`        | People install rates by category                     |
| `POST` | `/v1/tenants/dashboard/people/categories/`        | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/people/categories/export/` | People install rates by category — Excel export      |
| `POST` | `/v1/tenants/dashboard/people/categories/export/` | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/people/locations/`         | People install rates by location                     |
| `POST` | `/v1/tenants/dashboard/people/locations/`         | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/people/locations/export/`  | People install rates by location — Excel export      |
| `POST` | `/v1/tenants/dashboard/people/locations/export/`  | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/people/staff/`             | Dashboard roster staff list                          |
| `POST` | `/v1/tenants/dashboard/people/staff/`             | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/people/staff/export/`      | Roster staff list — Excel export                     |
| `POST` | `/v1/tenants/dashboard/people/staff/export/`      | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/ratings/`                  | Dashboard ratings distribution and comments          |
| `POST` | `/v1/tenants/dashboard/ratings/`                  | Same dashboard read as GET, filters in the JSON body |
| `GET`  | `/v1/tenants/dashboard/stores-report/`            | Store activity report                                |
| `POST` | `/v1/tenants/dashboard/stores-report/`            | Same dashboard read as GET, filters in the JSON body |

## Tenant Promo Campaigns (9)

| Method   | Path                                              | Summary                      |
| -------- | ------------------------------------------------- | ---------------------------- |
| `GET`    | `/v1/tenants/promo-campaigns/`                    | List promo campaigns         |
| `POST`   | `/v1/tenants/promo-campaigns/`                    | Create promo campaign        |
| `GET`    | `/v1/tenants/promo-campaigns/{id}/`               | Get promo campaign           |
| `PATCH`  | `/v1/tenants/promo-campaigns/{id}/`               | Update promo campaign        |
| `DELETE` | `/v1/tenants/promo-campaigns/{id}/`               | Delete promo campaign        |
| `POST`   | `/v1/tenants/promo-campaigns/{id}/activate/`      | Enable promo campaign        |
| `POST`   | `/v1/tenants/promo-campaigns/{id}/deactivate/`    | Disable promo campaign       |
| `GET`    | `/v1/tenants/promo-campaigns/{id}/report/`        | Promo campaign report        |
| `GET`    | `/v1/tenants/promo-campaigns/{id}/report/export/` | Promo campaign report (xlsx) |

## Tenant refuse reasons (5)

| Method   | Path                                     | Summary                                      |
| -------- | ---------------------------------------- | -------------------------------------------- |
| `GET`    | `/v1/tenants/shift-refuse-reasons/`      | List shift refuse reasons (TenantAdmin)      |
| `POST`   | `/v1/tenants/shift-refuse-reasons/`      | Create shift refuse reason                   |
| `GET`    | `/v1/tenants/shift-refuse-reasons/{id}/` | Retrieve one shift refuse reason             |
| `PATCH`  | `/v1/tenants/shift-refuse-reasons/{id}/` | Update shift refuse reason                   |
| `DELETE` | `/v1/tenants/shift-refuse-reasons/{id}/` | Deactivate shift refuse reason (soft delete) |

## Tenants (16)

| Method   | Path                                                                          | Summary                                                                                   |
| -------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `GET`    | `/v1/tenants/`                                                                | List tenants for current user                                                             |
| `POST`   | `/v1/tenants/`                                                                | Register a tenant (anonymous, OTP-gated)                                                  |
| `POST`   | `/v1/tenants/active/`                                                         | Switch active tenant                                                                      |
| `GET`    | `/v1/tenants/categories/allowlist/`                                           | List tenant category allowlist                                                            |
| `PUT`    | `/v1/tenants/categories/allowlist/`                                           | Replace tenant category allowlist                                                         |
| `POST`   | `/v1/tenants/categories/specialization-branches/`                             | Create a private branch under a shared trunk                                              |
| `PATCH`  | `/v1/tenants/categories/specialization-branches/{branch_id}/`                 | Rename and/or move own private branch                                                     |
| `DELETE` | `/v1/tenants/categories/specialization-branches/{branch_id}/`                 | Delete own empty private branch                                                           |
| `GET`    | `/v1/tenants/categories/specialization-parents/`                              | Trunk→branch structure tree for TA create/move (shared + own private branches; no leaves) |
| `GET`    | `/v1/tenants/categories/specializations/`                                     | List specializations with location counts                                                 |
| `POST`   | `/v1/tenants/categories/specializations/`                                     | Create a private specialization for the active tenant                                     |
| `POST`   | `/v1/tenants/categories/specializations/active/`                              | Enable or disable specialization cells in one request                                     |
| `PATCH`  | `/v1/tenants/categories/specializations/{category_id}/`                       | Rename, reparent, and/or set external_id on own private specialization                    |
| `DELETE` | `/v1/tenants/categories/specializations/{category_id}/`                       | Delete own private specialization                                                         |
| `GET`    | `/v1/tenants/categories/specializations/{category_id}/locations/`             | List filial rates for one specialization                                                  |
| `PUT`    | `/v1/tenants/categories/specializations/{category_id}/locations/{client_id}/` | Upsert one filial rate for a specialization                                               |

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

## v1 (21)

| Method | Path                                                               | Summary                                                                                            |
| ------ | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `PUT`  | `/v1/companies/company/{id}/`                                      | v1_companies_company_update                                                                        |
| `GET`  | `/v1/jobs/{id}/`                                                   | v1_jobs_read                                                                                       |
| `POST` | `/v1/jobs/{id}/run/`                                               | v1_jobs_run                                                                                        |
| `GET`  | `/v1/mobile/invites/`                                              | v1_mobile_invites_list                                                                             |
| `POST` | `/v1/orders/unitalk/callback/`                                     | v1_orders_unitalk_callback_create                                                                  |
| `GET`  | `/v1/support-bot/contractors/resolve/`                             | GET /api/v1/support-bot/contractors/resolve/?phone=... — is this number a contractor or a manager? |
| `GET`  | `/v1/support-bot/contractors/shifts/`                              | v1_support-bot_contractors_shifts_list                                                             |
| `GET`  | `/v1/tags/tags/`                                                   | v1_tags_tags_list                                                                                  |
| `GET`  | `/v1/tags/tags/{id}/`                                              | v1_tags_tags_read                                                                                  |
| `POST` | `/v1/tenants/staff/`                                               | v1_tenants_staff_create                                                                            |
| `GET`  | `/v1/users/contact-person/contractor-analytics/contractor-search/` | Search contractors for analytics filter                                                            |
| `GET`  | `/v1/users/contact-person/onboarding/`                             | v1_users_contact-person_onboarding_read                                                            |
| `POST` | `/v1/users/contact-person/onboarding/`                             | v1_users_contact-person_onboarding_create                                                          |
| `GET`  | `/v1/users/contact-person/shift-rating/`                           | Unified 'На оцінку' endpoint for HR and Supervisor.                                                |
| `GET`  | `/v1/users/crm/contractor-analytics/contractor-search/`            | Search contractors for analytics filter                                                            |
| `PUT`  | `/v1/users/crm/contractors/{id}/`                                  | v1_users_crm_contractors_update                                                                    |
| `GET`  | `/v1/users/supervisor/onboarding/`                                 | v1_users_supervisor_onboarding_read                                                                |
| `POST` | `/v1/users/supervisor/onboarding/`                                 | v1_users_supervisor_onboarding_create                                                              |
| `POST` | `/v1/users/token/logout/`                                          | Invalidate token                                                                                   |
| `POST` | `/v1/users/token/refresh/`                                         | Refresh access token                                                                               |
| `POST` | `/v1/users/token/verify/`                                          | Verify access or refresh token                                                                     |

## v2 (2)

| Method | Path                                 | Summary                          |
| ------ | ------------------------------------ | -------------------------------- |
| `GET`  | `/v2/orders/contractor/shifts/`      | v2_orders_contractor_shifts_list |
| `GET`  | `/v2/orders/contractor/shifts/{id}/` | v2_orders_contractor_shifts_read |

## V2 Orders (3)

| Method | Path                            | Summary                   |
| ------ | ------------------------------- | ------------------------- |
| `GET`  | `/v2/orders/order/open/`        | Open orders (mobile)      |
| `GET`  | `/v2/orders/order/{id}/`        | Get order (mobile)        |
| `GET`  | `/v2/orders/order/{id}/shifts/` | Get order shifts (mobile) |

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
