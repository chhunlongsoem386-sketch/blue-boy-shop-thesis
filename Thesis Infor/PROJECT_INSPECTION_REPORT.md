# PROJECT INSPECTION REPORT

Read-only inspection performed for the university thesis e-commerce project located at:

`/Users/mr/Documents/Sarana Project/ecommerce-mini`

Inspection constraints followed:

- No source code was modified.
- No packages were installed.
- No database migrations were run.
- No database reset/import/change was executed.
- No Git commit, push, reset, checkout, or branch operation was performed.
- Environment values were inspected by key name only. Secret values are not included.

---

## 1. Project Overview

This project is an e-commerce web application implemented as:

- A Laravel backend/API at the repository root.
- A separate React/Vite frontend under `ecommerce-frontend/`.
- A MySQL/MariaDB database configuration, with a full SQL dump at `database/ecommerce_mini.sql`.

The application supports customer shopping flows and admin management flows.

Implemented customer-facing functionality includes:

- Registration
- Login
- Product browsing
- Category browsing
- Product detail pages
- Guest cart using `localStorage`
- Authenticated cart using backend database tables
- Checkout
- Order creation
- Order success page
- Order history
- Invoice viewing
- Invoice printing
- Invoice PDF download

Implemented admin/staff functionality includes:

- Admin dashboard
- Product management
- Category management
- Product image/detail image/gallery/video uploads
- Product soft delete and restore
- Product active/hidden toggle
- Stock increase
- User management
- Role management
- Admin password reset for users
- Order status management
- Order checking/verification flag
- Activity logs
- Activity log trash/restore

Payment is not a complete payment gateway integration. The current implementation stores a selected `payment_method`, displays bank transfer instructions, and shows static ABA/ACLEDA QR images. There is no backend payment verification, transaction ID, webhook, callback route, proof upload, or KHQR generation/validation flow.

---

## 2. Complete Project Structure

High-level directory tree:

```text
ecommerce-mini/
├── app/
│   ├── Http/
│   │   ├── Controllers/
│   │   │   ├── Controller.php
│   │   │   └── Api/
│   │   │       ├── AuthController.php
│   │   │       ├── CartController.php
│   │   │       ├── CategoryController.php
│   │   │       ├── OrderController.php
│   │   │       ├── ProductController.php
│   │   │       └── UserController.php
│   │   └── Middleware/
│   │       └── AdminMiddleware.php
│   ├── Models/
│   │   ├── ActivityLog.php
│   │   ├── Cart.php
│   │   ├── CartItem.php
│   │   ├── Category.php
│   │   ├── Order.php
│   │   ├── OrderItem.php
│   │   ├── Product.php
│   │   ├── ProductImage.php
│   │   └── User.php
│   ├── Providers/
│   │   └── AppServiceProvider.php
│   └── Services/
│       └── TelegramOrderNotifier.php
├── artisan
├── bootstrap/
│   ├── app.php
│   ├── providers.php
│   └── cache/
├── composer.json
├── composer.lock
├── config/
│   ├── app.php
│   ├── auth.php
│   ├── cache.php
│   ├── cors.php
│   ├── database.php
│   ├── filesystems.php
│   ├── logging.php
│   ├── mail.php
│   ├── queue.php
│   ├── services.php
│   └── session.php
├── database/
│   ├── database.sqlite
│   ├── ecommerce_mini.sql
│   ├── factories/
│   │   └── UserFactory.php
│   ├── migrations/
│   │   ├── 0001_01_01_000000_create_users_table.php
│   │   ├── 0001_01_01_000001_create_cache_table.php
│   │   ├── 0001_01_01_000002_create_jobs_table.php
│   │   ├── 2026_04_03_163034_create_carts_table.php
│   │   ├── 2026_04_03_163034_create_categories_table.php
│   │   ├── 2026_04_03_163034_create_products_table.php
│   │   ├── 2026_04_03_163035_create_cart_items_table.php
│   │   ├── 2026_04_03_163035_create_orders_table.php
│   │   ├── 2026_04_03_163036_create_order_items_table.php
│   │   ├── 2026_04_06_041139_create_product_images_table.php
│   │   ├── 2026_04_06_132519_add_original_price_to_products_table.php
│   │   ├── 2026_04_07_042411_add_product_name_to_order_items_table.php
│   │   ├── 2026_04_09_094353_create_password_otps_table.php
│   │   ├── 2026_04_09_131325_create_personal_access_tokens_table.php
│   │   ├── 2026_04_10_095128_add_attempts_to_password_otps_table.php
│   │   ├── 2026_04_16_031316_add_status_to_orders_table.php
│   │   ├── 2026_04_22_084445_add_role_to_users_table.php
│   │   ├── 2026_04_23_033700_add_reset_attempts_to_users_table.php
│   │   ├── 2026_04_23_040308_create_activity_logs_table.php
│   │   ├── 2026_04_26_170043_add_user_id_to_orders_table.php
│   │   ├── 2026_04_28_144458_add_is_active_to_products_table.php
│   │   ├── 2026_05_02_223000_add_image_to_categories_table.php
│   │   ├── 2026_05_03_162000_add_detail_fields_to_products_table.php
│   │   ├── 2026_05_03_170000_add_media_fields_to_products_table.php
│   │   ├── 2026_05_04_152500_add_screen_size_options_to_products_table.php
│   │   ├── 2026_05_08_000001_add_checkout_detail_fields_to_orders_table.php
│   │   ├── 2026_05_09_000001_add_checked_fields_to_orders_table.php
│   │   ├── 2026_05_09_000002_add_warranty_to_products_table.php
│   │   ├── 2026_05_14_000001_add_selected_options_to_cart_and_order_items.php
│   │   ├── 2026_05_17_000001_add_product_code_to_order_items_table.php
│   │   ├── 2026_05_28_000001_add_telegram_username_to_orders_table.php
│   │   └── 2026_08_20_000001_add_deleted_at_to_activity_logs_table.php
│   └── seeders/
│       └── DatabaseSeeder.php
├── ecommerce-frontend/
│   ├── dist/
│   ├── eslint.config.js
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── public/
│   │   ├── favicon.svg
│   │   ├── icons.svg
│   │   └── images/
│   │       ├── Bank_Logo/
│   │       ├── Men's Accessories/
│   │       ├── Men's Clothes/
│   │       ├── Men's Shoes/
│   │       ├── Phone Accessories/
│   │       ├── QR/
│   │       ├── Smart Phone/
│   │       ├── iPad & Teblet/
│   │       ├── logo.webp
│   │       └── profile.jpg
│   ├── README.md
│   ├── src/
│   │   ├── App.css
│   │   ├── App.jsx
│   │   ├── ProductAdmin.jsx
│   │   ├── ProductDetail.jsx
│   │   ├── assets/
│   │   ├── components/
│   │   │   ├── Footer.jsx
│   │   │   ├── Navbar.jsx
│   │   │   └── ProtectedRoute.jsx
│   │   ├── index.css
│   │   ├── lang.js
│   │   ├── main.jsx
│   │   ├── pages/
│   │   │   ├── ActivityLogs.jsx
│   │   │   ├── AdminUsers.jsx
│   │   │   ├── Cart.jsx
│   │   │   ├── CategoryProducts.jsx
│   │   │   ├── Checkout.jsx
│   │   │   ├── Dashboard.jsx
│   │   │   ├── ForgotPassword.jsx
│   │   │   ├── Invoice.jsx
│   │   │   ├── Login.jsx
│   │   │   ├── OrderHistory.jsx
│   │   │   ├── OrderSuccess.jsx
│   │   │   ├── Register.jsx
│   │   │   ├── ResetPassword.jsx
│   │   │   └── RestoreProduct.jsx
│   │   └── utils/
│   │       ├── checkout.js
│   │       └── notify.jsx
│   ├── vite.config.js
│   ├── vite-dev.err.log
│   └── vite-dev.out.log
├── package.json
├── phpunit.xml
├── public/
│   ├── .htaccess
│   ├── favicon.ico
│   ├── index.php
│   └── robots.txt
├── README.md
├── resources/
│   ├── css/
│   │   └── app.css
│   ├── js/
│   │   ├── app.js
│   │   └── bootstrap.js
│   └── views/
│       └── welcome.blade.php
├── routes/
│   ├── api.php
│   ├── console.php
│   └── web.php
├── storage/
│   ├── app/
│   │   ├── private/
│   │   └── public/
│   │       ├── categories/
│   │       └── products/
│   │           ├── details/
│   │           ├── gallery/
│   │           └── videos/
│   ├── framework/
│   │   ├── cache/
│   │   ├── sessions/
│   │   ├── testing/
│   │   └── views/
│   └── logs/
└── tests/
    ├── Feature/
    ├── TestCase.php
    └── Unit/
```

No Flutter/mobile files were found.

No Docker files were found:

- No `Dockerfile`
- No `docker-compose.yml`
- No `.dockerignore`

---

## 3. Important Files and Their Purposes

### Backend Files

`composer.json`

- Defines PHP/Laravel dependencies.
- Requires PHP `^8.2`.
- Requires Laravel `^12.0`.
- Requires Laravel Sanctum `^4.3`.
- Contains scripts for setup, development, and tests.

Important script excerpt:

```json
"dev": [
  "Composer\\Config::disableProcessTimeout",
  "npx concurrently ... \"php artisan serve\" \"php artisan queue:listen --tries=1 --timeout=0\" \"php artisan pail --timeout=0\" \"npm run dev\" ..."
]
```

`routes/api.php`

- Defines all API endpoints.
- Splits routes into public, Sanctum-protected, and admin-only groups.

`routes/web.php`

- Contains only the default web route returning `welcome`.

`bootstrap/app.php`

- Registers API/web routing.
- Appends CORS middleware.
- Registers `admin` route middleware alias.

Relevant excerpt:

```php
$middleware->alias([
    'admin' => AdminMiddleware::class,
]);
```

`app/Http/Middleware/AdminMiddleware.php`

- Allows only authenticated users with `role === 'admin'`.
- Returns 401 if unauthenticated.
- Returns 403 if not admin.

