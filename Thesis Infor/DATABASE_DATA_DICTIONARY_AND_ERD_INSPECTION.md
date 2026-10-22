# Database Data Dictionary and ERD Inspection

- **Database:** `ecommerce_mini`
- **Connection inspected:** `127.0.0.1:3308` using project `.env`
- **Inspection type:** READ-ONLY metadata and sample SELECT queries only
- **Generated at:** 2026-09-12 14:45:26 UTC
- **Business context:** Blue Boy Shop e-commerce/POS thesis system. No supplier/source module is present or required.

## Tables Enumerated

| # | Table | Rows | Purpose |
|---:|-------|-----:|---------|
| 1 | `activity_logs` | 49 | General audit trail for admin/staff/system actions such as product, order, payment check, user, and category events. |
| 2 | `cache` | 0 | Laravel cache key/value storage. |
| 3 | `cache_locks` | 0 | Laravel cache lock storage for atomic locks. |
| 4 | `carts` | 19 | Shopping cart header records linked to authenticated users. |
| 5 | `cart_items` | 8 | Products and selected options currently held inside carts. |
| 6 | `categories` | 7 | Product category catalog used to group products. |
| 7 | `customers` | 15 | Customer profile table linked one-to-one with users for contact/address profile data. |
| 8 | `failed_jobs` | 0 | Laravel failed queue job records. |
| 9 | `jobs` | 0 | Laravel queued job records. |
| 10 | `job_batches` | 0 | Laravel batch job metadata. |
| 11 | `migrations` | 35 | Laravel migration history table. |
| 12 | `orders` | 67 | Customer order header records including customer snapshot, payment method, totals, status, and payment check fields. |
| 13 | `order_items` | 111 | Line items for each order, preserving product snapshot, selected variants/options, quantity, and sale price. |
| 14 | `password_otps` | 0 | Password reset one-time-code records and throttling state. |
| 15 | `password_reset_tokens` | 0 | Laravel password reset token records keyed by email. |
| 16 | `personal_access_tokens` | 105 | Laravel Sanctum API access tokens for authenticated users. |
| 17 | `products` | 44 | Product catalog with category, pricing, stock, media, and variant option fields. |
| 18 | `product_images` | 9 | Additional gallery/detail images for products. |
| 19 | `sessions` | 0 | Laravel session storage table. |
| 20 | `stock_movements` | 8 | Structured stock history records for initial stock, add stock, sale deduction, restore, and future manual adjustments. |
| 21 | `users` | 19 | Authentication accounts for admin, staff, and customer roles. |

## Data Dictionary

### TABLE: `ACTIVITY_LOGS`

- **Actual table name:** `activity_logs`
- **Purpose:** General audit trail for admin/staff/system actions such as product, order, payment check, user, and category events.
- **Row count at inspection:** 49
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | 1 |
| `admin_id` | bigint(20) unsigned | Yes | NULL | No | No | - | No | Application-level actor/admin user identifier for audit logs. | 2 |
| `target_user_id` | bigint(20) unsigned | Yes | NULL | No | No | - | No | Application-level target user identifier for audit logs. | 1 |
| `action` | varchar(255) | No | NULL | No | No | - | No | Activity log action code. | delete |
| `description` | text | Yes | NULL | No | No | - | No | Longer descriptive text. | Deleted user: admin@gmail.com |
| `created_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was created. | 2026-04-27 16:06:51 |
| `updated_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was last updated. | 2026-04-27 16:06:51 |
| `deleted_at` | timestamp | Yes | NULL | No | No | - | No | Soft delete timestamp; NULL means active/not deleted. | NULL |

**Indexes / Constraints**

- `PRIMARY` (PRIMARY KEY, BTREE): `id`

**Foreign Keys**

- No database-enforced foreign keys found.

### TABLE: `CACHE`

- **Actual table name:** `cache`
- **Purpose:** Laravel cache key/value storage.
- **Row count at inspection:** 0
- **Primary key:** `key`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `key` | varchar(255) | No | NULL | Yes | No | - | No | Cache/session key. | - |
| `value` | mediumtext | No | NULL | No | No | - | No | Cache value. | - |
| `expiration` | int(11) | No | NULL | No | No | - | No | Expiration timestamp/integer. | - |

**Indexes / Constraints**

- `cache_expiration_index` (INDEX, BTREE): `expiration`
- `PRIMARY` (PRIMARY KEY, BTREE): `key`

**Foreign Keys**

- No database-enforced foreign keys found.

### TABLE: `CACHE_LOCKS`

- **Actual table name:** `cache_locks`
- **Purpose:** Laravel cache lock storage for atomic locks.
- **Row count at inspection:** 0
- **Primary key:** `key`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `key` | varchar(255) | No | NULL | Yes | No | - | No | Cache/session key. | - |
| `owner` | varchar(255) | No | NULL | No | No | - | No | Data field used by the application. | - |
| `expiration` | int(11) | No | NULL | No | No | - | No | Expiration timestamp/integer. | - |

**Indexes / Constraints**

- `cache_locks_expiration_index` (INDEX, BTREE): `expiration`
- `PRIMARY` (PRIMARY KEY, BTREE): `key`

**Foreign Keys**

- No database-enforced foreign keys found.

### TABLE: `CARTS`

- **Actual table name:** `carts`
- **Purpose:** Shopping cart header records linked to authenticated users.
- **Row count at inspection:** 19
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | 1 |
| `user_id` | bigint(20) unsigned | No | NULL | No | Yes | users.id | No | References the related user account when constrained or used by the application. | 2 |
| `created_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was created. | 2026-04-27 16:20:57 |
| `updated_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was last updated. | 2026-04-27 16:20:57 |

**Indexes / Constraints**

- `carts_user_id_foreign` (INDEX, BTREE): `user_id`
- `PRIMARY` (PRIMARY KEY, BTREE): `id`

