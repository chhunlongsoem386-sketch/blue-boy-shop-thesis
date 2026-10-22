# Users vs Customers Database Inspection

## Scope

This report documents the current implementation of Users / Staff / Customers in the Blue Boy Shop thesis e-commerce project.

Inspection was read-only. No code, database records, migrations, API behavior, or real data were changed.

Live MariaDB was not reachable on `127.0.0.1:3308` during the inspection, so live database values could not be confirmed directly. Findings are based on:

- Laravel migrations
- Laravel models
- Laravel controllers
- API routes
- React frontend pages
- `database/ecommerce_mini.sql`

## 1. Current Users Table

The project currently uses one `users` table for authentication and role-based account types.

### Columns

From `database/migrations/0001_01_01_000000_create_users_table.php`, later user-related migrations, and `database/ecommerce_mini.sql`, the `users` table contains:

| Column | Purpose |
| --- | --- |
| `id` | Primary key |
| `name` | User/account name |
| `email` | Login email, unique |
| `role` | Account role |
| `reset_attempts` | Password reset attempt tracking |
| `reset_locked_until` | Temporary reset lock timestamp |
| `email_verified_at` | Laravel email verification timestamp |
| `password` | Hashed password |
| `remember_token` | Laravel remember token |
| `created_at` | Created timestamp |
| `updated_at` | Updated timestamp |

### Role Values

Roles supported by the current code:

- `admin`
- `staff`
- `customer`

The original role migration default is `user`, but current user-management validation uses:

```php
'role' => 'required|in:admin,staff,customer',
```

Roles visible in `database/ecommerce_mini.sql`:

| Role | Count in SQL dump |
| --- | ---: |
| `admin` | 3 |
| `staff` | 1 |
| `customer` | 15 |

No password hashes or credentials are included in this report.

### Authentication Fields

Authentication is handled through the `users` table and Laravel Sanctum.

Relevant fields:

- `email`
- `password`
- `remember_token`
- `email_verified_at`

Relevant supporting table:

- `personal_access_tokens`

Relevant files:

- `app/Models/User.php`
- `app/Http/Controllers/Api/AuthController.php`
- `routes/api.php`

## 2. Customer Information

Customer profile/contact information is not stored in the `users` table, except for:

- `name`
- `email`
- `role`

Most customer checkout/contact details are stored as snapshots on the `orders` table.

### Customer Fields Stored On Orders

From order migrations and `app/Models/Order.php`:

| Field | Stored In | Purpose |
| --- | --- | --- |
| `customer_name` | `orders` | Name used for that order |
| `customer_phone` | `orders` | Phone used for that order |
| `customer_address` | `orders` | Original customer address field |
| `customer_email` | `orders` | Email used at checkout |
| `telegram_number` | `orders` | Telegram number used at checkout |
| `telegram_username` | `orders` | Telegram username used at checkout |
| `billing_address` | `orders` | Billing address |
| `shipping_address` | `orders` | Shipping address |
| `city` | `orders` | City |
| `province` | `orders` | Province |
| `postal_code` | `orders` | Postal code |
| `delivery_note` | `orders` | Delivery note |
| `order_notes` | `orders` | Customer order notes |

This means the current project stores order-specific customer details, not a reusable customer profile record.

## 3. Orders Relationship

Orders currently identify the logged-in customer through `orders.user_id`.

Migration:

```php
$table->foreignId('user_id')->nullable()->after('id')->constrained()->onDelete('cascade');
```

SQL dump foreign key:

```sql
CONSTRAINT `orders_user_id_foreign`
FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
```

### Current Order Customer Link

| Concept | Current Implementation |
| --- | --- |
| Registered account | `users.id` |
| Order owner | `orders.user_id` |
| Order customer details | Snapshot fields on `orders` |
| Separate customer ID | Not implemented |
| `customer_id` column | Not implemented |

### Guest Orders

The current API does not support true guest checkout.

Evidence:

- `/api/checkout` is inside the `auth:sanctum` route group.
- `OrderController@store` uses `$request->user()->id`.

Code behavior:

```php
'user_id' => $request->user()->id,
```

Some existing sample order names mention guest-like text, but technically the order is still tied to a logged-in `users.id`.

## 4. Frontend Behavior

### `/admin/users`