`config/database.php`

- Supports Laravel default sqlite/mysql/mariadb/pgsql/sqlsrv configs.
- Active database is controlled by `.env`.
- `.env` currently sets `DB_CONNECTION=mysql`.

`config/cors.php`

- Allows local frontend origins:
  - `http://localhost:5173`
  - `http://127.0.0.1:5173`
  - `http://localhost:5174`
  - `http://127.0.0.1:5174`
- Allows production frontend:
  - `https://smallshop.teamkh.com`

`config/filesystems.php`

- Defines `public` disk root as `storage/app/public`.
- Defines symlink from `public/storage` to `storage/app/public`.
- `public/storage` symlink was not present during inspection.

`config/services.php`

- Defines third-party service config.
- Telegram config keys:
  - `TELEGRAM_BOT_TOKEN`
  - `TELEGRAM_ORDERS_CHAT_ID`
  - `FRONTEND_URL`

`database/ecommerce_mini.sql`

- MariaDB/MySQL dump.
- Created by phpMyAdmin.
- Indicates previous DB stack:
  - phpMyAdmin `5.2.1`
  - MariaDB server `10.4.32`
  - PHP `8.2.12`
- Contains actual e-commerce schema and data.

`database/database.sqlite`

- SQLite file exists.
- Contains only default Laravel tables during inspection.
- Does not contain the e-commerce tables such as products, categories, carts, orders.

### Frontend Files

`ecommerce-frontend/package.json`

- Defines frontend React/Vite dependencies and scripts.

Scripts:

```json
"dev": "vite --host 0.0.0.0",
"build": "vite build",
"lint": "eslint .",
"preview": "vite preview"
```

`ecommerce-frontend/src/main.jsx`

- Sets Axios base URL.
- Adds `Accept: application/json`.
- Loads token from localStorage.
- Adds Authorization header globally.
- Mounts React app and ToastContainer.

Important excerpt:

```js
axios.defaults.baseURL =
  import.meta.env.VITE_API_BASE_URL || `${window.location.protocol}//${apiHost}:8000/api`;
axios.defaults.headers.common["Accept"] = "application/json";
```

`ecommerce-frontend/src/App.jsx`

- Defines React routes.
- Applies `ProtectedRoute` for checkout, orders, invoice, dashboard, admin pages.

`ecommerce-frontend/src/components/ProtectedRoute.jsx`

- Protects pages by checking `token` and `user` from localStorage.
- Supports `adminOnly`.

Important excerpt:

```js
if (!token) {
  return <Navigate to="/login" state={{ redirectTo: `${location.pathname}${location.search}` }} replace />;
}