**Foreign Keys**

- `carts_user_id_foreign`: `user_id` → `users`.`id` (ON DELETE CASCADE, ON UPDATE RESTRICT)

### TABLE: `CART_ITEMS`

- **Actual table name:** `cart_items`
- **Purpose:** Products and selected options currently held inside carts.
- **Row count at inspection:** 8
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | 15 |
| `cart_id` | bigint(20) unsigned | No | NULL | No | Yes | carts.id | No | References the related shopping cart. | 8 |
| `product_id` | bigint(20) unsigned | No | NULL | No | Yes | products.id | No | References the related product. | 3 |
| `quantity` | int(11) | No | 1 | No | No | - | No | Quantity of product in a cart/order line. | 1 |
| `selected_color` | varchar(255) | Yes | NULL | No | No | - | No | Selected color variant/option snapshot. | NULL |
| `selected_size` | varchar(255) | Yes | NULL | No | No | - | No | Selected size variant/option snapshot. | NULL |
| `selected_cm` | varchar(255) | Yes | NULL | No | No | - | No | Selected centimeter/measurement option snapshot. | NULL |
| `selected_storage` | varchar(255) | Yes | NULL | No | No | - | No | Selected storage/size option snapshot. | NULL |
| `selected_ram` | varchar(255) | Yes | NULL | No | No | - | No | Selected RAM option snapshot. | NULL |
| `selected_screen_size` | varchar(255) | Yes | NULL | No | No | - | No | Selected screen size option snapshot. | NULL |
| `created_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was created. | 2026-04-29 09:54:53 |
| `updated_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was last updated. | 2026-04-29 09:54:53 |

**Indexes / Constraints**

- `cart_items_cart_product_lookup_index` (INDEX, BTREE): `cart_id`, `product_id`
- `cart_items_product_id_foreign` (INDEX, BTREE): `product_id`
- `PRIMARY` (PRIMARY KEY, BTREE): `id`

**Foreign Keys**

- `cart_items_cart_id_foreign`: `cart_id` → `carts`.`id` (ON DELETE CASCADE, ON UPDATE RESTRICT)
- `cart_items_product_id_foreign`: `product_id` → `products`.`id` (ON DELETE CASCADE, ON UPDATE RESTRICT)

### TABLE: `CATEGORIES`

- **Actual table name:** `categories`
- **Purpose:** Product category catalog used to group products.
- **Row count at inspection:** 7
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | 1 |
| `name` | varchar(255) | No | NULL | No | No | - | No | Human-readable name. | Smart Phone |
| `description` | text | Yes | NULL | No | No | - | No | Longer descriptive text. | Good |
| `image` | varchar(255) | Yes | NULL | No | No | - | No | Main image path. | categories/YPmYUwPfkiXd6UM2TXw4qJuHbKf8WMvuMQmOQqQQ.webp |
| `deleted_at` | timestamp | Yes | NULL | No | No | - | No | Soft delete timestamp; NULL means active/not deleted. | 2026-05-12 09:03:37 |
| `created_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was created. | NULL |
| `updated_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was last updated. | 2026-05-12 09:03:37 |

**Indexes / Constraints**

- `PRIMARY` (PRIMARY KEY, BTREE): `id`

**Foreign Keys**

- No database-enforced foreign keys found.

### TABLE: `CUSTOMERS`

- **Actual table name:** `customers`
- **Purpose:** Customer profile table linked one-to-one with users for contact/address profile data.
- **Row count at inspection:** 15
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | 1 |
| `user_id` | bigint(20) unsigned | No | NULL | No | Yes | users.id | Yes | References the related user account when constrained or used by the application. | 6 |
| `phone` | varchar(255) | Yes | NULL | No | No | - | No | Customer phone number. | 075***44 |
| `telegram_number` | varchar(255) | Yes | NULL | No | No | - | No | Customer Telegram phone/number contact. | NULL |
| `telegram_username` | varchar(255) | Yes | NULL | No | No | - | No | Customer Telegram username contact. | NULL |
| `default_billing_address` | text | Yes | NULL | No | No | - | No | Default billing address in the customer profile. | NULL |
| `default_shipping_address` | text | Yes | NULL | No | No | - | No | Default shipping address in the customer profile. | NULL |
| `city` | varchar(255) | Yes | NULL | No | No | - | No | City value for address/profile. | NULL |
| `province` | varchar(255) | Yes | NULL | No | No | - | No | Province value for address/profile. | NULL |
| `postal_code` | varchar(50) | Yes | NULL | No | No | - | No | Postal code value for address/profile. | NULL |
| `created_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was created. | 2026-09-11 02:40:19 |
| `updated_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was last updated. | 2026-09-11 02:40:19 |

**Indexes / Constraints**

- `customers_user_id_unique` (UNIQUE INDEX, BTREE): `user_id`
- `PRIMARY` (PRIMARY KEY, BTREE): `id`

**Foreign Keys**

- `customers_user_id_foreign`: `user_id` → `users`.`id` (ON DELETE CASCADE, ON UPDATE RESTRICT)

### TABLE: `FAILED_JOBS`

- **Actual table name:** `failed_jobs`
- **Purpose:** Laravel failed queue job records.
- **Row count at inspection:** 0
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | - |
| `uuid` | varchar(255) | No | NULL | No | No | - | Yes | Unique identifier string. | - |
| `connection` | text | No | NULL | No | No | - | No | Data field used by the application. | - |
| `queue` | text | No | NULL | No | No | - | No | Data field used by the application. | - |
| `payload` | longtext | No | NULL | No | No | - | No | Serialized queue/session/cache payload. | - |
| `exception` | longtext | No | NULL | No | No | - | No | Exception text for failed job. | - |
| `failed_at` | timestamp | No | current_timestamp() | No | No | - | No | Data field used by the application. | - |

**Indexes / Constraints**