File:

- `ecommerce-frontend/src/pages/AdminUsers.jsx`

Uses:

- `GET /api/users`
- `GET /api/users-stats`

Purpose:

- Lists all users.
- Creates users.
- Edits user name/email.
- Updates roles.
- Resets passwords.
- Deletes users.

This page treats admin, staff, and customer as roles inside the same `users` table.

### `/admin/customers`

File:

- `ecommerce-frontend/src/pages/AdminCustomers.jsx`

Uses:

- `GET /api/users`
- `GET /api/orders`

Customer detection:

```js
(user.role || "").toLowerCase() === "customer"
```

Order matching:

```js
String(order.user_id || "") === String(customer.id)
```

Customer page calculations are frontend-derived from existing users and orders:

- total customers
- customers with orders
- total customer orders
- total customer spending
- recent orders
- last order

The Customers page does not use a separate `customers` API or table.

## 5. Laravel Models and APIs

### User Model

File:

- `app/Models/User.php`

Current fillable fields:

```php
protected $fillable = [
    'name',
    'email',
    'password',
    'role',
];
```

The current `User` model does not define:

- `orders()` relationship
- `customer()` relationship

### Order Model

File:

- `app/Models/Order.php`

Includes:

- `user_id`
- customer snapshot fields
- payment/status/check fields

Current relationship:

```php
public function items()
{
    return $this->hasMany(OrderItem::class);
}
```

The current `Order` model does not define:

- `user()` relationship
- `customer()` relationship

### Customer Model

There is no `Customer` model.

Search found no:

- `app/Models/Customer.php`
- `Customer::`
- `Schema::create('customers')`
- `customer_id`

### Relevant API Endpoints

From `routes/api.php`:

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/register` | Registers a new `users` row with `role = customer` |
| `POST` | `/api/login` | Authenticates using `users.email` and `users.password` |
| `GET` | `/api/me` | Returns authenticated user |
| `GET` | `/api/users` | Admin list of all users |
| `GET` | `/api/users-stats` | Admin user stats |
| `POST` | `/api/users` | Admin creates user/admin/staff/customer |
| `PUT` | `/api/users/{id}` | Admin updates user name/email |
| `PUT` | `/api/users/{id}/role` | Admin changes user role |
| `PUT` | `/api/users/{id}/reset-password` | Admin resets user password |
| `DELETE` | `/api/users/{id}` | Admin deletes user |
| `POST` | `/api/checkout` | Authenticated checkout creates order |
| `GET` | `/api/orders` | Customers see own orders; admin/staff see all |
| `GET` | `/api/orders/{id}` | Shows one order |

There is no dedicated customer-management API endpoint.

## 6. Relevant Tables and Foreign Keys

### Relevant Tables

- `users`
- `orders`
- `order_items`
- `carts`
- `cart_items`
- `activity_logs`
- `personal_access_tokens`

### Relevant Foreign Keys

From migrations and SQL dump:

| Table | Foreign Key | References | Behavior |
| --- | --- | --- | --- |
| `orders` | `user_id` | `users.id` | `ON DELETE CASCADE` |
| `orders` | `checked_by` | `users.id` | `ON DELETE SET NULL` |
| `order_items` | `order_id` | `orders.id` | `ON DELETE CASCADE` |
| `order_items` | `product_id` | `products.id` | `ON DELETE CASCADE` |
| `carts` | `user_id` | `users.id` | `ON DELETE CASCADE` |
| `cart_items` | `cart_id` | `carts.id` | `ON DELETE CASCADE` |
| `cart_items` | `product_id` | `products.id` | `ON DELETE CASCADE` |

### Customers Table

There is currently no `customers` table in migrations or in `database/ecommerce_mini.sql`.

## 7. Compatibility of Adding a Customers Table

Creating a separate `customers` table linked to `users.id` would be compatible if done carefully as an additive profile table.

Safest future structure:

```text
users
  id
  name
  email
  password
  role
  authentication/reset fields

customers
  id
  user_id
  phone
  telegram_number
  telegram_username
  default_billing_address
  default_shipping_address
  city
  province
  postal_code
  created_at
  updated_at
