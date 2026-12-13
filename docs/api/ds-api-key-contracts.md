# Towork / До Справи (DS) — Key Auth & Cross-System E2E Contracts

Auto-generated from OpenAPI spec. Fields marked with `*` are required.
For any other endpoint, run `npm run api:lookup -- <keyword> --product=ds`.

### `POST /v1/users/login/`

> Login with email & password

- **Request body:** `{ email*: string, password*: string }`

### `POST /v1/users/otp/request/`

- **Request body:** `{ phone*: string, device_type: string (android|ios) }`
- **Response (2xx):** `object`

### `POST /v1/users/otp/verify/`

- **Request body:** `{ phone*: string, otp: string }`
- **Response (2xx):** `object`

### `POST /v1/users/sales-manager/otp/request/`

> Request sales manager OTP

- **Request body:** `{ phone*: string, device_type: string (android|ios) }`
- **Response (2xx):** `object`

### `POST /v1/users/sales-manager/otp/verify/`

> Retrieve sales manager JWT tokens

- **Request body:** `{ phone*: string, otp: string }`
- **Response (2xx):** `{ refresh: string, access: string }`

### `POST /v1/orders/external/`

> Create a company order request

- **Request body:** `{ status: string (not_active), client*: string, short_description: string, category*: string, job_responsibilities: string, order_advantages: array, custom_order_advantages: string, gender: string (any|male|female), age_from: integer, age_to: integer, proposed_candidates: array, custom_proposed_candidates: string, key_requirements: array, custom_key_requirements: string, required_equipment: string, required_documents2: array, experience_requirements2: string, custom_experience_requirements: string, address_url: string, addresses: array, order_time*: array, hourly_rate: string, rate_comments: string, is_lunch_paid: boolean, lunch_duration: integer, lunch_rate: string, form_number: string, is_open: boolean, send_to_p2p: boolean, is_security_check_required: boolean, security_name: string, security_contact: string, exclude_weekends: boolean, name: string, description: string, hiring_reason: string, custom_hiring_reason: string, job_benefits: string, tags: array, basic_requirements: string, critical_absence: string, additional_requirements: string, is_experience_required: boolean, experience_requirements: string, required_documents: array, other_documents: string, order_display_company_name: string, order_display_company_logo: string, id_jooble: string, id_jooble_order: string }`
- **Response (2xx):** `{ id: string, category: string, job_responsibilities: string, order_advantages: array, custom_order_advantages: string, age_from: integer, age_to: integer, gender: string (any|male|female), proposed_candidates: array, custom_proposed_candidates: string, key_requirements: array, custom_key_requirements: string, required_equipment: string, experience_requirements2: ExpirienceRequirement, custom_experience_requirements: string, address_url: string, required_documents2: array, name: string, client*: OrderClient, document: string, description: string, short_description: string, sensitive_description: string, hiring_reason: string, custom_hiring_reason: string, job_benefits: string, tags: array, r2r_tags: array, basic_requirements: string, critical_absence: string, additional_requirements: string, is_experience_required: boolean, experience_requirements: string, hourly_rate: string, rate_comments: string, is_lunch_paid: boolean, lunch_duration: integer, lunch_rate: string, required_documents*: array, other_documents: string, form_number: string, date_start*: string, date_end*: string, categories*: array, shifts*: array, address_dict: string, task_details_url: string, has_sensitive_access: string, attachments*: array, cost_template*: OrderCostTemplate, addresses*: array, status: string (pre_moderation|declined|moderation|active|not_active|paused|…), is_open: boolean, send_to_p2p: boolean, is_security_check_required: boolean, is_viewed_by_sales: boolean, created_by: CreatedBy, moderation_time: string, id_jooble: string, id_jooble_order: string, security_name: string, security_contact: string }`

### `POST /v1/orders/external/{id}/change-status/`

> Change order status

- **Path params:** `id` (string)
- **Request body:** `{ status*: string (pre_moderation|declined|moderation|active|not_active|paused|…), confirm: boolean }`
- **Response (2xx):** `{ id: string, date_start*: string, date_end*: string, count_employees: integer, shift_cost: string, shift_currency: string (USD|EUR|GBP|CAD|AUD|UAH), cost_template: OrderCostTemplate, is_night: boolean }`

### `POST /v1/orders/external/{id}/shifts/`

> Add order shift

- **Path params:** `id` (string)
- **Request body:** `{ date_start*: string, date_end*: string, shift_cost: string, count_employees: integer, integration_slug: string, external_ref: string }`
- **Response (2xx):** `{ id: string, date_start*: string, date_end*: string, count_employees: integer, shift_cost: string, shift_currency: string (USD|EUR|GBP|CAD|AUD|UAH), cost_template: OrderCostTemplate, is_night: boolean }`

### `GET /v1/orders/apply-requests/`

> CRM-ready list of contractor shifts grouped by apply request

- **Query params:** `limit` (integer), `offset` (integer), `date_end_from` (string), `date_end_to` (string), `include_withdrawn` (string)

### `GET /v1/orders/open-shift/{id}/open/`

> Get current contractor open shifts