- `failed_jobs_uuid_unique` (UNIQUE INDEX, BTREE): `uuid`
- `PRIMARY` (PRIMARY KEY, BTREE): `id`

**Foreign Keys**

- No database-enforced foreign keys found.

### TABLE: `JOBS`

- **Actual table name:** `jobs`
- **Purpose:** Laravel queued job records.
- **Row count at inspection:** 0
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | - |
| `queue` | varchar(255) | No | NULL | No | No | - | No | Data field used by the application. | - |
| `payload` | longtext | No | NULL | No | No | - | No | Serialized queue/session/cache payload. | - |
| `attempts` | tinyint(3) unsigned | No | NULL | No | No | - | No | Number of queue attempts. | - |
| `reserved_at` | int(10) unsigned | Yes | NULL | No | No | - | No | Queue timestamp when job was reserved. | - |
| `available_at` | int(10) unsigned | No | NULL | No | No | - | No | Queue timestamp when job becomes available. | - |
| `created_at` | int(10) unsigned | No | NULL | No | No | - | No | Timestamp when the record was created. | - |

**Indexes / Constraints**

- `jobs_queue_index` (INDEX, BTREE): `queue`
- `PRIMARY` (PRIMARY KEY, BTREE): `id`

**Foreign Keys**

- No database-enforced foreign keys found.

### TABLE: `JOB_BATCHES`

- **Actual table name:** `job_batches`
- **Purpose:** Laravel batch job metadata.
- **Row count at inspection:** 0
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | varchar(255) | No | NULL | Yes | No | - | No | Primary identifier for the record. | - |
| `name` | varchar(255) | No | NULL | No | No | - | No | Human-readable name. | - |
| `total_jobs` | int(11) | No | NULL | No | No | - | No | Data field used by the application. | - |
| `pending_jobs` | int(11) | No | NULL | No | No | - | No | Data field used by the application. | - |
| `failed_jobs` | int(11) | No | NULL | No | No | - | No | Data field used by the application. | - |
| `failed_job_ids` | longtext | No | NULL | No | No | - | No | Data field used by the application. | - |
| `options` | mediumtext | Yes | NULL | No | No | - | No | Data field used by the application. | - |
| `cancelled_at` | int(11) | Yes | NULL | No | No | - | No | Data field used by the application. | - |
| `created_at` | int(11) | No | NULL | No | No | - | No | Timestamp when the record was created. | - |
| `finished_at` | int(11) | Yes | NULL | No | No | - | No | Data field used by the application. | - |

**Indexes / Constraints**

- `PRIMARY` (PRIMARY KEY, BTREE): `id`

**Foreign Keys**

- No database-enforced foreign keys found.

### TABLE: `MIGRATIONS`

- **Actual table name:** `migrations`
- **Purpose:** Laravel migration history table.
- **Row count at inspection:** 35
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | int(10) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | 21 |
| `migration` | varchar(255) | No | NULL | No | No | - | No | Data field used by the application. | 0001_01_01_000000_create_users_table |
| `batch` | int(11) | No | NULL | No | No | - | No | Data field used by the application. | 1 |

**Indexes / Constraints**

- `PRIMARY` (PRIMARY KEY, BTREE): `id`

**Foreign Keys**

- No database-enforced foreign keys found.

### TABLE: `ORDERS`