```

Recommended relationship:

```text
customers.user_id -> users.id
```

This keeps authentication in `users` and moves reusable customer profile details into `customers`.

Important: order snapshot fields should still remain on `orders` because invoices and historical orders should preserve the exact customer/contact details used at the time of purchase.

## 8. Recommendation

### Option A: Keep Current Single `users` Table

This is the safest option for the current working system.

Pros:

- Lowest risk.
- No migration needed.
- Existing authentication continues unchanged.
- Existing `/admin/users`, `/admin/customers`, checkout, orders, invoices, and activity logs continue working.

Cons:

- ERD is less clean.
- Customer profile data is spread across order snapshots.
- No reusable customer profile for phone/address/Telegram.

### Option B: Create Separate `customers` Table Linked To `users.id`

This is the best future option for a cleaner thesis ERD, as long as it is additive and backward-compatible.

Pros:

- Cleaner thesis database structure.
- Separates account login from customer profile.
- Allows persistent customer phone/address/Telegram data.
- Keeps admin/staff users conceptually separate from customer profiles.

Cons:

- Requires database migration.
- Requires a `Customer` model.
- Requires profile creation for existing and future customer users.
- Requires API/frontend updates.
- Must be carefully backfilled to avoid breaking existing data.

### Option C: Replace `orders.user_id` With `orders.customer_id`

Not recommended now.

This would be higher risk because current order history, customer order filtering, admin customer calculations, checkout, and authorization rely on `orders.user_id`.

## 9. What Option B Would Require Later

### Database

- Create `customers` table.
- Add `user_id` unique foreign key.
- Backfill one customer row for each `users.role = customer`.
- Optionally populate profile fields from the latest order snapshot where safe.
- Do not remove order snapshot fields.
- Avoid changing existing order ownership in the first migration.

### Laravel Models

Add:

- `app/Models/Customer.php`

Add relationships:

```php
// User.php
public function customer()
{
    return $this->hasOne(Customer::class);
}

public function orders()
{
    return $this->hasMany(Order::class);
}
```

```php
// Customer.php
public function user()
{
    return $this->belongsTo(User::class);
}
```

Optionally later:

```php
// Customer.php
public function orders()
{
    return $this->hasMany(Order::class);
}
```

Only add `orders.customer_id` in a later phase if truly needed.

### Controllers / API

Possible future additions:

- `GET /api/admin/customers`
- `GET /api/admin/customers/{id}`
- `PUT /api/admin/customers/{id}`

Checkout could optionally update the authenticated user's customer profile after creating an order.

### Frontend

Later changes would likely involve:

- `ecommerce-frontend/src/pages/AdminCustomers.jsx`
- `ecommerce-frontend/src/pages/AdminUsers.jsx`
- checkout/profile-related UI if customer profile editing is added

The Customers page could use a proper customer API instead of deriving data from `/users` and `/orders`.

### Authentication

Authentication should remain unchanged.

Customers should continue logging in through `users.email` and `users.password`.

Do not create separate login credentials for customers.

### Existing Orders

Safest approach:

- Keep `orders.user_id`.
- Keep all order snapshot fields.
- Do not rewrite historical order ownership.

Adding `orders.customer_id` should be a later optional phase only after customer profiles are stable.

## 10. Risk Assessment

### Low Risk

- Keep current single `users` table.
- Improve thesis documentation to explain `users.role`.
- Add frontend-only improvements that continue using existing APIs.

### Medium Risk

- Add a separate `customers` profile table linked to `users.id`.
- Backfill customer profiles from existing users/orders.
- Add read-only customer profile API.

### High Risk

- Replace `orders.user_id` with `orders.customer_id`.
- Remove customer snapshot fields from `orders`.
- Split customer authentication away from `users`.
- Change checkout ownership logic.

## 11. Safest Next Step

For the current demo-ready system, keep the existing single `users` table.

For a cleaner thesis ERD, the safest future improvement is:

1. Add an additive `customers` profile table linked one-to-one to `users.id`.
2. Backfill customer rows for existing `users.role = customer`.
3. Keep `orders.user_id` and all order snapshot fields unchanged.
4. Update Admin Customers to read profile data only after the backend API is ready.
5. Consider `orders.customer_id` only in a later phase if the thesis strictly requires it.

This gives a cleaner database model without breaking existing customers, orders, authentication, invoices, or admin workflows.