- **Path params:** `id` (string)
- **Response (2xx):** `Array<{ id: string, order*: Order, contractor*: string, shift: OrderShift, status: string (applied|refused|refused_auto|assigned|rejected|working|…), date_start: string, date_end: string, rate: integer, created_at: string, contractor_comment: string, pause_time*: string, work_time*: string, extra_time*: string, total_time*: string, contractor_time*: string, agent_time*: string, paid_time*: string }>`

### `PATCH /v1/orders/open-shift/{id}/open/`

> Apply or refuse contractor for open shifts

- **Path params:** `id` (string)
- **Request body:** `{ assign: array, refuse: array }`

### `POST /v1/orders/contractor/shifts/apply/`

> Contractor can apply to open shift

- **Request body:** `{ shifts: array, jdp_id: string }`

### `GET /v1/orders/contractor/shifts/my/`

> Contractor shifts

- **Query params:** `limit` (integer), `offset` (integer), `date_start` (string), `date_end` (string), `status` (array), `order_is_open` (boolean), `order_status` (array), `orders` (array)
- **Response (2xx):** `Array<{ id: string, order*: Order, contractor*: string, shift: OrderShift, status: string (applied|refused|refused_auto|assigned|rejected|working|…), date_start: string, date_end: string, rate: integer, created_at: string, contractor_comment: string, pause_time*: string, work_time*: string, extra_time*: string, total_time*: string, contractor_time*: string, agent_time*: string, paid_time*: string }>`

### `POST /v1/orders/contractor/shifts/{id}/transit/`

> Contractor shift transition

- **Path params:** `id` (string)
- **Request body:** `{ trigger*: string (start|reject|pause|resume|stop|report), reason_id: string, control_phone: string }`

### `POST /v1/orders/contractor/shifts/{id}/withdraw/`

> Withdraw one unconfirmed application

- **Path params:** `id` (string)
- **Request body:** `{ reason_id*: string }`

### `POST /v1/orders/contractor-shifts/{id}/{action}-security-check/`

> Manual security check confirmation/rejection by moderator.

- **Path params:** `id` (string), `action` (string)

### `GET /v1/mobile/invites/orders/`

> List invited orders for contractor

- **Query params:** `limit` (integer), `offset` (integer)

### `GET /v1/mobile/invites/{id}/`

> Get invite detail with order and selectable shifts

- **Path params:** `id` (string)

### `PATCH /v1/mobile/invites/{id}/`

> Confirm or reject contractor invite

- **Path params:** `id` (string)
- **Request body:** `{ action*: string (reject|confirm), reject_reason: string, shift_ids: array }`
- **Response (2xx):** `{ invite_id: string, status: string (invited|rejected|confirmed), reject_reason: string, invited_at: string, confirmed_shifts: array }`

### `POST /v1/users/agent/orders/contractor-shift/{contractor_shift_id}/status/`

> Change status contractor shift

- **Path params:** `contractor_shift_id` (string)
- **Request body:** `{ status*: string (agreed|compliance), new_time: string }`
- **Response (2xx):** `{ id: string, contractor: string, shift: string, status: string (applied|refused|refused_auto|assigned|rejected|working|…), reject_reason: string, date_start: string, date_end: string, contractor_date_start: string, contractor_date_end: string, full_name: string, shift_cost: string, shift_currency: string, is_started: string, is_ended: string, is_overdue: string, paid_time: string, to_pay: string, control_rating: integer, confirmation_by: string, confirmation_at: string, confirmation_action: string, control_phone*: string, control_name: string, contractor_phone: string, control_comment: string, pause_time: string, work_time: string, extra_time: string, supervisor: string }`

### `POST /v1/users/supervisor/orders/contractor-shift/{contractor_shift_id}/status/`

> Change status contractor shift

- **Path params:** `contractor_shift_id` (string)
- **Query params:** `scope` (string)
- **Request body:** `{ status*: string (agreed|compliance), new_time: string }`
- **Response (2xx):** `{ id: string, contractor: string, shift: string, status: string (applied|refused|refused_auto|assigned|rejected|working|…), reject_reason: string, date_start: string, date_end: string, contractor_date_start: string, contractor_date_end: string, full_name: string, shift_cost: string, shift_currency: string, is_started: string, is_ended: string, is_overdue: string, paid_time: string, to_pay: string, control_rating: integer, confirmation_by: string, confirmation_at: string, confirmation_action: string, control_phone*: string, control_name: string, contractor_phone: string, control_comment: string, pause_time: string, work_time: string, extra_time: string, supervisor: string }`

### `GET /v1/users/contractor/me/`

> Retrieve contractor settings