- **Actual table name:** `orders`
- **Purpose:** Customer order header records including customer snapshot, payment method, totals, status, and payment check fields.
- **Row count at inspection:** 67
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | 1 |
| `user_id` | bigint(20) unsigned | Yes | NULL | No | Yes | users.id | No | References the related user account when constrained or used by the application. | 4 |
| `customer_name` | varchar(255) | No | NULL | No | No | - | No | Customer name snapshot stored on the order. | Soem Chhunlong |
| `customer_phone` | varchar(255) | No | NULL | No | No | - | No | Customer phone snapshot stored on the order. | 087***40 |
| `customer_address` | text | No | NULL | No | No | - | No | Customer address snapshot stored on the order. | St 102 St 109 |
| `customer_email` | varchar(255) | Yes | NULL | No | No | - | No | Customer email snapshot stored on the order. | NULL |
| `telegram_number` | varchar(255) | Yes | NULL | No | No | - | No | Customer Telegram phone/number contact. | NULL |
| `telegram_username` | varchar(255) | Yes | NULL | No | No | - | No | Customer Telegram username contact. | NULL |
| `billing_address` | text | Yes | NULL | No | No | - | No | Billing address snapshot for an order. | NULL |
| `shipping_address` | text | Yes | NULL | No | No | - | No | Shipping address snapshot for an order. | NULL |
| `city` | varchar(255) | Yes | NULL | No | No | - | No | City value for address/profile. | NULL |
| `province` | varchar(255) | Yes | NULL | No | No | - | No | Province value for address/profile. | NULL |
| `postal_code` | varchar(50) | Yes | NULL | No | No | - | No | Postal code value for address/profile. | NULL |
| `delivery_note` | text | Yes | NULL | No | No | - | No | Delivery note entered by customer/admin. | NULL |
| `order_notes` | text | Yes | NULL | No | No | - | No | Order note text. | NULL |
| `shipping_method` | varchar(255) | Yes | NULL | No | No | - | No | Selected shipping method value. | NULL |
| `shipping_fee` | decimal(10,2) | No | 0.00 | No | No | - | No | Shipping fee charged for order. | 0.00 |
| `payment_method` | varchar(255) | Yes | NULL | No | No | - | No | Payment method value selected during checkout. | NULL |
| `subtotal_amount` | decimal(10,2) | No | 0.00 | No | No | - | No | Order subtotal before shipping. | 0.00 |
| `total_amount` | decimal(10,2) | No | NULL | No | No | - | No | Final order total amount. | 20.00 |
| `status` | varchar(255) | No | 'pending' | No | No | - | No | Order/status value such as pending, completed, or cancelled. | completed |
| `is_checked` | tinyint(1) | No | 0 | No | No | - | No | Payment checked flag. | 1 |
| `checked_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when payment was checked. | 2026-05-09 11:26:12 |
| `checked_by` | bigint(20) unsigned | Yes | NULL | No | Yes | users.id | No | User ID of the admin/staff member who checked payment. | 7 |
| `created_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was created. | 2026-04-27 16:09:05 |
| `updated_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was last updated. | 2026-05-09 11:26:12 |

**Indexes / Constraints**

- `orders_checked_by_foreign` (INDEX, BTREE): `checked_by`
- `orders_user_id_foreign` (INDEX, BTREE): `user_id`
- `PRIMARY` (PRIMARY KEY, BTREE): `id`

**Foreign Keys**

- `orders_checked_by_foreign`: `checked_by` → `users`.`id` (ON DELETE SET NULL, ON UPDATE RESTRICT)
- `orders_user_id_foreign`: `user_id` → `users`.`id` (ON DELETE CASCADE, ON UPDATE RESTRICT)

### TABLE: `ORDER_ITEMS`

- **Actual table name:** `order_items`
- **Purpose:** Line items for each order, preserving product snapshot, selected variants/options, quantity, and sale price.
- **Row count at inspection:** 111
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | 1 |
| `order_id` | bigint(20) unsigned | No | NULL | No | Yes | orders.id | No | References the related order. | 1 |
| `product_id` | bigint(20) unsigned | No | NULL | No | Yes | products.id | No | References the related product. | 2 |
| `product_name` | varchar(255) | Yes | NULL | No | No | - | No | Product name snapshot stored on cart/order line. | Iphone 17 Promax |
| `product_code` | varchar(255) | Yes | NULL | No | No | - | No | Product code/SKU snapshot stored on cart/order line. | NULL |
| `quantity` | int(11) | No | NULL | No | No | - | No | Quantity of product in a cart/order line. | 1 |
| `selected_color` | varchar(255) | Yes | NULL | No | No | - | No | Selected color variant/option snapshot. | NULL |
| `selected_size` | varchar(255) | Yes | NULL | No | No | - | No | Selected size variant/option snapshot. | NULL |
| `selected_cm` | varchar(255) | Yes | NULL | No | No | - | No | Selected centimeter/measurement option snapshot. | NULL |
| `selected_storage` | varchar(255) | Yes | NULL | No | No | - | No | Selected storage/size option snapshot. | NULL |
| `selected_ram` | varchar(255) | Yes | NULL | No | No | - | No | Selected RAM option snapshot. | NULL |
| `selected_screen_size` | varchar(255) | Yes | NULL | No | No | - | No | Selected screen size option snapshot. | NULL |
| `price` | decimal(10,2) | No | NULL | No | No | - | No | Current selling price for the product or sale line item. | 20.00 |
| `created_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was created. | 2026-04-27 16:09:05 |
| `updated_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was last updated. | 2026-04-27 16:09:05 |

**Indexes / Constraints**

- `order_items_order_id_foreign` (INDEX, BTREE): `order_id`
- `order_items_product_id_foreign` (INDEX, BTREE): `product_id`
- `PRIMARY` (PRIMARY KEY, BTREE): `id`

**Foreign Keys**

- `order_items_order_id_foreign`: `order_id` → `orders`.`id` (ON DELETE CASCADE, ON UPDATE RESTRICT)
- `order_items_product_id_foreign`: `product_id` → `products`.`id` (ON DELETE CASCADE, ON UPDATE RESTRICT)

### TABLE: `PASSWORD_OTPS`

- **Actual table name:** `password_otps`
- **Purpose:** Password reset one-time-code records and throttling state.
- **Row count at inspection:** 0
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | - |
| `email` | varchar(255) | No | NULL | No | No | - | No | Email address used for login or contact. | - |
| `code` | varchar(255) | No | NULL | No | No | - | No | Data field used by the application. | - |
| `expires_at` | timestamp | No | current_timestamp() | No | No | - | No | Expiration timestamp. | - |
| `created_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was created. | - |
| `updated_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was last updated. | - |
| `attempts` | int(11) | No | 1 | No | No | - | No | Number of queue attempts. | - |

**Indexes / Constraints**

- `password_otps_email_index` (INDEX, BTREE): `email`
- `PRIMARY` (PRIMARY KEY, BTREE): `id`

**Foreign Keys**

- No database-enforced foreign keys found.

### TABLE: `PASSWORD_RESET_TOKENS`

- **Actual table name:** `password_reset_tokens`
- **Purpose:** Laravel password reset token records keyed by email.
- **Row count at inspection:** 0
- **Primary key:** `email`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `email` | varchar(255) | No | NULL | Yes | No | - | No | Email address used for login or contact. | - |
| `token` | varchar(255) | No | NULL | No | No | - | No | Data field used by the application. | - |
| `created_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was created. | - |

**Indexes / Constraints**

- `PRIMARY` (PRIMARY KEY, BTREE): `email`

**Foreign Keys**

- No database-enforced foreign keys found.

### TABLE: `PERSONAL_ACCESS_TOKENS`