if (adminOnly && user?.role !== "admin") {
  return <Navigate to="/home" replace />;
}
```

`ecommerce-frontend/src/components/Navbar.jsx`

- Displays navigation based on user role.
- Loads cart count.
- Loads categories.
- Handles language switching.
- Handles logout by clearing localStorage only.

`ecommerce-frontend/src/ProductAdmin.jsx`

- In shop mode, displays product catalog.
- In admin mode, manages products and categories.
- Handles product/category create/update/delete.
- Handles product uploads.
- Handles stock add and active toggle.

`ecommerce-frontend/src/ProductDetail.jsx`

- Displays product detail.
- Displays product images/video.
- Supports selected product variants.
- Adds products to guest localStorage cart or authenticated backend cart.

`ecommerce-frontend/src/pages/Cart.jsx`

- Handles guest and authenticated cart display/update/delete.
- Saves selected shipping method to checkout draft.
- Redirects guests to login before checkout.

`ecommerce-frontend/src/pages/Checkout.jsx`

- Loads cart.
- Collects customer, Telegram, billing/shipping, shipping, and payment method details.
- Posts `/checkout`.
- Clears cart and checkout draft after success.

`ecommerce-frontend/src/pages/OrderSuccess.jsx`

- Shows order success details.
- Displays bank transfer instructions.
- Shows hardcoded ABA and ACLEDA bank accounts and QR images.

`ecommerce-frontend/src/pages/OrderHistory.jsx`

- Lists orders.
- For customers: shows their order history based on backend filtering.
- For admin/staff: supports check order and update status.

`ecommerce-frontend/src/pages/Invoice.jsx`

- Fetches order by ID.
- Renders invoice.
- Supports browser print.
- Generates PDF using `html2canvas` and `jsPDF`.

`ecommerce-frontend/src/pages/Dashboard.jsx`

- Admin dashboard.
- Fetches orders and products.
- Uses Chart.js/react-chartjs-2.
- Calculates revenue, order counts, stock totals, low stock, top products, recent customers.

`ecommerce-frontend/src/pages/AdminUsers.jsx`

- Admin user CRUD.
- Role changes.
- Admin password reset.

`ecommerce-frontend/src/pages/ActivityLogs.jsx`

- Displays activity logs.
- Supports trash/restore behavior.

`ecommerce-frontend/src/pages/RestoreProduct.jsx`

- Lists soft-deleted products and restores them.

`ecommerce-frontend/src/utils/checkout.js`

- Shared checkout/cart helper functions.
- Defines `CHECKOUT_DRAFT_KEY`.
- Defines default checkout form.
- Defines shipping options and shipping fee calculation.
- Formats DB cart into frontend cart objects.

---

## 4. Technology Stack and Versions

### Backend

Evidence: `composer.json`, `composer.lock`, `php -v`.

| Technology | Version / Requirement | Evidence |
| --- | --- | --- |
| PHP | Required `^8.2`; current local CLI `8.2.30` | `composer.json`, `php -v` |
| Laravel Framework | Required `^12.0`; locked `v12.56.0` | `composer.json`, `composer.lock` |
| Laravel Sanctum | Required `^4.3`; locked `v4.3.1` | `composer.json`, `composer.lock` |
| Laravel Tinker | Locked `v2.11.1` | `composer.lock` |
| PHPUnit | Locked `11.5.55` | `composer.lock` |
| Laravel Sail | Locked `v1.56.0`, but no Docker files found | `composer.lock` |
| Laravel Pint | Locked `v1.29.0` | `composer.lock` |
| Laravel Pail | Locked `v1.2.6` | `composer.lock` |
| Faker | Locked `v1.24.1` | `composer.lock` |
| Database ORM | Eloquent | `app/Models/*` |
| API authentication | Sanctum bearer token | `AuthController`, `routes/api.php`, `User` model |
| Mail | Laravel Mail facade | `AuthController`, `config/mail.php` |
| External notification | Telegram Bot API | `TelegramOrderNotifier`, `config/services.php` |

### Frontend

Evidence: `ecommerce-frontend/package.json`, `ecommerce-frontend/package-lock.json`.

| Technology | Locked Version | Evidence |
| --- | --- | --- |
| React | `19.2.4` | `package-lock.json` |
| React DOM | `19.2.4` | `package-lock.json` |
| React Router DOM | `7.14.0` | `package-lock.json` |
| Vite | `8.0.3` | `package-lock.json` |
| @vitejs/plugin-react | `6.0.1` | `package-lock.json` |
| Axios | `1.14.0` | `package-lock.json` |
| Bootstrap | `5.3.8` | `package-lock.json` |
| Chart.js | `4.5.1` | `package-lock.json` |
| react-chartjs-2 | `5.3.1` | `package-lock.json` |
| jsPDF | `4.2.1` | `package-lock.json` |
| html2canvas | `1.4.1` | `package-lock.json` |
| qrcode | `1.5.4` | `package-lock.json` |
| react-toastify | `11.1.0` | `package-lock.json` |
| ESLint | `9.39.4` | `package-lock.json` |

### Node/npm

Evidence: local command output and package-lock engines.

- Current local Node: `v25.8.1`
- Current local npm: `11.11.0`
- Vite engine requirement: `^20.19.0 || >=22.12.0`
- React Router DOM engine requirement: `>=20.0.0`

Recommended stable Node for Mac development: Node 22 LTS.

### Database

Evidence: `.env`, `config/database.php`, `database/ecommerce_mini.sql`, `database/database.sqlite`.

- Active `.env` database connection: MySQL
- Database name: `ecommerce_mini`
- Host: `127.0.0.1`
- Port: `3306`
- SQL dump source: MariaDB `10.4.32`
- phpMyAdmin source: `5.2.1`
- PHP on previous dump environment: `8.2.12`

SQLite file exists but does not contain actual e-commerce tables.

### CSS/UI

Evidence: `ecommerce-frontend/package.json`, frontend imports.

- Bootstrap CSS imported in `src/main.jsx`.
- Large custom CSS in `src/index.css`.
- Some Bootstrap Icons class names are used in JSX, but `bootstrap-icons` package was not listed in frontend `package.json`. It may depend on external inclusion or missing package; this needs runtime verification.

### State Management

No Redux, Zustand, MobX, React Query, Apollo, or similar state manager found.

State is handled with:

- React component state
- `localStorage`
- Axios requests
- Browser events such as `cartUpdated` and `userChanged`

### Docker/Containers

No Docker files were found.

Laravel Sail is present as a dev dependency in `composer.lock`, but there is no `docker-compose.yml` or Sail runtime setup in the repository.

---

## 5. Frontend Architecture

The frontend is a Vite React single page application.

Main entry:

- `ecommerce-frontend/src/main.jsx`

Router:

- `ecommerce-frontend/src/App.jsx`

Layouts/components:

- `Navbar`
- `Footer`
- `ProtectedRoute`

Pages/routes:

| Route | Component | Purpose | Protection |
| --- | --- | --- | --- |
| `/` | Navigate to `/home` | Default redirect | Public |
| `/home` | `ProductAdmin mode="shop"` | Product catalog/shop home | Public |
| `/category/:id` | `CategoryProducts` | Products for category | Public |
| `/product/:id` | `ProductDetail` | Product detail | Public |
| `/cart` | `Cart` | Cart page | Public |
| `/checkout` | `Checkout` | Checkout form/order placement | Login required |
| `/orders` | `OrderHistory` | Order list/history/admin order management | Login required |
| `/orders/:id` | `Invoice` | Invoice view | Login required |
| `/order-success` | `OrderSuccess` | Order success/payment instructions | Login required |
| `/dashboard` | `Dashboard` | Admin dashboard | Admin only |
| `/admin/products` | `ProductAdmin mode="admin"` | Product/category admin | Admin only |
| `/admin/products/restore` | `RestoreProduct` | Restore deleted products | Admin only |
| `/admin/users` | `AdminUsers` | User management | Admin only |
| `/admin/activity-logs` | `ActivityLogs` | Activity logs | Admin only |
| `/login` | `Login` | Login | Public |
| `/register` | `Register` | Registration | Public |
| `/forgot-password` | `ForgotPassword` | Request OTP reset code | Public |
| `/reset-password` | `ResetPassword` | Reset password with OTP | Public |
| `*` | Navigate to `/home` | Catch-all redirect | Public |

Data access:

- Axios is configured globally.
- API calls use relative endpoint paths such as `/products`, `/cart`, `/checkout`.
- Axios base URL prepends the API base.

Frontend-to-backend data flow:

1. React page/component triggers Axios request.
2. Axios adds `Authorization: Bearer <token>` if a token exists.
3. Laravel API receives request under `/api`.
4. Controller validates and processes request.
5. Eloquent reads/writes database.
6. Controller returns JSON.
7. React updates local state and UI.

Guest cart data flow:

1. Product detail/shop adds item into localStorage key `cart`.
2. Cart page reads localStorage.
3. Checkout requires login.
4. During login, local cart is posted to `/cart/merge`.
5. Local cart is removed after merge.

Authenticated cart data flow:

1. Product detail/shop posts to `/cart/add`.
2. Cart page gets `/cart`.
3. Quantity changes use `PUT /cart/{id}`.
4. Removal uses `DELETE /cart/{id}`.
5. Clear cart uses `DELETE /cart`.

---

## 6. Backend Architecture

The backend is a Laravel 12 application exposing API routes.

Routing:

- API routes are in `routes/api.php`.
- Web route is only default welcome page in `routes/web.php`.

Middleware:

- `auth:sanctum` protects logged-in routes.
- Custom `admin` middleware protects admin-only routes.
- CORS middleware is appended in `bootstrap/app.php`.

Controllers:

- `AuthController`: authentication and password reset OTP.
- `CategoryController`: category listing and admin CRUD.
- `ProductController`: product listing, details, admin CRUD, stock, media, soft delete.
- `CartController`: authenticated cart and merge.
- `OrderController`: checkout, order list/show, status update, checked flag, stock movement.
- `UserController`: admin user management.

Service:

- `TelegramOrderNotifier`: sends order summary to Telegram if configured.

Models:

- `User`
- `Category`
- `Product`
- `ProductImage`
- `Cart`
- `CartItem`
- `Order`
- `OrderItem`
- `ActivityLog`

Business logic is mostly inside controllers rather than separated services.

Validation:

- Inline `$request->validate()` in most controllers.
- `Validator::make()` in `AuthController` for login/register/password reset.

File uploads:

- Product images stored under `storage/app/public/products`.
- Product detail images stored under `storage/app/public/products/details`.
- Product gallery images stored under `storage/app/public/products/gallery`.
- Product videos stored under `storage/app/public/products/videos`.
- Category images stored under `storage/app/public/categories`.

Storage serving requirement:

- Laravel config expects `public/storage` symlink.
- The symlink was not present at inspection time.

---

## 7. Database Structure

The project has migrations and a MariaDB SQL dump. The active `.env` points to MySQL/MariaDB.

### Active Database Configuration

From `.env`:

```text
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=ecommerce_mini
DB_USERNAME=present
DB_PASSWORD=[REDACTED_DATABASE_PASSWORD]
```

Secret values are redacted.

### SQL Dump Metadata

From `database/ecommerce_mini.sql`:

```text
phpMyAdmin version: 5.2.1
Host: 127.0.0.1
Database: ecommerce_mini
Server version: 10.4.32-MariaDB
PHP Version: 8.2.12
Generation Time: Aug 30, 2026 at 06:09 AM
```

### SQLite File

`database/database.sqlite` exists but contains only:

- `cache`
- `cache_locks`
- `failed_jobs`
- `job_batches`
- `jobs`
- `migrations`
- `password_reset_tokens`
- `sessions`
- `users`

It does not contain:

- `categories`
- `products`
- `product_images`
- `carts`
- `cart_items`
- `orders`
- `order_items`
- `personal_access_tokens`
- `password_otps`
- `activity_logs`

Therefore, the SQLite file is not the current complete e-commerce database.

### Main Tables

#### `users`

Fields from migrations/SQL:

- `id`
- `name`
- `email`
- `role`
- `reset_attempts`
- `reset_locked_until`
- `email_verified_at`
- `password`
- `remember_token`
- `created_at`
- `updated_at`

Indexes/constraints:

- Primary key on `id`
- Unique key on `email`

Role values used by code:

- `admin`
- `staff`
- `customer`
- Legacy/default migration value: `user`

#### `categories`

Fields:

- `id`
- `name`
- `description`
- `image`
- `deleted_at`
- `created_at`
- `updated_at`

Features:

- Soft deletes enabled in model.

#### `products`

Fields:

- `id`
- `category_id`
- `name`
- `description`
- `overview`
- `colors`
- `storage_options`
- `ram_options`
- `screen_size_options`
- `display`
- `chipset`
- `memory`
- `main_camera`
- `selfie_camera`
- `battery`
- `weight`
- `model`
- `warranty`
- `price`
- `original_price`
- `stock`
- `image`
- `detail_image_1`
- `detail_image_2`
- `detail_image_3`
- `video`
- `deleted_at`
- `created_at`
- `updated_at`
- `is_active`

Indexes/constraints:

- Primary key on `id`
- Foreign key `category_id` references `categories.id`

Features:

- Soft deletes enabled.
- Public product API returns media URLs.
- Frontend filters inactive products, but backend public listing does not hide inactive products.

#### `product_images`

Fields:

- `id`
- `product_id`
- `image`
- `created_at`
- `updated_at`

Constraints:

- Foreign key `product_id` references `products.id`

Purpose:

- Stores gallery images separate from main/detail images.

#### `carts`

Fields:

- `id`
- `user_id`
- `created_at`
- `updated_at`

Constraints:

- Foreign key `user_id` references `users.id` with cascade delete.

#### `cart_items`

Fields:

- `id`
- `cart_id`
- `product_id`
- `quantity`
- `selected_color`
- `selected_size`
- `selected_cm`
- `selected_storage`
- `selected_ram`
- `selected_screen_size`
- `created_at`
- `updated_at`

Indexes/constraints:

- Primary key on `id`
- Foreign key `cart_id` references `carts.id`
- Foreign key `product_id` references `products.id`
- Index on `cart_id`, `product_id`

Original migration had a unique constraint on `cart_id`, `product_id`, but later migration drops that unique constraint and replaces it with an index to support multiple variant lines for the same product.

#### `orders`

Fields:

- `id`
- `user_id`
- `customer_name`
- `customer_phone`
- `customer_address`
- `customer_email`
- `telegram_number`
- `telegram_username`
- `billing_address`
- `shipping_address`
- `city`
- `province`
- `postal_code`
- `delivery_note`
- `order_notes`
- `shipping_method`
- `shipping_fee`
- `payment_method`
- `subtotal_amount`
- `total_amount`
- `status`
- `is_checked`
- `checked_at`
- `checked_by`
- `created_at`
- `updated_at`

Indexes/constraints:

- Primary key on `id`
- Foreign key `user_id` references `users.id`
- Foreign key `checked_by` references `users.id`, null on delete

Order status values used by code:

- `pending`
- `completed`
- `cancelled`

#### `order_items`

Fields:

- `id`
- `order_id`
- `product_id`
- `product_name`
- `product_code`
- `quantity`
- `selected_color`
- `selected_size`
- `selected_cm`
- `selected_storage`
- `selected_ram`
- `selected_screen_size`
- `price`
- `created_at`
- `updated_at`

Constraints:

- Foreign key `order_id` references `orders.id`
- Foreign key `product_id` references `products.id`

Purpose:

- Stores snapshot values from product at checkout time:
  - product name
  - product code/model
  - price
  - selected variants
  - quantity

#### `password_otps`

Fields:

- `id`
- `email`
- `code`
- `expires_at`
- `created_at`
- `updated_at`
- `attempts`

Purpose:

- Stores OTP reset codes.
- Codes expire after 5 minutes in controller logic.
- Max send attempts is 3 before cooldown/lockout behavior.

#### `personal_access_tokens`

Fields:

- `id`
- `tokenable_type`
- `tokenable_id`
- `name`
- `token`
- `abilities`
- `last_used_at`
- `expires_at`
- `created_at`
- `updated_at`

Purpose:

- Laravel Sanctum API token storage.

#### `activity_logs`

Fields:

- `id`
- `admin_id`
- `target_user_id`
- `action`
- `description`
- `created_at`
- `updated_at`
- `deleted_at`

Purpose:

- Stores admin/staff system activity.
- Soft deletes enabled.

#### Laravel Support Tables

- `migrations`
- `cache`
- `cache_locks`
- `sessions`
- `jobs`
- `job_batches`
- `failed_jobs`
- `password_reset_tokens`

---

## 8. Database Relationships

Defined or implied relationships:

- `users.id` -> `carts.user_id`
- `users.id` -> `orders.user_id`
- `users.id` -> `orders.checked_by`
- `users.id` -> `activity_logs.admin_id`
- `users.id` -> `activity_logs.target_user_id`
- `categories.id` -> `products.category_id`
- `products.id` -> `product_images.product_id`
- `products.id` -> `cart_items.product_id`
- `products.id` -> `order_items.product_id`
- `carts.id` -> `cart_items.cart_id`
- `orders.id` -> `order_items.order_id`

Eloquent relationships found:

`Category`

```php
public function products()
{
    return $this->hasMany(Product::class);
}
```

`Product`

```php
public function category()
{
    return $this->belongsTo(Category::class);
}

public function images()
{
    return $this->hasMany(ProductImage::class);
}
```

`ProductImage`

```php
public function product()
{
    return $this->belongsTo(Product::class);
}
```

`Cart`

```php
public function items()
{
    return $this->hasMany(CartItem::class);
}

public function user()
{
    return $this->belongsTo(User::class);
}
```

`CartItem`

```php
public function cart()
{
    return $this->belongsTo(Cart::class);
}

public function product()
{
    return $this->belongsTo(Product::class)->withTrashed();
}
```

`Order`

```php
public function items()
{
    return $this->hasMany(OrderItem::class);
}
```

`OrderItem`

```php
public function order()
{
    return $this->belongsTo(Order::class);
}
```

`ActivityLog`

```php
public function admin(): BelongsTo
{
    return $this->belongsTo(User::class, 'admin_id');
}

public function targetUser(): BelongsTo
{
    return $this->belongsTo(User::class, 'target_user_id');
}
```

Important relationship gaps:

- `User` model does not define `orders()`, `cart()`, or activity log relationships.
- `OrderItem` model does not define an active `product()` relationship, although it stores `product_id`.

---

## 9. Authentication and Authorization

### Authentication Mechanism

Authentication uses Laravel Sanctum personal access tokens.

Evidence:

- `laravel/sanctum` in `composer.json`
- `Laravel\Sanctum\HasApiTokens` in `app/Models/User.php`
- `createToken('auth-token')` in `AuthController@login`
- `auth:sanctum` middleware in `routes/api.php`
- `personal_access_tokens` migration/table

### Login Flow

Backend route:

```php
Route::post('/login', [AuthController::class, 'login']);
```

Controller behavior:

1. Validates email/password.
2. Calls `Auth::attempt($request->only('email', 'password'))`.
3. Retrieves authenticated user.
4. Creates Sanctum token:

```php
$token = [REDACTED_ACCESS_TOKEN];
```

5. Returns JSON:

```php
[
    'message' => 'Login successful',
    'token' => $token,
    'user' => $user,
]
```

Frontend behavior in `Login.jsx`:

1. Posts to `/login`.
2. Stores token:

```js
localStorage.setItem("token", token);
```

3. Stores user:

```js
localStorage.setItem("user", JSON.stringify(user));
```

4. Sets Axios Authorization header:

```js
axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;
```

5. Merges guest cart if present.
6. Redirects based on role or intended page.

### Registration Flow

Backend route:

```php
Route::post('/register', [AuthController::class, 'register']);
```

Controller behavior:

- Validates:
  - name required
  - email unique
  - password min 6 confirmed
- Creates user with role `customer`.
- Does not create token.
- User must login afterward.

Relevant excerpt:

```php
$user = User::create([
    'name' => $request->name,
    'email' => $request->email,
    'password' => bcrypt($request->password),
    'role' => 'customer',
]);
```

### Protected Routes

Backend:

```php
Route::middleware('auth:sanctum')->group(function () {
    ...
});
```

Frontend:

`ProtectedRoute.jsx` checks localStorage:

```js
const token = [REDACTED_ACCESS_TOKEN];
const savedUser = localStorage.getItem("user");
const user = savedUser ? JSON.parse(savedUser) : null;
```

### Admin Authorization

Backend admin routes:

```php
Route::middleware(['auth:sanctum', 'admin'])->group(function () {
    ...
});
```

Admin middleware:

```php
if ($user->role !== 'admin') {
    return response()->json([
        'message' => 'Forbidden. Admin only.',
    ], 403);
}
```

Frontend admin pages use:

```jsx
<ProtectedRoute adminOnly={true}>
```

### Staff Role

Staff role is supported in several frontend/backend places:

- Admin user management can assign `staff`.
- Navbar gives staff links to home/cart/orders.
- `OrderController` allows `admin` and `staff` to update status and check orders.

However:

- Staff cannot access admin-only routes because `AdminMiddleware` only allows `admin`.

### Logout

Backend route exists:

```php
Route::post('/logout', [AuthController::class, 'logout']);
```

Backend deletes current token:

```php
$request->user()->currentAccessToken()->delete();
```

Frontend issue:

- `Navbar.jsx` logout only removes localStorage values and redirects.
- It does not call `/logout`.
- Therefore backend Sanctum tokens remain valid until manually deleted or expired.

### Token Expiration/Refresh

- Sanctum token table has `expires_at`.
- No frontend refresh flow found.
- No token expiration handling found in frontend Axios interceptors.
- Tokens are created without explicit expiration in controller code.

### Password Reset

Flow:

1. User requests reset code through `/forgot-password`.
2. Backend stores OTP in `password_otps`.
3. Backend sends email using `Mail::raw`.
4. User posts `/reset-password` with email, code, password, confirmation.
5. Backend verifies OTP and expiry, updates password, deletes OTP.

OTP behavior:

- 6 digit code.
- Expires after 5 minutes.
- Send attempts capped at 3 while OTP exists.

---

## 10. All API Endpoints

All endpoints are from `routes/api.php`. No invented endpoints are listed.

| Method | Endpoint | Purpose | Authentication | Used By |
| ------ | -------- | ------- | -------------- | ------- |
| POST | `/api/login` | Login and issue Sanctum token | Public | `Login.jsx` |
| POST | `/api/register` | Register customer account | Public | `Register.jsx` |
| POST | `/api/forgot-password` | Send password reset OTP | Public | `ForgotPassword.jsx`, `ResetPassword.jsx` |
| POST | `/api/reset-password` | Reset password using OTP | Public | `ResetPassword.jsx` |
| GET | `/api/categories` | List categories | Public | `Navbar.jsx`, `ProductAdmin.jsx`, `CategoryProducts.jsx` |
| GET | `/api/products` | List products with category/images/media URLs | Public | `ProductAdmin.jsx`, `ProductDetail.jsx`, `CategoryProducts.jsx`, `Dashboard.jsx` |
| GET | `/api/products/{product}` | Show product detail | Public | `ProductDetail.jsx` |
| GET | `/api/test` | Test endpoint returning `OK` | Public | No frontend usage found |
| POST | `/api/logout` | Delete current Sanctum token | Sanctum | Backend exists; no frontend usage found |
| GET | `/api/me` | Return current authenticated user | Sanctum | No frontend usage found |
| POST | `/api/checkout` | Create order and order items from cart payload | Sanctum | `Checkout.jsx` |
| GET | `/api/orders` | List orders; customers see own orders, admin/staff see all | Sanctum | `OrderHistory.jsx`, `Dashboard.jsx` |
| GET | `/api/orders/{id}` | Show one order with items | Sanctum | `Invoice.jsx` |
| PUT | `/api/orders/{id}/status` | Update order status; deduct/restore stock | Sanctum plus controller role check | `OrderHistory.jsx` |
| PUT | `/api/orders/{id}/checked` | Mark order checked | Sanctum plus controller role check | `OrderHistory.jsx` |
| GET | `/api/cart` | Get authenticated user's cart items | Sanctum | `Navbar.jsx`, `Cart.jsx`, `Checkout.jsx` |
| POST | `/api/cart/add` | Add product/variant to authenticated cart | Sanctum | `ProductDetail.jsx`, `ProductAdmin.jsx` |
| PUT | `/api/cart/{id}` | Update authenticated cart item quantity | Sanctum | `Cart.jsx` |
| DELETE | `/api/cart/{id}` | Remove authenticated cart item | Sanctum | `Cart.jsx` |
| DELETE | `/api/cart` | Clear authenticated cart | Sanctum | `Cart.jsx`, `Checkout.jsx` |
| POST | `/api/cart/merge` | Merge guest localStorage cart into DB cart | Sanctum | `Login.jsx` |
| POST | `/api/categories` | Create category with optional image | Admin only | `ProductAdmin.jsx` |
| PUT | `/api/categories/{category}` | Update category | Admin only | `ProductAdmin.jsx` via FormData `_method=PUT` |
| DELETE | `/api/categories/{category}` | Delete category if no products | Admin only | `ProductAdmin.jsx` |
| POST | `/api/products` | Create product with media uploads | Admin only | `ProductAdmin.jsx` |
| PUT | `/api/products/{product}` | Update product with media uploads | Admin only | `ProductAdmin.jsx` via FormData `_method=PUT` |
| PUT | `/api/products/{id}/add-stock` | Add stock quantity | Admin only | `ProductAdmin.jsx` |
| PUT | `/api/products/{id}/toggle-active` | Toggle product active/hidden | Admin only | `ProductAdmin.jsx` |
| DELETE | `/api/products/{product}` | Soft-delete product | Admin only | `ProductAdmin.jsx` |
| GET | `/api/products-trash` | List soft-deleted products | Admin only | `RestoreProduct.jsx` |
| PUT | `/api/products/{id}/restore` | Restore soft-deleted product | Admin only | `RestoreProduct.jsx` |
| DELETE | `/api/products/{id}/force-delete` | Permanently delete product and files | Admin only | No frontend usage found |
| GET | `/api/users` | List users | Admin only | `AdminUsers.jsx` |
| GET | `/api/users-stats` | Return user counts | Admin only | `AdminUsers.jsx` |
| POST | `/api/users` | Create user | Admin only | `AdminUsers.jsx` |
| PUT | `/api/users/{id}` | Update user name/email | Admin only | `AdminUsers.jsx` |
| PUT | `/api/users/{id}/role` | Change role | Admin only | `AdminUsers.jsx` |
| PUT | `/api/users/{id}/reset-password` | Admin reset user password | Admin only | `AdminUsers.jsx` |
| DELETE | `/api/users/{id}` | Delete user except self/admin | Admin only | `AdminUsers.jsx` |
| GET | `/api/activity-logs` | List active activity logs | Admin only | `ActivityLogs.jsx` |
| GET | `/api/activity-logs-trash` | List trashed activity logs | Admin only | `ActivityLogs.jsx` |
| DELETE | `/api/activity-logs/{activityLog}` | Soft-delete activity log | Admin only | `ActivityLogs.jsx` |
| PUT | `/api/activity-logs/{id}/restore` | Restore trashed activity log | Admin only | `ActivityLogs.jsx` |

---

## 11. Customer/User Flow

### Registration

Frontend:

- User visits `/register`.
- Form fields:
  - name
  - email
  - password
  - password_confirmation
- Posts to `/register`.

Backend:

- Validates name/email/password.
- Creates user role `customer`.
- Returns user.
- Does not log in automatically.

### Login

Frontend:

- User visits `/login`.
- Posts email/password to `/login`.
- Stores token/user in localStorage.
- Sets Axios bearer token.
- Merges guest cart if present.
- Redirects:
  - intended route if present
  - `/cart` if merged cart
  - `/dashboard` if admin
  - `/home` otherwise

### Browsing Products

Frontend:

- `/home` loads categories and products.
- `/category/:id` loads all products and filters by category client-side.
- Product active/hidden filtering is done in frontend for shop/category views.

Backend:

- `/products` returns all products with category and images.
- `/categories` returns all categories with image URLs.

### Product Details

Frontend:

- `/product/:id` fetches `/products/{id}`.
- Also fetches `/products` to compute similar products.
- Displays:
  - main image
  - detail images
  - gallery images
  - video if present
  - price/original price
  - stock
  - model/product code
  - variant options
  - specs
  - reviews tab placeholder

### Adding to Cart

Guest:

- Product is added to localStorage key `cart`.
- Variants stored under `options`.

Authenticated:

- Product is posted to `/cart/add`.
- Backend stores product and selected options in `cart_items`.

### Cart Management

Guest:

- Cart page reads/writes localStorage.
- Quantity increase/decrease happens in localStorage.
- Clear cart removes localStorage cart.

Authenticated:

- Cart page fetches `/cart`.
- Quantity update uses `PUT /cart/{cart_item_id}`.
- Remove uses `DELETE /cart/{cart_item_id}`.
- Clear uses `DELETE /cart`.

### Checkout

- Checkout requires login.
- Guest selecting checkout is redirected to login with redirect state.
- Form data and shipping method are saved in localStorage `checkoutDraft`.
- Checkout posts `/checkout`.

### Order Creation

Backend creates:

- One `orders` row.
- One or more `order_items` rows.

Order status starts as:

```text
pending
```

### Order Status

Customers can view their orders at `/orders`.

Backend `OrderController@index` filters customers to their own orders:

```php
if ($user->role === 'customer') {
    $query->where('user_id', $user->id);
}
```

### Invoice/Receipt

Customers can view invoice at `/orders/:id`.

Important confirmed issue:

- `GET /orders/{id}` does not enforce ownership, so authenticated customers may access another order if they know the ID.

---

## 12. Admin Flow

### Admin Login

Admin uses same `/login` endpoint and frontend login page.

If role is `admin`, frontend routes to `/dashboard`.

### Dashboard

Component:

- `ecommerce-frontend/src/pages/Dashboard.jsx`

Data:

- `GET /orders`
- `GET /products`

Dashboard calculates:

- Total revenue from completed orders
- Total orders
- Pending/completed/cancelled counts
- Total products
- Total stock
- Low stock count/list
- In-stock/out-of-stock count
- Top selling products
- Recent customers
- Average order value
- Monthly comparison
- Chart visualizations

### Product Management

Component:

- `ecommerce-frontend/src/ProductAdmin.jsx` with `mode="admin"`

Backend:

- `ProductController`

Admin can:

- Create products
- Edit products
- Soft-delete products
- Toggle active/hidden
- Add stock
- Upload main image
- Upload detail images
- Upload video
- Upload gallery images
- View/restore soft-deleted products

Validation includes:

- `category_id` required and must exist.
- `name` required.
- `price` numeric min 0.
- `original_price` optional, numeric, must be `>= price`.
- `stock` integer min 0.
- `image` required on create.
- Image mimes: jpg, jpeg, png, webp.
- Video mimes: mp4, mov, webm.

### Category Management

Admin can:

- List categories
- Create category
- Edit category
- Delete category
- Upload category image

Delete rule:

- Category cannot be deleted if it has products.

Backend check:

```php
$productCount = Product::where('category_id', $category->id)->count();

if ($productCount > 0) {
    return response()->json([
        'message' => 'Cannot delete category because it has products'
    ], 400);
}
```

### User Management

Component:

- `ecommerce-frontend/src/pages/AdminUsers.jsx`

Backend:

- `UserController`

Admin can:

- List users
- See user counts
- Create user
- Edit user name/email
- Change role
- Reset user password
- Delete non-admin user

Role values:

- `admin`
- `staff`
- `customer`

Safety rules:

- Admin cannot remove own admin role.
- At least one admin must remain.
- Admin cannot delete own account.
- Admin users cannot be deleted.

### Order Management

Component:

- `OrderHistory.jsx`

Admin/staff can:

- View all orders.
- Update order status.
- Mark order checked.
- View invoices.

Status update behavior:

- When changing from non-completed to completed, stock is deducted.
- When changing from completed to non-completed, stock is restored.
- If insufficient stock, update fails.

### Activity Logs

Component:

- `ActivityLogs.jsx`

Backend:

- Inline route closures in `routes/api.php`.
- `ActivityLog` model.

Admin can:

- View logs.
- Search/filter logs.
- Move logs to trash.
- View trash.
- Restore logs.

---

## 13. Cart Flow

### Guest Cart

Guest cart exists entirely in browser localStorage.

Key:

```text
cart
```

Guest item shape includes:

- `id`
- `name`
- `product_code`
- `price`
- `stock`
- `image_url`
- `quantity`
- `options`

Variant options:

- color
- size
- cm
- storage
- ram
- screenSize

### Authenticated Cart

Backend tables:

- `carts`
- `cart_items`

Cart retrieval:

```php
$cart = Cart::firstOrCreate([
    'user_id' => $userId,
]);
```

Add behavior:

- Validates product exists.
- Validates quantity.
- Normalizes selected options.
- Checks product stock.
- Finds existing cart item matching product and all selected options.
- Increments quantity or creates new row.

Important matching fields:

```php
->where('product_id', $product->id)
->where('selected_color', $options['selected_color'])
->where('selected_size', $options['selected_size'])
->where('selected_cm', $options['selected_cm'])
->where('selected_storage', $options['selected_storage'])
->where('selected_ram', $options['selected_ram'])
->where('selected_screen_size', $options['selected_screen_size'])
```

### Cart Merge on Login

In `Login.jsx`, after successful login:

- Reads localStorage `cart`.
- Posts items to `/cart/merge`.
- Removes localStorage cart after merge.

Backend merge:

- Validates `items`.
- For each local item:
  - Normalizes options.
  - Looks for matching cart item.
  - Increments or creates row.

Possible issue:

- `merge` does not perform the same stock availability checks as `add` and `update`.

---

## 14. Checkout Flow

Component:

- `ecommerce-frontend/src/pages/Checkout.jsx`

Checkout draft key:

```text
checkoutDraft
```

Default checkout form:

```js
{
  customer_name: "",
  customer_email: "",
  country_code: "+855",
  customer_phone: "",
  telegram_country_code: "+855",
  telegram_number: "",
  telegram_username: "",
  billing_address: "",
  shipping_address: "",
  city: "",
  province: "",
  delivery_note: "",
  order_notes: "",
  shipping_method: "free_phnom_penh",
  payment_method: "direct_bank_transfer",
}
```

Shipping methods:

| ID | Label | Frontend Fee | Backend Fee |
| --- | --- | --- | --- |
| `free_phnom_penh` | Free shipping over $300 in Phnom Penh | `0` | `0` |
| `pickup` | Local pickup | `0` | `0` |
| `cod_province` | COD in Sihanoukville, Bavet, Poipet | `10` | `10` |
| `flat_phnom_penh` | Flat rate under $300 in Phnom Penh | `3` | `3` |

Payment methods:

- `direct_bank_transfer`
- `cash_on_delivery`

Frontend sends payment label, not raw ID:

```js
payment_method: getPaymentMethodLabel(form.payment_method)
```

Backend checkout route:

```php
Route::post('/checkout', [OrderController::class, 'store']);
```

Backend validation includes:

- `customer_name` required
- `customer_phone` required and must match regex
- `customer_email` optional email
- `telegram_number` optional
- `telegram_username` optional
- `billing_address` required
- `shipping_address` required
- `shipping_method` optional and must be in allowed list
- `shipping_fee` optional numeric, but backend calculates fee itself
- `payment_method` optional string
- `cart` required array with at least one item
- each cart item must have valid product ID and quantity
- options can include color/size/cm/storage/ram/screenSize

Backend creates order:

```php
$order = Order::create([
    'user_id' => $request->user()->id,
    'customer_name' => $request->customer_name,
    ...
    'payment_method' => $request->input('payment_method', 'Bank Transfer'),
    'subtotal_amount' => $subtotalAmount,
    'total_amount' => $totalAmount,
    'status' => 'pending',
]);
```

Backend creates order items with product snapshot:

```php
OrderItem::create([
    'order_id' => $order->id,
    'product_id' => $product->id,
    'product_name' => $product->name,
    'product_code' => $product->model,
    'price' => $product->price,
    'quantity' => $orderedQty,
    ...$options,
]);
```

Stock is not deducted during checkout.

Stock is deducted later when order status becomes `completed`.

---

## 15. Payment Flow

### Implemented Payment Functionality

Payment method selection is present in checkout:

- Direct bank transfer
- Cash on delivery

Backend stores selected payment method in the `orders.payment_method` column.

Order success page displays payment instructions:

- Transfer the total amount.
- Use order ID as payment reference.
- Contact shop to confirm order.

Static bank accounts in `OrderSuccess.jsx`:

```js
const bankAccounts = [
  {
    name: "ABA Bank",
    accountNumber: "[REDACTED]",
    accountName: "[REDACTED]",
    qr: "/images/QR/ABA.jpg",
  },
  {
    name: "ACLEDA Bank",
    accountNumber: "[REDACTED]",
    accountName: "[REDACTED]",
    qr: "/images/QR/ACLEDA.jpg",
  },
];
```

QR image files:

- `ecommerce-frontend/public/images/QR/ABA.jpg`
- `ecommerce-frontend/public/images/QR/ACLEDA.jpg`

Payment logos:

- `ecommerce-frontend/public/images/Bank_Logo/KHQR.png`
- `ecommerce-frontend/public/images/Bank_Logo/ABA.png`
- `ecommerce-frontend/public/images/Bank_Logo/Acleda.png`
- Other bank/payment logos also exist.

### Missing Payment Functionality

No evidence found for:

- ABA payment API integration
- ACLEDA payment API integration
- KHQR payment generation
- KHQR validation
- Real QR payload generation
- Payment callback route
- Payment webhook route
- Payment status separate from order status
- Transaction/reference ID field
- Payment proof screenshot upload
- Automatic payment confirmation
- Bank API reconciliation

### Actual Checkout to Payment to Order Flow

Current actual flow:

1. Customer selects payment method in checkout.
2. Customer submits checkout.
3. Backend creates order as `pending`.
4. Backend stores payment method text.
5. Frontend clears cart.
6. Frontend shows order success page.
7. If payment method is bank transfer, frontend shows ABA/ACLEDA account details and static QR images.
8. Customer is expected to transfer manually and contact shop.
9. Admin/staff manually checks order.
10. Admin/staff manually changes order status to completed/cancelled.
11. Stock is deducted only when status changes to completed.

---

## 16. Invoice/Receipt Flow

Component:

- `ecommerce-frontend/src/pages/Invoice.jsx`

Route:

- `/orders/:id`

Backend endpoint:

- `GET /api/orders/{id}`

Invoice number is generated client-side:

```js
const invoiceNumber = order
  ? `INV-${new Date(order.created_at || Date.now()).getFullYear()}-${String(
      order.id
    ).padStart(4, "0")}`
  : "";
```

Invoice displays:

- Brand name
- Logo
- Customer name
- Phone
- Email
- Telegram number
- Telegram username
- Date
- Order ID
- Billing address
- Shipping address
- Shipping method/fee
- Payment method
- Order items
- Product options
- Subtotal
- Shipping
- Total
- Status
- Status watermark

PDF generation:

- Uses `html2canvas` to capture invoice DOM.
- Uses `jsPDF` to create A4 PDF.
- Saves file as invoice number, for example `INV-2026-0001.pdf`.

Implemented:

- Browser print
- PDF download
- Invoice display
- Status watermark

Not implemented:

- Backend invoice generation
- Stored invoice records
- Persisted invoice number
- Stored invoice PDF
- Server-side receipt endpoint

---

## 17. Environment Variables

Secret values are not included. Values that might be credentials, tokens, passwords, private keys, or IDs are reported as present or `[REDACTED]`.

### Backend `.env`

Keys present:

```text
APP_NAME: present
APP_ENV: present
APP_KEY: [REDACTED]
APP_DEBUG: present
APP_URL: present
APP_LOCALE: present
APP_FALLBACK_LOCALE: present
APP_FAKER_LOCALE: present
APP_MAINTENANCE_DRIVER: present
BCRYPT_ROUNDS: present
LOG_CHANNEL: present
LOG_STACK: present
LOG_DEPRECATIONS_CHANNEL: present
LOG_LEVEL: present
DB_CONNECTION: present
DB_HOST: present
DB_PORT: present
DB_DATABASE: present
DB_USERNAME: present
DB_PASSWORD: [REDACTED]
MAIL_MAILER: present
MAIL_HOST: present
MAIL_PORT: present
MAIL_USERNAME: [REDACTED]
MAIL_PASSWORD: [REDACTED]
MAIL_ENCRYPTION: present
MAIL_FROM_ADDRESS: present
MAIL_FROM_NAME: present
SESSION_DRIVER: present
SESSION_LIFETIME: present
SESSION_ENCRYPT: present
SESSION_PATH: present
SESSION_DOMAIN: present
BROADCAST_CONNECTION: present
FILESYSTEM_DISK: present
QUEUE_CONNECTION: present
CACHE_STORE: present
MEMCACHED_HOST: present
REDIS_CLIENT: present
REDIS_HOST: present
REDIS_PASSWORD: [REDACTED]
REDIS_PORT: present
AWS_ACCESS_KEY_ID: [REDACTED]
AWS_SECRET_ACCESS_KEY: [REDACTED]
AWS_DEFAULT_REGION: present
AWS_BUCKET: present
AWS_USE_PATH_STYLE_ENDPOINT: present
VITE_APP_NAME: present
FRONTEND_URL: present
TELEGRAM_BOT_TOKEN: [REDACTED]
TELEGRAM_ORDERS_CHAT_ID: [REDACTED]
```

Non-secret configuration values observed:

```text
APP_ENV=local
APP_DEBUG=true
APP_URL=http://localhost
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=ecommerce_mini
DB_USERNAME=present
MAIL_MAILER=smtp
MAIL_HOST=sandbox.smtp.mailtrap.io
MAIL_PORT=2525
MAIL_FROM_ADDRESS=test@example.com
SESSION_DRIVER=file
FILESYSTEM_DISK=local
QUEUE_CONNECTION=database
CACHE_STORE=database
FRONTEND_URL=http://localhost:5173
```

### Backend `.env.example`

Keys present:

```text
APP_NAME
APP_ENV
APP_KEY
APP_DEBUG
APP_URL
APP_LOCALE
APP_FALLBACK_LOCALE
APP_FAKER_LOCALE
APP_MAINTENANCE_DRIVER
BCRYPT_ROUNDS
LOG_CHANNEL
LOG_STACK
LOG_DEPRECATIONS_CHANNEL
LOG_LEVEL
DB_CONNECTION
SESSION_DRIVER
SESSION_LIFETIME
SESSION_ENCRYPT
SESSION_PATH
SESSION_DOMAIN
BROADCAST_CONNECTION
FILESYSTEM_DISK
QUEUE_CONNECTION
CACHE_STORE
MEMCACHED_HOST
REDIS_CLIENT
REDIS_HOST
REDIS_PASSWORD
REDIS_PORT
MAIL_MAILER
MAIL_SCHEME
MAIL_HOST
MAIL_PORT
MAIL_USERNAME
MAIL_PASSWORD
MAIL_FROM_ADDRESS
MAIL_FROM_NAME
AWS_ACCESS_KEY_ID
AWS_SECRET_ACCESS_KEY
AWS_DEFAULT_REGION
AWS_BUCKET
AWS_USE_PATH_STYLE_ENDPOINT
VITE_APP_NAME
FRONTEND_URL
TELEGRAM_BOT_TOKEN
TELEGRAM_ORDERS_CHAT_ID
```

### Frontend `.env`

Keys present:

```text
VITE_PUBLIC_SITE_URL: present
VITE_API_BASE_URL: present
```

Non-secret values observed:

```text
VITE_PUBLIC_SITE_URL=https://smallshop.teamkh.com
VITE_API_BASE_URL=https://api.teamkh.com/api
```

Important local development implication:

- The frontend currently points to the remote API by default.
- To use local Laravel on Mac, this would need to be changed later to something like:

```text
VITE_API_BASE_URL=http://localhost:8000/api
```

This report did not change it.

---

## 18. Windows to Mac M2 Pro Compatibility

### Windows/XAMPP Evidence

The project appears previously run on Windows/XAMPP.

Evidence:

- SQL dump from phpMyAdmin/MariaDB.
- Dump metadata:
  - MariaDB `10.4.32`
  - PHP `8.2.12`
  - phpMyAdmin `5.2.1`
- Generated cached view paths contain:

```text
C:\xampp\htdocs\Sarana projects\ecommerce-mini
```

- Laravel logs contain stack traces from:

```text
C:/xampp/htdocs/Sarana projects/ecommerce-mini
```

These Windows paths were found in generated cache/log files, not in primary application source files.

### Hardcoded URLs / Ports

Backend `.env`:

```text
APP_URL=http://localhost
DB_HOST=127.0.0.1
DB_PORT=3306
FRONTEND_URL=http://localhost:5173
```

Root `vite.config.js` proxies:

```js
"/api": {
  target: "http://localhost:8000"
},
"/storage": {
  target: "http://localhost:8000"
}
```

Frontend `main.jsx` fallback:

```js
`${window.location.protocol}//${apiHost}:8000/api`
```

Frontend `.env` currently points to remote:

```text
VITE_API_BASE_URL=https://api.teamkh.com/api
```

Frontend Vite config allows:

```js
allowedHosts: ['smallshop.teamkh.com']
```

### Mac M2 Pro Requirements

To run locally on Mac M2 Pro, install/configure:

- PHP 8.2+
- Composer
- Node 22 LTS recommended
- npm
- MySQL or MariaDB compatible with Apple Silicon
- PHP MySQL extension/PDO MySQL
- A database named `ecommerce_mini`
- Import from `database/ecommerce_mini.sql` if existing project data is needed
- Mail credentials if testing password reset
- Telegram credentials if testing Telegram notifications

### Storage Compatibility

`storage/app/public` contains product/category media.

Expected symlink:

```text
public/storage -> storage/app/public
```

The symlink was not present during inspection.

Command needed later:

```bash
php artisan storage:link
```

### Database Compatibility

The `.env` expects MySQL/MariaDB at:

```text
127.0.0.1:3306
```

Historical logs include database connection problems:

- Unknown database `ecommerce_mini`
- Connection refused

This means Mac setup must ensure:

- MySQL/MariaDB is running.
- Database exists.
- Credentials match `.env`.
- SQL dump is imported if using existing data.

### Docker Compatibility

No Docker configuration was found.

Laravel Sail is present in Composer dev dependencies, but the project lacks Sail/Docker files.

---

## 19. Git Status

No `.git` directory was found in:

- Project root
- Immediate child directories checked during inspection

Git commands failed:

```text
fatal: not a git repository (or any of the parent directories): .git
```

Therefore:

- Current branch: unknown/not available.
- Remote repository: unknown/not available.
- Recent commits: unknown/not available.
- Branch list: unknown/not available.
- Clean/dirty working tree: cannot be determined because Git metadata is absent.

Gitignore files exist:

- `.gitignore`
- `ecommerce-frontend/.gitignore`
- `database/.gitignore`

Root `.gitignore` ignores:

- logs
- `.env`
- editor directories
- `/node_modules`
- `/vendor`
- `/public/storage`
- Laravel cache/pail files

Frontend `.gitignore` ignores:

- logs
- `node_modules`
- `dist`
- editor/system files

---

## 20. How to Run the Project

These commands are inferred from repository files. They were not executed as setup steps during inspection.

### Backend

Install dependencies if missing:

```bash
composer install
```

Create env file if missing:

```bash
cp .env.example .env
```

Generate app key if missing:

```bash
php artisan key:generate
```

Create MySQL/MariaDB database:

```bash
mysql -u root -p -e "CREATE DATABASE ecommerce_mini CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

Import existing SQL dump:

```bash
mysql -u root -p ecommerce_mini < database/ecommerce_mini.sql
```

Create public storage symlink:

```bash
php artisan storage:link
```

Serve backend:

```bash
php artisan serve
```

Default Laravel serve URL:

```text
http://127.0.0.1:8000
```

API base:

```text
http://127.0.0.1:8000/api
```

### Frontend

Move to frontend directory:

```bash
cd ecommerce-frontend
```

Install dependencies if missing:

```bash
npm install
```

Run Vite dev server:

```bash
npm run dev
```

Frontend script uses:

```bash
vite --host 0.0.0.0
```

Typical URL:

```text
http://localhost:5173
```

If port 5173 is occupied, Vite may choose another port unless strict port is configured. In the separate frontend config, strict port is not set.

### Important Before Local Run

For local Mac development, frontend `.env` currently points to:

```text
https://api.teamkh.com/api
```

To use local backend later, it should be changed to:

```text
http://localhost:8000/api
```

This report did not make that change.

Backend `.env` currently has:

```text
APP_URL=http://localhost
```

For local media URLs with `php artisan serve`, this likely should become:

```text
APP_URL=http://localhost:8000
```

This report did not make that change.

---

## 21. Confirmed Problems

### 1. Any Authenticated User Can Fetch Any Order by ID

Endpoint:

```text
GET /api/orders/{id}
```

Controller:

```php
public function show($id)
{
    $order = Order::with('items')->findOrFail($id);
    return response()->json($order);
}
```

Problem:

- No ownership check for customers.
- Any authenticated user can access another customer's order/invoice if they know the ID.

Impact:

- Privacy/security issue.
- Customer personal data, phone, address, Telegram, items, and payment method could be exposed.

### 2. Frontend Logout Does Not Revoke Backend Token

Backend `/logout` exists and deletes current token.

Frontend `Navbar.jsx` logout only removes:

```js
localStorage.removeItem("token");
localStorage.removeItem("user");
```

Problem:

- Sanctum token remains valid in `personal_access_tokens`.

Impact:

- Token continues to work if copied/stolen/reused.

### 3. Public Products Endpoint Returns Inactive Products

`ProductController@index` returns:

```php
$products = Product::with(['category', 'images'])->latest()->get();
```

Problem:

- It does not filter `is_active`.
- Frontend hides inactive products in shop/category views, but API still exposes them publicly.

Impact:

- Hidden products are still accessible through API.

### 4. Public Product Detail Endpoint Can Show Inactive Products

`ProductController@show` uses:

```php
$product = Product::with(['category', 'images'])->findOrFail($id);
```

Problem:

- It does not reject inactive products.

Impact:

- Hidden products may still be accessed if URL/API ID is known.

### 5. `APP_URL` Likely Incorrect for Local Media URLs

Backend `.env`:

```text
APP_URL=http://localhost
```

Controllers build media URLs with:

```php
asset('storage/' . $product->image)
```

Problem:

- If Laravel is served on `http://localhost:8000`, generated asset URLs may omit port `8000`.

Impact:

- Product/category uploaded images may fail to load locally.

### 6. Public Storage Symlink Missing

No `public/storage` symlink was found.

Problem:

- Uploaded media in `storage/app/public` will not be accessible through `/storage/...`.

Impact:

- Product/category images uploaded through admin may not load locally.

### 7. SQLite Database Is Incomplete for This Project

`database/database.sqlite` contains only Laravel default tables.

Problem:

- It lacks actual project tables.

Impact:

- Running with SQLite will not represent the current app unless migrations are run and data is seeded/imported separately.

### 8. Frontend `.env` Points to Remote API

Frontend `.env`:

```text
VITE_API_BASE_URL=https://api.teamkh.com/api
```

Problem:

- Local frontend development will hit remote API unless changed.

Impact:

- Local backend changes may appear not to work.
- Testing may affect or depend on remote environment.

### 9. Payment Verification Is Not Implemented

Problem:

- Only payment method text and static QR instructions exist.

Impact:

- Payment completion cannot be automatically verified.
- Admin must manually verify outside the system.

### 10. `users-stats` Counts Wrong Normal User Role

`UserController::stats()`:

```php
'total_normal_users' => User::where('role', 'user')->count(),
```

Problem:

- App creates normal customers with role `customer`, not `user`.

Impact:

- User statistics may be incorrect.

### 11. `OrderItem` Contains Old Commented Code

`app/Models/OrderItem.php` has an old commented-out model definition above the active one.

Problem:

- Not a runtime bug, but code cleanliness issue.

### 12. Historical Logs Contain Windows/XAMPP Paths

Generated logs/cache contain Windows paths.

Problem:

- Not active source logic, but noisy and environment-specific.

Impact:

- May confuse future debugging or AI/code review if logs are considered source truth.

---

## 22. Possible Problems

These require runtime testing or stakeholder decisions.

### 1. Product/Category Update via FormData Method Spoofing

Frontend uses:

```js
formData.append("_method", "PUT");
await axios.post(`/products/${editingId}`, formData, ...)
```

Backend route is:

```php
Route::put('/products/{product}', ...)
```

This is probably valid Laravel method spoofing, but should be tested with multipart FormData.

Same applies to categories.

### 2. Cart Merge Does Not Check Stock

`CartController@merge` increments/creates cart items but does not appear to check total quantity against current product stock.

Impact:

- Merged cart may exceed available stock.

Needs runtime test.

### 3. Checkout Does Not Check Stock Before Creating Order

Checkout calculates totals from product prices but does not reject quantities above stock at order creation.

Stock is checked later only when changing status to completed.

Impact:

- Pending orders can be created for unavailable stock.
- Admin may encounter stock errors when marking completed.

This may be intentional, but it needs business-rule confirmation.

### 4. Bootstrap Icons May Be Missing

Frontend uses many class names like:

```text
bi bi-cart3
bi bi-person-fill
bi bi-receipt
```

But `bootstrap-icons` is not listed in `ecommerce-frontend/package.json`.

Possible outcomes:

- Icons are loaded externally somewhere not inspected.
- Icons do not render.

Needs browser test.

### 5. Language Key Inconsistency

Some components define language maps using `ZH`, while global app language uses `CN`.

Examples:

- `OrderSuccess.jsx` has `ZH`.
- `Invoice.jsx` has `ZH`.
- Main app language selector uses `CN`.

Because these components fall back to English if key missing, Chinese text may not appear in all places.

Needs UI test.

### 6. Telegram Link Hardcoding

Several frontend places contain hardcoded Telegram/social links.

Impact:

- Might be fine for thesis demo.
- Might need config if deploying for real store.

### 7. Root Laravel Vite Setup May Be Unused

Root has `package.json` and `vite.config.js`, while actual frontend is under `ecommerce-frontend`.

Possible issue:

- Root `composer dev` runs root `npm run dev`, not frontend `ecommerce-frontend/npm run dev`.
- This may start an unused/default Laravel Vite setup.

Needs run-command verification.

### 8. Mail OTP Requires Valid SMTP

Password reset depends on SMTP environment.

Needs test with valid Mailtrap or SMTP credentials.

### 9. Telegram Notification Requires Valid Bot Config

Telegram service silently returns if token/chat ID missing.

Needs test with valid Telegram bot and chat ID.

### 10. Very New Frontend Dependency Versions

React 19, React Router 7, Vite 8, Node 25 local runtime are modern/new.

Possible issue:

- Some tools/packages may behave differently on Node 25 than Node 22 LTS.

Recommended runtime:

- Node 22 LTS.

---

## 23. Implemented Features

Customer:

- Register account.
- Login.
- Forgot password OTP request.
- Reset password with OTP.
- Browse categories.
- Browse products.
- Search products.
- Sort/filter products in frontend.
- View product details.
- View similar products.
- Select product variants.
- Add to cart.
- Guest cart.
- Authenticated cart.
- Cart quantity update.
- Cart item removal.
- Cart clear.
- Guest cart merge after login.
- Checkout form.
- Shipping method selection.
- Payment method selection.
- Order creation.
- Order success page.
- Bank transfer instruction display.
- ABA/ACLEDA QR display.
- Order history.
- Invoice view.
- Invoice print.
- Invoice PDF download.
- Multi-language UI in Khmer/English/Chinese partially.

Admin:

- Login as admin.
- Admin protected dashboard.
- Revenue metrics.
- Order metrics.
- Product metrics.
- Stock metrics.
- Chart visualizations.
- Product CRUD.
- Category CRUD.
- Product image upload.
- Product detail image upload.
- Product gallery upload.
- Product video upload.
- Product soft delete.
- Product restore.
- Product active/hidden toggle.
- Add product stock.
- User list.
- User creation.
- User edit.
- User role change.
- User password reset.
- User deletion with safety rules.
- Order list.
- Order status update.
- Order checked flag.
- Activity logs.
- Activity log soft delete.
- Activity log restore.

Backend/API:

- Sanctum token authentication.
- Role-based admin middleware.
- Inline request validation.
- Eloquent models.
- MySQL/MariaDB schema migrations.
- Telegram notification service.
- File storage through Laravel public disk.

---

## 24. Partially Implemented Features

### Payment

Implemented:

- Payment method selection.
- Bank transfer text.
- Static ABA/ACLEDA QR images.
- Payment method stored on order.

Missing:

- Verification.
- Transaction references.
- Webhooks/callbacks.
- Proof upload.
- Payment statuses.

### Staff Role

Implemented:

- Staff role can exist.
- Staff can see order links in frontend.
- Staff can update/check orders by controller permission.

Missing/limited:

- Staff has no dedicated backend middleware.
- Staff cannot access admin pages.
- Staff permissions are not centrally modeled.

### Inventory

Implemented:

- Product stock.
- Add stock.
- Prevent adding/updating authenticated cart above stock.
- Deduct stock when order completed.
- Restore stock when completed order becomes non-completed.

Partial/missing:

- No stock reservation at checkout.
- Checkout can create pending orders without deducting stock.
- Cart merge may not enforce stock.

### Invoice

Implemented:

- Frontend invoice display/print/PDF.

Missing:

- Backend PDF generation.
- Stored invoice number.
- Invoice database table.
- Server-side receipt record.

### Multi-language

Implemented:

- Language state and translations across many pages.

Partial:

- Some components use `ZH` while app uses `CN`, likely causing fallback to English in some Chinese views.

---

## 25. Missing/Planned Features

Missing or not found in repository:

- Real ABA payment integration.
- Real ACLEDA payment integration.
- KHQR generation.
- KHQR validation.
- Payment webhooks.
- Payment callbacks.
- Payment proof upload.
- Payment transaction/reference ID field.
- Separate payment status model/table.
- Server-side invoice generation.
- Stored invoice PDFs.
- Persisted invoice numbers.
- Customer profile page.
- Email verification flow.
- Token refresh/expiration UI.
- Centralized API service module.
- Centralized authorization policy classes.
- Laravel Form Request validation classes.
- Full automated test coverage for e-commerce flows.
- Docker/Sail runtime files.
- Production deployment documentation.
- Git metadata/history in current folder.

---

## 26. Important Unknowns

Unknowns that could not be answered from repository inspection alone:

- Whether the production API at `https://api.teamkh.com/api` is current and still active.
- Whether `https://smallshop.teamkh.com` is the intended production frontend.
- Whether the SQL dump is the latest source of truth for data.
- Whether there is an original Git repository elsewhere.
- Whether payment is supposed to remain manual for thesis scope.
- Whether admin/staff/customer permissions match the thesis proposal.
- Whether email reset works with the configured SMTP credentials.
- Whether Telegram notifications currently work with the configured bot/chat.
- Whether Bootstrap Icons are loaded elsewhere at runtime.
- Whether Node 25 works cleanly with this frontend in practice.
- Whether product/category method spoofing works correctly in the deployed server environment.
- Whether uploaded media URLs work locally after Mac setup.

---

## 27. Questions I Need to Answer

These are questions for the project owner/team:

1. Should local Mac development use the existing MariaDB dump `database/ecommerce_mini.sql`, or should the database be rebuilt from migrations with fresh seed data?
2. Is payment intended to stay as manual bank transfer/COD for the thesis demo, or is real KHQR/ABA/ACLEDA verification required?
3. Do you have the original Git repository or remote URL, or is this folder the only project copy?
4. Should staff users be allowed to update/check orders but not manage products/users?
5. Should hidden/inactive products be inaccessible from public API endpoints?
6. Should pending orders reserve stock immediately, or should stock only be deducted after admin marks completed?
7. Should invoices be official stored records, or is frontend-generated invoice output acceptable for thesis scope?
8. Should frontend local development use local Laravel API by default instead of the remote `api.teamkh.com` endpoint?
9. Are the hardcoded shop contact/social links and bank details placeholder demo data or real production data?
10. Should old generated logs/cache from Windows be cleaned later once Git/source safety is established?

---

## 28. Recommended Next Steps

Recommended sequence before making feature changes:

1. Preserve a backup of the current folder exactly as-is.
2. Confirm whether the original Git repository exists.
3. If Git metadata is missing permanently, initialize or reconnect Git only after team approval.
4. Decide database source of truth:
   - import `database/ecommerce_mini.sql`, or
   - run migrations and seed fresh data.
5. Configure Mac local environment:
   - PHP 8.2+
   - Composer
   - Node 22 LTS
   - MySQL/MariaDB
6. Update local-only environment settings later:
   - backend `APP_URL=http://localhost:8000`
   - frontend `VITE_API_BASE_URL=http://localhost:8000/api`
7. Run non-destructive checks:
   - `composer install`
   - `npm install` inside `ecommerce-frontend`
   - `php artisan route:list`
   - `php artisan test`
   - `npm run build`
8. Create storage symlink:
   - `php artisan storage:link`
9. Test local run:
   - Laravel API on port 8000
   - Vite frontend on port 5173
10. Fix confirmed security issues:
   - Add order ownership check for `GET /orders/{id}`.
   - Make frontend logout call backend `/logout`.
11. Decide payment thesis requirement:
   - manual QR display only, or
   - real payment verification integration.
12. Decide inventory rule:
   - reserve at checkout, or
   - deduct only when completed.
13. Clean up environment-specific artifacts later:
   - generated cache
   - logs
   - old commented code
14. Add focused tests around:
   - auth
   - customer order ownership
   - cart merge
   - checkout
   - order status stock deduction
   - admin permissions

---

## Appendix A. Backend Controllers Summary

### `AuthController`

Responsibilities:

- Login
- Register
- Logout
- Current user `/me`
- Send password reset OTP
- Reset password

Security notes:

- Passwords hashed.
- Uses Sanctum tokens.
- OTP code expires after 5 minutes.
- OTP attempts capped.

### `ProductController`

Responsibilities:

- Public product listing/detail
- Product creation/update/delete
- Product soft-delete restore/permanent delete
- Product active toggle
- Stock increase
- Media URL generation
- Product media upload/delete
- Activity logging

Important media logic:

```php
$product->image_url = $product->image
    ? asset('storage/' . $product->image)
    : null;
```

### `CategoryController`

Responsibilities:

- Public category listing
- Admin category creation/update/delete
- Category image upload/delete
- Prevent category delete if products exist
- Activity logging

### `CartController`

Responsibilities:

- Get authenticated user's cart
- Add to cart
- Update cart item
- Remove cart item
- Clear cart
- Merge guest cart into authenticated cart

### `OrderController`

Responsibilities:

- List orders
- Show order
- Checkout/store order
- Update status
- Mark checked
- Deduct/restore stock
- Normalize product options
- Send Telegram notification for customer orders

Important stock logic:

```php
if ($oldStatus !== 'completed' && $newStatus === 'completed') {
    $this->deductOrderStock($order);
}

if ($oldStatus === 'completed' && $newStatus !== 'completed') {
    $this->restoreOrderStock($order);
}
```

### `UserController`

Responsibilities:

- List users
- User stats
- Create user
- Update user
- Update role
- Reset password
- Delete user
- Activity logging

### `TelegramOrderNotifier`

Responsibilities:

- Send new customer order message to Telegram.
- Uses Telegram Bot API.
- Silently returns if token/chat ID missing.
- Logs warning if Telegram request fails.

---

## Appendix B. API Response Patterns

The backend generally returns JSON.

Examples:

Login success:

```json
{
  "message": "Login successful",
  "token": "[REDACTED]",
  "user": {}
}
```

Validation failure:

```json
{
  "message": "Validation failed",
  "errors": {}
}
```

Checkout success:

```json
{
  "message": "Order placed successfully",
  "order": {}
}
```

Cart add success:

```json
{
  "message": "Added to cart",
  "item": {}
}
```

Unauthorized/forbidden examples:

```json
{
  "message": "Unauthenticated"
}
```

```json
{
  "message": "Forbidden. Admin only."
}
```

---

## Appendix C. Evidence of Existing Data

The SQL dump contains sample/live-looking data for:

- users
- categories
- products
- carts
- cart_items
- orders
- order_items
- activity_logs
- personal_access_tokens

The report intentionally avoids reproducing personal data, emails, phone numbers, account numbers, tokens, or passwords from the dump.

Important general observation:

- The dump includes order history and activity logs through August 2026.
- It includes products such as phones, tablets, accessories, men's clothes, men's shoes, and men's accessories.
- It includes stored media paths matching `storage/app/public/products` and `storage/app/public/categories`.

---

## Appendix D. Files/Assets

Static frontend images:

- `ecommerce-frontend/public/images/Bank_Logo/`
- `ecommerce-frontend/public/images/QR/`
- `ecommerce-frontend/public/images/Smart Phone/`
- `ecommerce-frontend/public/images/iPad & Teblet/`
- `ecommerce-frontend/public/images/Men's Clothes/`
- `ecommerce-frontend/public/images/Men's Shoes/`
- `ecommerce-frontend/public/images/Men's Accessories/`
- `ecommerce-frontend/public/images/Phone Accessories/`

Uploaded backend media:

- `storage/app/public/categories/`
- `storage/app/public/products/`
- `storage/app/public/products/details/`
- `storage/app/public/products/gallery/`
- `storage/app/public/products/videos/`

Built frontend output:

- `ecommerce-frontend/dist/`

The built `dist` directory appears committed/copied into this folder, but frontend `.gitignore` would normally ignore `dist`.

---

## Appendix E. Read-only Commands Used

Representative read-only commands used during inspection:

```bash
pwd
rg --files
find . -maxdepth ...
sed -n ...
rg -n ...
sqlite3 database/database.sqlite .tables
sqlite3 database/database.sqlite .schema
php -v
node -v
npm -v
git status --short --branch
git branch --all --verbose --no-abbrev
```

Git commands failed because the directory is not a Git repository.

No package install, migration, server start, delete, reset, commit, or push command was executed.
