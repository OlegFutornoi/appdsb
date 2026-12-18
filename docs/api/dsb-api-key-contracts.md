# До Справи Бізнес (DSB) — Key Auth & Cross-System E2E Contracts

Auto-generated from OpenAPI spec. Fields marked with `*` are required.
For any other endpoint, run `npm run api:lookup -- <keyword> --product=dsb`.

### `POST /v1/users/login/`

> Login with email & password

- **Request body:** `{ email*: string, password*: string }`

### `POST /v1/users/otp/request/`

- **Request body:** `{ phone*: string, device_type: string (android|ios) }`
- **Response (2xx):** `object`

### `POST /v1/users/otp/verify/`

- **Request body:** `{ phone*: string, otp: string }`
- **Response (2xx):** `object`

### `GET /v1/tenants/me/`

> Get the active tenant

- **Query params:** `limit` (integer), `offset` (integer)
- **Response (2xx):** `{ id: string, name*: string, description: string, logo: string, prefix_order_names: boolean, use_tenant_categories: boolean, include_unrelated_contractors_in_matching: boolean, allow_zero_rates: boolean, show_rates: boolean, rate_placeholder_text: string, is_active: boolean, is_demo: boolean, created_at: string, updated_at: string }`

### `PATCH /v1/tenants/me/`

> Update the active tenant

- **Request body:** `{ id: string, name*: string, description: string, logo: string, prefix_order_names: boolean, use_tenant_categories: boolean, include_unrelated_contractors_in_matching: boolean, allow_zero_rates: boolean, show_rates: boolean, rate_placeholder_text: string, is_active: boolean, is_demo: boolean, created_at: string, updated_at: string }`
- **Response (2xx):** `{ id: string, name*: string, description: string, logo: string, prefix_order_names: boolean, use_tenant_categories: boolean, include_unrelated_contractors_in_matching: boolean, allow_zero_rates: boolean, show_rates: boolean, rate_placeholder_text: string, is_active: boolean, is_demo: boolean, created_at: string, updated_at: string }`

### `GET /v1/tenants/billing/snapshots/`

> List monthly billing snapshots

- **Query params:** `limit` (integer), `offset` (integer)
- **Response (2xx):** `{ count*: integer, next: string, previous: string, results*: array }`

### `GET /v1/tenants/billing/snapshots/{id}/`

> Get a monthly billing snapshot with its contractors

- **Path params:** `id` (string)
- **Response (2xx):** `{ id: string, period: string, invoice_number: integer, active_contractors_count: integer, pricing_tiers_snapshot: object, applied_tier: string, price_per_contractor: string, price_currency: string, amount: string, nbu_rate: string, nbu_rate_date: string, amount_uah: string, vat_uah: string, total_uah: string, payment_status: string (unpaid|paid), invoice_url: string, report_url: string, contractors: array }`

### `GET /v1/tenants/dashboard/locations/`

> Dashboard locations table

- **Query params:** `date_from` (string), `date_to` (string), `client` (array)
- **Response (2xx):** `{ results*: array, totals*: LocationTotals }`

### `POST /v1/tenants/dashboard/locations/`

> Same dashboard read as GET, filters in the JSON body

- **Request body:** `{ date_from: string, date_to: string, client: array, limit: integer, offset: integer, search: string, ordering: string }`

### `GET /v1/tenants/dashboard/people/`

> Dashboard people aggregates

- **Query params:** `date_from` (string), `date_to` (string), `client` (array)
- **Response (2xx):** `{ as_of*: string, kpis*: PeopleKpis, by_location*: array, by_category*: array }`

### `POST /v1/tenants/dashboard/people/`

> Same dashboard read as GET, filters in the JSON body

- **Request body:** `{ date_from: string, date_to: string, client: array, limit: integer, offset: integer, search: string, ordering: string }`

### `GET /v1/tenants/dashboard/people/locations/`

> People install rates by location

- **Query params:** `date_from` (string), `date_to` (string), `client` (array)
- **Response (2xx):** `Array<{ client*: DashboardClientRef, supervisor_name*: string, installed*: integer, total*: integer, has_shifts_in_period*: boolean }>`

### `POST /v1/tenants/dashboard/people/locations/`

> Same dashboard read as GET, filters in the JSON body

- **Request body:** `{ date_from: string, date_to: string, client: array, limit: integer, offset: integer, search: string, ordering: string }`