- **Actual table name:** `personal_access_tokens`
- **Purpose:** Laravel Sanctum API access tokens for authenticated users.
- **Row count at inspection:** 105
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | 1 |
| `tokenable_type` | varchar(255) | No | NULL | No | No | - | No | Data field used by the application. | [hidden] |
| `tokenable_id` | bigint(20) unsigned | No | NULL | No | No | - | No | Identifier column used by the application; no database FK constraint was found unless marked FK. | [hidden] |
| `name` | varchar(255) | No | NULL | No | No | - | No | Human-readable name. | auth-token |
| `token` | varchar(64) | No | NULL | No | No | - | Yes | Data field used by the application. | [hidden] |
| `abilities` | text | Yes | NULL | No | No | - | No | Data field used by the application. | ["*"] |
| `last_used_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when token/session was last used. | 2026-04-27 15:32:50 |
| `expires_at` | timestamp | Yes | NULL | No | No | - | No | Expiration timestamp. | NULL |
| `created_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was created. | 2026-04-27 15:25:05 |
| `updated_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was last updated. | 2026-04-27 15:32:50 |

**Indexes / Constraints**

- `personal_access_tokens_tokenable_type_tokenable_id_index` (INDEX, BTREE): `tokenable_type`, `tokenable_id`
- `personal_access_tokens_token_unique` (UNIQUE INDEX, BTREE): `token`
- `PRIMARY` (PRIMARY KEY, BTREE): `id`

**Foreign Keys**

- No database-enforced foreign keys found.

### TABLE: `PRODUCTS`

- **Actual table name:** `products`
- **Purpose:** Product catalog with category, pricing, stock, media, and variant option fields.
- **Row count at inspection:** 44
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | 1 |
| `category_id` | bigint(20) unsigned | No | NULL | No | Yes | categories.id | No | References the product category. | 1 |
| `name` | varchar(255) | No | NULL | No | No | - | No | Human-readable name. | Iphone 16 promax |
| `description` | text | Yes | NULL | No | No | - | No | Longer descriptive text. | Best selling in cambodia |
| `overview` | text | Yes | NULL | No | No | - | No | Product overview/detail text. | NULL |
| `colors` | varchar(255) | Yes | NULL | No | No | - | No | Available product colors stored as text. | NULL |
| `storage_options` | varchar(255) | Yes | NULL | No | No | - | No | Available size/storage option text depending on product type. | NULL |
| `ram_options` | varchar(255) | Yes | NULL | No | No | - | No | Available RAM option text for applicable products. | NULL |
| `screen_size_options` | varchar(255) | Yes | NULL | No | No | - | No | Available screen size option text for applicable products. | NULL |
| `display` | varchar(255) | Yes | NULL | No | No | - | No | Data field used by the application. | NULL |
| `chipset` | varchar(255) | Yes | NULL | No | No | - | No | Data field used by the application. | NULL |
| `memory` | varchar(255) | Yes | NULL | No | No | - | No | Data field used by the application. | NULL |
| `main_camera` | varchar(255) | Yes | NULL | No | No | - | No | Data field used by the application. | NULL |
| `selfie_camera` | varchar(255) | Yes | NULL | No | No | - | No | Data field used by the application. | NULL |
| `battery` | varchar(255) | Yes | NULL | No | No | - | No | Data field used by the application. | NULL |
| `weight` | varchar(255) | Yes | NULL | No | No | - | No | Data field used by the application. | NULL |
| `model` | varchar(255) | Yes | NULL | No | No | - | No | Product code, model, or SKU value. | NULL |
| `warranty` | varchar(255) | Yes | NULL | No | No | - | No | Data field used by the application. | NULL |
| `price` | decimal(10,2) | No | NULL | No | No | - | No | Current selling price for the product or sale line item. | 10.00 |
| `original_price` | decimal(10,2) | Yes | NULL | No | No | - | No | Optional reference/original price shown separately from selling price. | 11.00 |
| `purchase_cost` | decimal(10,2) | Yes | NULL | No | No | - | No | Purchase cost recorded for product or movement; used for stock/profit reporting when reliable. | NULL |
| `stock` | int(11) | No | 0 | No | No | - | No | Current product stock quantity. | 8 |
| `image` | varchar(255) | Yes | NULL | No | No | - | No | Main image path. | products/t1lZTDzAYhblObA6wfN0HpAYAo5Hp5TAOpp1sRTs.webp |
| `detail_image_1` | varchar(255) | Yes | NULL | No | No | - | No | Fixed detail image path 1. | products/details/IynvFIdo7ab8fuWXc741ZnaT2LI2vGLZxTVgPWog.webp |
| `detail_image_2` | varchar(255) | Yes | NULL | No | No | - | No | Fixed detail image path 2. | NULL |
| `detail_image_3` | varchar(255) | Yes | NULL | No | No | - | No | Fixed detail image path 3. | NULL |
| `video` | varchar(255) | Yes | NULL | No | No | - | No | Optional product video path. | NULL |
| `deleted_at` | timestamp | Yes | NULL | No | No | - | No | Soft delete timestamp; NULL means active/not deleted. | 2026-05-20 14:33:29 |
| `created_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was created. | 2026-04-27 16:05:03 |
| `updated_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was last updated. | 2026-05-20 14:33:29 |
| `is_active` | tinyint(1) | No | 1 | No | No | - | No | Product visibility/active flag. | 1 |

**Indexes / Constraints**

- `PRIMARY` (PRIMARY KEY, BTREE): `id`
- `products_category_id_foreign` (INDEX, BTREE): `category_id`

**Foreign Keys**

- `products_category_id_foreign`: `category_id` → `categories`.`id` (ON DELETE CASCADE, ON UPDATE RESTRICT)

### TABLE: `PRODUCT_IMAGES`

- **Actual table name:** `product_images`
- **Purpose:** Additional gallery/detail images for products.
- **Row count at inspection:** 9
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | 1 |
| `product_id` | bigint(20) unsigned | No | NULL | No | Yes | products.id | No | References the related product. | 1 |
| `image` | varchar(255) | No | NULL | No | No | - | No | Main image path. | products/gallery/OwpwFDyO2CGQj9j9BvGLABefA8Wj7uSX4RyTlRrA.webp |
| `created_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was created. | 2026-04-27 16:05:03 |
| `updated_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was last updated. | 2026-04-27 16:05:03 |

**Indexes / Constraints**

- `PRIMARY` (PRIMARY KEY, BTREE): `id`
- `product_images_product_id_foreign` (INDEX, BTREE): `product_id`

**Foreign Keys**

- `product_images_product_id_foreign`: `product_id` → `products`.`id` (ON DELETE CASCADE, ON UPDATE RESTRICT)

### TABLE: `SESSIONS`

- **Actual table name:** `sessions`
- **Purpose:** Laravel session storage table.
- **Row count at inspection:** 0
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | varchar(255) | No | NULL | Yes | No | - | No | Primary identifier for the record. | - |
| `user_id` | bigint(20) unsigned | Yes | NULL | No | No | - | No | References the related user account when constrained or used by the application. | - |
| `ip_address` | varchar(45) | Yes | NULL | No | No | - | No | Data field used by the application. | - |
| `user_agent` | text | Yes | NULL | No | No | - | No | Data field used by the application. | - |
| `payload` | longtext | No | NULL | No | No | - | No | Serialized queue/session/cache payload. | - |
| `last_activity` | int(11) | No | NULL | No | No | - | No | Data field used by the application. | - |

**Indexes / Constraints**

- `PRIMARY` (PRIMARY KEY, BTREE): `id`
- `sessions_last_activity_index` (INDEX, BTREE): `last_activity`
- `sessions_user_id_index` (INDEX, BTREE): `user_id`

**Foreign Keys**

- No database-enforced foreign keys found.

### TABLE: `STOCK_MOVEMENTS`

- **Actual table name:** `stock_movements`
- **Purpose:** Structured stock history records for initial stock, add stock, sale deduction, restore, and future manual adjustments.
- **Row count at inspection:** 8
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | 1 |
| `product_id` | bigint(20) unsigned | No | NULL | No | Yes | products.id | No | References the related product. | 45 |
| `user_id` | bigint(20) unsigned | Yes | NULL | No | Yes | users.id | No | References the related user account when constrained or used by the application. | 7 |
| `order_id` | bigint(20) unsigned | Yes | NULL | No | Yes | orders.id | No | References the related order. | NULL |
| `type` | varchar(255) | No | NULL | No | No | - | No | Stock movement type or tokenable model type depending on table. | add_stock |
| `quantity_change` | int(11) | No | NULL | No | No | - | No | Signed stock quantity change; negative for sale, positive for restore/add stock. | 1 |
| `stock_before` | int(11) | No | NULL | No | No | - | No | Stock quantity before the movement. | 30 |
| `stock_after` | int(11) | No | NULL | No | No | - | No | Stock quantity after the movement. | 31 |
| `purchase_cost` | decimal(10,2) | Yes | NULL | No | No | - | No | Purchase cost recorded for product or movement; used for stock/profit reporting when reliable. | NULL |
| `note` | text | Yes | NULL | No | No | - | No | Optional explanatory note. | Added 1 stock to product #45: LA Digi Camo Green Cap. 999 |
| `created_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was created. | 2026-09-10 08:59:10 |
| `updated_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was last updated. | 2026-09-10 08:59:10 |

**Indexes / Constraints**

- `PRIMARY` (PRIMARY KEY, BTREE): `id`
- `stock_movements_order_id_foreign` (INDEX, BTREE): `order_id`
- `stock_movements_product_id_created_at_index` (INDEX, BTREE): `product_id`, `created_at`
- `stock_movements_type_created_at_index` (INDEX, BTREE): `type`, `created_at`
- `stock_movements_user_id_foreign` (INDEX, BTREE): `user_id`

**Foreign Keys**

- `stock_movements_order_id_foreign`: `order_id` → `orders`.`id` (ON DELETE SET NULL, ON UPDATE RESTRICT)
- `stock_movements_product_id_foreign`: `product_id` → `products`.`id` (ON DELETE CASCADE, ON UPDATE RESTRICT)
- `stock_movements_user_id_foreign`: `user_id` → `users`.`id` (ON DELETE SET NULL, ON UPDATE RESTRICT)

### TABLE: `USERS`

- **Actual table name:** `users`
- **Purpose:** Authentication accounts for admin, staff, and customer roles.
- **Row count at inspection:** 19
- **Primary key:** `id`

| Field Name | Data Type | Allow Null | Default Value | PK | FK | References | Unique | Description | Example |
| ---------- | --------- | ---------- | ------------- | -- | -- | ---------- | ------ | ----------- | ------- |
| `id` | bigint(20) unsigned | No | NULL | Yes | No | - | No | Primary identifier for the record. | 2 |
| `name` | varchar(255) | No | NULL | No | No | - | No | Human-readable name. | Admin |
| `email` | varchar(255) | No | NULL | No | No | - | Yes | Email address used for login or contact. | ad***@gmail.com |
| `role` | varchar(255) | No | 'user' | No | No | - | No | Application role such as admin, staff, or customer. | admin |
| `reset_attempts` | int(11) | No | 0 | No | No | - | No | Number of password reset attempts. | 0 |
| `reset_locked_until` | timestamp | Yes | NULL | No | No | - | No | Timestamp until which reset attempts are locked. | NULL |
| `email_verified_at` | timestamp | Yes | NULL | No | No | - | No | Data field used by the application. | NULL |
| `password` | varchar(255) | No | NULL | No | No | - | No | Hashed account password. | [hidden] |
| `remember_token` | varchar(100) | Yes | NULL | No | No | - | No | Laravel remember-me token. | NULL |
| `created_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was created. | 2026-04-27 15:24:25 |
| `updated_at` | timestamp | Yes | NULL | No | No | - | No | Timestamp when the record was last updated. | 2026-08-20 01:03:24 |