- **Response (2xx):** `{ id: string, avatar: string, first_name: string, middle_name: string, last_name: string, email: string, phone: string, tags: array, categories*: array, tax_number: string, iban: string, city_live: string, address_live: string, city_desired: string, district_desired: string, metro_desired: array, gender: string (any|male|female), attachment: string, enable_push_notifications: boolean, enable_push_all_categories: boolean, shift_push_day_before: boolean, shift_push_hour_before: boolean, shift_push_five_min_before_start: boolean, shift_push_five_min_before_end: boolean, accepted_offers_count: string, completed_shifts_count: string, total_earned: string, rating_count: string, rating_avg: string, status: string (unsigned|imported|send_document|verified_document|signed|terminated), source: string (r2r|jooble_response|friend_referral|incoming_call|workua|r2r_cabinet|…), is_registered_by_self: string, is_deletion_requested: string, deletion_requested_at: string, deletion_comment: string, is_archived: string, archived_at: string }`

### `PUT /v1/users/contractor/me/`

> Update contractor settings

- **Request body:** `{ city_live: string, address_live: string, city_desired: string, district_desired: string, metro_desired: array, gender: string (any|male|female), categories: array, enable_push_notifications: boolean, enable_push_all_categories: boolean, shift_push_day_before: boolean, shift_push_hour_before: boolean, shift_push_five_min_before_start: boolean, shift_push_five_min_before_end: boolean }`
- **Response (2xx):** `{ city_live: string, address_live: string, city_desired: string, district_desired: string, metro_desired: array, gender: string (any|male|female), categories: array, enable_push_notifications: boolean, enable_push_all_categories: boolean, shift_push_day_before: boolean, shift_push_hour_before: boolean, shift_push_five_min_before_start: boolean, shift_push_five_min_before_end: boolean }`

### `PATCH /v1/users/contractor/me/`

> Update contractor name/region/categories

- **Request body:** `{ name*: string, region*: string, categories: array, city_live: string, address_live: string, city_desired: string, district_desired: string, metro_desired: array, gender: string (any|male|female) }`
- **Response (2xx):** `{ city_live: string, address_live: string, city_desired: string, district_desired: string, metro_desired: array, gender: string (any|male|female), categories: array, enable_push_notifications: boolean, enable_push_all_categories: boolean, shift_push_day_before: boolean, shift_push_hour_before: boolean, shift_push_five_min_before_start: boolean, shift_push_five_min_before_end: boolean }`

### `GET /v1/users/crm/contractors/`

> List contractors for CRM

- **Query params:** `search` (string), `ordering` (string), `limit` (integer), `offset` (integer), `status` (array), `last_action_type` (array)
- **Response (2xx):** `Array<{ id: string, first_name*: string, last_name*: string, suitable_regions*: array, region*: Region, age: string, gender: string (any|male|female), phone*: string, hourly_rate: string, categories*: array, city_desired: string, district_desired: string, status: string (unsigned|imported|send_document|verified_document|signed|terminated), source: string (r2r|jooble_response|friend_referral|incoming_call|workua|r2r_cabinet|…), last_action: LastAction, last_agent_note: string, contract_date: string, contract_status_changed_at: string, last_app_login_at: string, af_media_source: string, af_campaign: string, af_status: string, af_attributed_at: string, created_at: string, updated_at: string, created_by: CreatedBy, is_registered_by_self: string }>`

### `POST /v1/users/crm/contractors/`

> Create contractor manually in CRM

- **Request body:** `{ phone*: string, first_name*: string, last_name: string, middle_name: string, source: string (r2r|jooble_response|friend_referral|incoming_call|workua|r2r_cabinet|…), gender: string (any|male|female), city_desired: string, categories: array, has_viber: boolean, has_whatsapp: boolean, has_telegram: boolean, initial_note: string }`
- **Response (2xx):** `{ id: string, first_name*: string, middle_name*: string, last_name*: string, rating_count: string, rating_avg: string, birthday: string, age: string, gender: string (any|male|female), contractor_languages*: array, categories*: array, phone*: string, has_viber: boolean, has_whatsapp: boolean, has_telegram: boolean, contact_phones*: array, email*: string, tax_number: string, iban: string, cv_path: string, region*: Region, suitable_regions*: array, hourly_rate: string, salary: string, driver_licenses2: array, desired_schedules*: array, metro_desired: array, city_live: string, address_live: string, city_desired: string, district_desired: string, description: string, status: string (unsigned|imported|send_document|verified_document|signed|terminated), source: string (r2r|jooble_response|friend_referral|incoming_call|workua|r2r_cabinet|…), contract_status_changed_at: string, last_app_login_at: string, created_at: string, created_by: CreatedBy, avatar: string, attachment: string, about_me: string, currency: string, language: string, will_work_abroad: boolean, will_relocate: boolean, salary_period: string, driver_experience: string, is_visible: boolean, certificates: object, employment_types: object, avatar_path: string, r2r_order_id: integer, call_centre_comment: string, tags: string, files*: array, passport*: Passport, dubidoc_document*: array, work_experiences*: array, driver_licenses*: array, educations*: array, desired_sentinels*: array, accepted_offers_count: string, completed_shifts_count: string, total_earned: string, enable_push_notifications: boolean, enable_push_all_categories: boolean, shift_push_day_before: boolean, shift_push_hour_before: boolean, shift_push_five_min_before_start: boolean, shift_push_five_min_before_end: boolean, approved_companies: string, is_registered_by_self: string, unitalk_calls*: array, appsflyer: object }`