### `GET /v1/tenants/dashboard/people/categories/`

> People install rates by category

- **Query params:** `date_from` (string), `date_to` (string), `client` (array)
- **Response (2xx):** `Array<{ category_id*: string, name*: string, installed*: integer, total*: integer }>`

### `POST /v1/tenants/dashboard/people/categories/`

> Same dashboard read as GET, filters in the JSON body

- **Request body:** `{ date_from: string, date_to: string, client: array, limit: integer, offset: integer, search: string, ordering: string }`

### `GET /v1/tenants/dashboard/outcomes/`

> Dashboard confirmed assignment outcomes

- **Query params:** `limit` (integer), `offset` (integer), `date_from` (string), `date_to` (string), `client` (array)
- **Response (2xx):** `Array<{ contractor_shift_id*: string, contractor_id*: string, full_name*: string, client*: DashboardClientRef, category_name*: string, shift_start*: string, outcome*: string, status*: string }>`

### `POST /v1/tenants/dashboard/outcomes/`

> Same dashboard read as GET, filters in the JSON body

- **Request body:** `{ date_from: string, date_to: string, client: array, limit: integer, offset: integer, search: string, ordering: string }`

### `POST /v1/orders/external/`

> Create a company order request

- **Request body:** `{ status: string (not_active), client*: string, short_description: string, category*: string, job_responsibilities: string, order_advantages: array, custom_order_advantages: string, gender: string (any|male|female), age_from: integer, age_to: integer, proposed_candidates: array, custom_proposed_candidates: string, key_requirements: array, custom_key_requirements: string, required_equipment: string, required_documents2: array, experience_requirements2: string, custom_experience_requirements: string, address_url: string, addresses: array, order_time*: array, hourly_rate: string, rate_comments: string, form_number: string, is_open: boolean, send_to_p2p: boolean, exclude_weekends: boolean, name: string, description: string, hiring_reason: string, custom_hiring_reason: string, job_benefits: string, tags: array, basic_requirements: string, critical_absence: string, additional_requirements: string, is_experience_required: boolean, experience_requirements: string, required_documents: array, other_documents: string }`
- **Response (2xx):** `{ id: string, category: string, job_responsibilities: string, order_advantages: array, custom_order_advantages: string, age_from: integer, age_to: integer, gender: string (any|male|female), proposed_candidates: array, custom_proposed_candidates: string, key_requirements: array, custom_key_requirements: string, required_equipment: string, experience_requirements2: ExpirienceRequirement, custom_experience_requirements: string, address_url: string, required_documents2: array, name: string, client*: Client, document: string, description: string, short_description: string, sensitive_description: string, hiring_reason: string, custom_hiring_reason: string, job_benefits: string, tags: array, r2r_tags: array, basic_requirements: string, critical_absence: string, additional_requirements: string, is_experience_required: boolean, experience_requirements: string, hourly_rate: string, is_hot_offer: boolean, promo_hourly_rate: string, rate_comments: string, required_documents*: array, other_documents: string, form_number: string, date_start*: string, date_end*: string, categories*: array, shifts*: array, address_dict: string, task_details_url: string, has_sensitive_access: string, attachments*: array, cost_template*: OrderCostTemplate, addresses*: array, status: string (pre_moderation|declined|moderation|active|not_active|paused|…), is_open: boolean, send_to_p2p: boolean, is_viewed_by_sales: boolean, external_shift_control: boolean, created_by: CreatedBy, moderation_time: string }`

### `POST /v1/orders/external/{id}/change-status/`

> Change order status

- **Path params:** `id` (string)
- **Request body:** `{ status*: string (pre_moderation|declined|moderation|active|not_active|paused|…) }`
- **Response (2xx):** `{ id: string, date_start*: string, date_end*: string, count_employees: integer, shift_cost: string, is_promo_rate: boolean, shift_currency: string (USD|EUR|GBP|CAD|AUD|UAH), cost_template: OrderCostTemplate }`

### `POST /v1/orders/contractor/shifts/apply/`

> Contractor can apply to open shift

- **Request body:** `{ shifts: array }`

### `POST /v1/orders/contractor/shifts/{id}/transit/`

> Contractor shift transition

- **Path params:** `id` (string)
- **Request body:** `{ trigger*: string (start|reject|pause|resume|stop|report), reason_id: string, control_phone: string }`