**Indexes / Constraints**

- `PRIMARY` (PRIMARY KEY, BTREE): `id`
- `users_email_unique` (UNIQUE INDEX, BTREE): `email`

**Foreign Keys**

- No database-enforced foreign keys found.

## Table Relationships

| Parent Table | Parent PK | Child Table | Child FK | Cardinality | Relationship | ON DELETE | ON UPDATE |
| ------------ | --------- | ----------- | -------- | ----------- | ------------ | --------- | --------- |
| `users` | `id` | `carts` | `user_id` | 1:N | `users` has many `carts` record(s); child references parent through `user_id`. | CASCADE | RESTRICT |
| `carts` | `id` | `cart_items` | `cart_id` | 1:N | `carts` has many `cart_items` record(s); child references parent through `cart_id`. | CASCADE | RESTRICT |
| `products` | `id` | `cart_items` | `product_id` | 1:N | `products` has many `cart_items` record(s); child references parent through `product_id`. | CASCADE | RESTRICT |
| `users` | `id` | `customers` | `user_id` | 1:1 | `users` has one `customers` record(s); child references parent through `user_id`. | CASCADE | RESTRICT |
| `users` | `id` | `orders` | `checked_by` | 1:N | `users` has many `orders` record(s); child references parent through `checked_by`. | SET NULL | RESTRICT |
| `users` | `id` | `orders` | `user_id` | 1:N | `users` has many `orders` record(s); child references parent through `user_id`. | CASCADE | RESTRICT |
| `orders` | `id` | `order_items` | `order_id` | 1:N | `orders` has many `order_items` record(s); child references parent through `order_id`. | CASCADE | RESTRICT |
| `products` | `id` | `order_items` | `product_id` | 1:N | `products` has many `order_items` record(s); child references parent through `product_id`. | CASCADE | RESTRICT |
| `categories` | `id` | `products` | `category_id` | 1:N | `categories` has many `products` record(s); child references parent through `category_id`. | CASCADE | RESTRICT |
| `products` | `id` | `product_images` | `product_id` | 1:N | `products` has many `product_images` record(s); child references parent through `product_id`. | CASCADE | RESTRICT |
| `orders` | `id` | `stock_movements` | `order_id` | 1:N | `orders` has many `stock_movements` record(s); child references parent through `order_id`. | SET NULL | RESTRICT |
| `products` | `id` | `stock_movements` | `product_id` | 1:N | `products` has many `stock_movements` record(s); child references parent through `product_id`. | CASCADE | RESTRICT |
| `users` | `id` | `stock_movements` | `user_id` | 1:N | `users` has many `stock_movements` record(s); child references parent through `user_id`. | SET NULL | RESTRICT |

## Application-Level Relationships Without Database FK

| Parent Table | Parent Key | Child Table | Child Column | Note |
| ------------ | ---------- | ----------- | ------------ | ---- |
| `users` | `id` | `activity_logs` | `admin_id` | `application-level relationship / no database FK` |
| `users` | `id` | `activity_logs` | `target_user_id` | `application-level relationship / no database FK` |
| `users` | `id` | `sessions` | `user_id` | `application-level relationship / no database FK` |

## ERD Specification

### ACTIVITY_LOGS
- PK: `id`
- FK: None database-enforced

### CACHE
- PK: `key`
- FK: None database-enforced

### CACHE_LOCKS
- PK: `key`
- FK: None database-enforced

### CARTS
- PK: `id`
- FK: `user_id` → `users`.`id`

### CART_ITEMS
- PK: `id`
- FK: `cart_id` → `carts`.`id`
- FK: `product_id` → `products`.`id`

### CATEGORIES
- PK: `id`
- FK: None database-enforced

### CUSTOMERS
- PK: `id`
- FK: `user_id` → `users`.`id`

### FAILED_JOBS
- PK: `id`
- FK: None database-enforced

### JOBS
- PK: `id`
- FK: None database-enforced

### JOB_BATCHES
- PK: `id`
- FK: None database-enforced

### MIGRATIONS
- PK: `id`
- FK: None database-enforced

### ORDERS
- PK: `id`
- FK: `checked_by` → `users`.`id`
- FK: `user_id` → `users`.`id`

### ORDER_ITEMS
- PK: `id`
- FK: `order_id` → `orders`.`id`
- FK: `product_id` → `products`.`id`

### PASSWORD_OTPS
- PK: `id`
- FK: None database-enforced

### PASSWORD_RESET_TOKENS
- PK: `email`
- FK: None database-enforced

### PERSONAL_ACCESS_TOKENS
- PK: `id`
- FK: None database-enforced

### PRODUCTS
- PK: `id`
- FK: `category_id` → `categories`.`id`

### PRODUCT_IMAGES
- PK: `id`
- FK: `product_id` → `products`.`id`

### SESSIONS
- PK: `id`
- FK: None database-enforced

### STOCK_MOVEMENTS
- PK: `id`
- FK: `order_id` → `orders`.`id`
- FK: `product_id` → `products`.`id`
- FK: `user_id` → `users`.`id`

### USERS
- PK: `id`
- FK: None database-enforced

### Relationship Diagram Text

USERS (`id`) 1:N CARTS (`user_id`)
CARTS (`id`) 1:N CART_ITEMS (`cart_id`)
PRODUCTS (`id`) 1:N CART_ITEMS (`product_id`)
USERS (`id`) 1:1 CUSTOMERS (`user_id`)
USERS (`id`) 1:N ORDERS (`checked_by`)
USERS (`id`) 1:N ORDERS (`user_id`)
ORDERS (`id`) 1:N ORDER_ITEMS (`order_id`)
PRODUCTS (`id`) 1:N ORDER_ITEMS (`product_id`)
CATEGORIES (`id`) 1:N PRODUCTS (`category_id`)
PRODUCTS (`id`) 1:N PRODUCT_IMAGES (`product_id`)
ORDERS (`id`) 1:N STOCK_MOVEMENTS (`order_id`)
PRODUCTS (`id`) 1:N STOCK_MOVEMENTS (`product_id`)
USERS (`id`) 1:N STOCK_MOVEMENTS (`user_id`)

## Integrity Checks

### Tables Without Primary Key

- None. Every table has a primary key.

### Tables Without Database FK

- `activity_logs`, `cache`, `cache_locks`, `categories`, `failed_jobs`, `jobs`, `job_batches`, `migrations`, `password_otps`, `password_reset_tokens`, `personal_access_tokens`, `sessions`, `users`

### Orphaned FK References

| Constraint | Child | Parent | Orphan Count |
| ---------- | ----- | ------ | ------------:|
| `carts_user_id_foreign` | `carts.user_id` | `users.id` | 0 |
| `cart_items_cart_id_foreign` | `cart_items.cart_id` | `carts.id` | 0 |
| `cart_items_product_id_foreign` | `cart_items.product_id` | `products.id` | 0 |
| `customers_user_id_foreign` | `customers.user_id` | `users.id` | 0 |
| `orders_checked_by_foreign` | `orders.checked_by` | `users.id` | 0 |
| `orders_user_id_foreign` | `orders.user_id` | `users.id` | 0 |
| `order_items_order_id_foreign` | `order_items.order_id` | `orders.id` | 0 |
| `order_items_product_id_foreign` | `order_items.product_id` | `products.id` | 0 |
| `products_category_id_foreign` | `products.category_id` | `categories.id` | 0 |
| `product_images_product_id_foreign` | `product_images.product_id` | `products.id` | 0 |
| `stock_movements_order_id_foreign` | `stock_movements.order_id` | `orders.id` | 0 |
| `stock_movements_product_id_foreign` | `stock_movements.product_id` | `products.id` | 0 |
| `stock_movements_user_id_foreign` | `stock_movements.user_id` | `users.id` | 0 |

## Important Schema Notes

- No `suppliers` table was found in the actual database.
- No separate `payments` or `invoices` tables were found in the actual database; payment method/check data is stored on `orders`, and invoices are generated from `orders` / `order_items` data.
- Product variants/options are stored as product-level text option fields on `products` and selected option snapshot columns on `cart_items` / `order_items`; there is no separate variant stock table in the actual schema.
- Current stock is stored in `products.stock`; stock history is stored in `stock_movements`.
- `orders.user_id` is a database FK to `users.id`; no `orders.customer_id` column exists.
- `customers.user_id` is UNIQUE and FK-constrained to `users.id`, establishing a database-enforced 1:1 user/customer profile relationship.
- `activity_logs.admin_id` and `activity_logs.target_user_id` look like user references by name/application usage but are not database-enforced foreign keys.
- `sessions.user_id` is indexed but not FK-constrained by Laravel default session schema.
- `personal_access_tokens.tokenable_id` / `tokenable_type` use Laravel Sanctum polymorphic token ownership; no database FK is possible/enforced for that polymorphic relationship.
- Profit reporting can use `stock_movements.purchase_cost` for recorded sale movements, but historical order items do not store purchase cost directly.

## Thesis ERD Recommendation

### Final Entity List

- **ACTIVITY_LOGS** — PK: `id`
- **CACHE** — PK: `key`
- **CACHE_LOCKS** — PK: `key`
- **CARTS** — PK: `id`
- **CART_ITEMS** — PK: `id`
- **CATEGORIES** — PK: `id`
- **CUSTOMERS** — PK: `id`
- **FAILED_JOBS** — PK: `id`
- **JOBS** — PK: `id`
- **JOB_BATCHES** — PK: `id`
- **MIGRATIONS** — PK: `id`
- **ORDERS** — PK: `id`
- **ORDER_ITEMS** — PK: `id`
- **PASSWORD_OTPS** — PK: `id`
- **PASSWORD_RESET_TOKENS** — PK: `email`
- **PERSONAL_ACCESS_TOKENS** — PK: `id`
- **PRODUCTS** — PK: `id`
- **PRODUCT_IMAGES** — PK: `id`
- **SESSIONS** — PK: `id`
- **STOCK_MOVEMENTS** — PK: `id`
- **USERS** — PK: `id`

### Core Business Entities To Emphasize

- USERS (`id`)
- CUSTOMERS (`id`, FK `user_id` → USERS.id)
- CATEGORIES (`id`)
- PRODUCTS (`id`, FK `category_id` → CATEGORIES.id)
- PRODUCT_IMAGES (`id`, FK `product_id` → PRODUCTS.id)
- CARTS (`id`, FK `user_id` → USERS.id)
- CART_ITEMS (`id`, FK `cart_id` → CARTS.id, FK `product_id` → PRODUCTS.id)
- ORDERS (`id`, FK `user_id` → USERS.id, FK `checked_by` → USERS.id)
- ORDER_ITEMS (`id`, FK `order_id` → ORDERS.id, FK `product_id` → PRODUCTS.id)
- STOCK_MOVEMENTS (`id`, FK `product_id` → PRODUCTS.id, FK `user_id` → USERS.id, FK `order_id` → ORDERS.id)
- ACTIVITY_LOGS (`id`; application-level user references only)

### Recommended Cardinalities

- `users` 1:N `carts` via `user_id`.
- `carts` 1:N `cart_items` via `cart_id`.
- `products` 1:N `cart_items` via `product_id`.
- `users` 1:1 `customers` via `user_id`.
- `users` 1:N `orders` via `checked_by`.
- `users` 1:N `orders` via `user_id`.
- `orders` 1:N `order_items` via `order_id`.
- `products` 1:N `order_items` via `product_id`.
- `categories` 1:N `products` via `category_id`.
- `products` 1:N `product_images` via `product_id`.
- `orders` 1:N `stock_movements` via `order_id`.
- `products` 1:N `stock_movements` via `product_id`.
- `users` 1:N `stock_movements` via `user_id`.

## Read-Only Verification

- This inspection used metadata queries from `information_schema` and SELECT-only sample/count queries.
- No INSERT, UPDATE, DELETE, ALTER, DROP, migration, seed, or schema-changing command was executed by this report generator.
