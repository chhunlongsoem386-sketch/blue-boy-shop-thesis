# Mac M2 Pro Migration Plan

This document is based on read-only inspection of the existing project at:

`/Users/mr/Documents/Sarana Project/ecommerce-mini`

Scope:

- Inspect the existing Laravel + React/Vite e-commerce project.
- Determine what is required to migrate development, database, and eventual hosting from the previous Windows 11 Parallels/XAMPP/Cloudflare Tunnel setup to macOS Apple Silicon on a Mac M2 Pro.
- Provide a safe migration plan.

Actions intentionally not performed:

- No source code changes.
- No package/composer file changes.
- No `.env` changes.
- No package installation.
- No database import.
- No database migration.
- No database data changes.
- No file deletion or renaming.
- No Git history changes.
- No commit or push.
- No Cloudflare configuration changes.

Secrets policy:

- Actual secrets, tokens, keys, API credentials, database passwords, and Cloudflare credentials are not included.
- Secret values are shown as `[REDACTED]` when relevant.

---

## 1. Current Architecture

The project is currently structured as a Laravel backend/API plus a separate React/Vite frontend.

Expected application architecture:

```text
Browser
  -> React/Vite frontend
  -> Laravel API
  -> MySQL/MariaDB database
```

For local development on Mac, the repository indicates this likely becomes:

```text
React/Vite dev server
  -> http://localhost:8000/api
  -> Laravel application
  -> MySQL/MariaDB on 127.0.0.1:3306
```

### Backend

Backend root:

```text
/
```

Main backend files:

- `composer.json`
- `composer.lock`
- `artisan`
- `routes/api.php`
- `routes/web.php`
- `app/Http/Controllers/Api/*`
- `app/Models/*`
- `app/Http/Middleware/AdminMiddleware.php`
- `config/*`
- `database/migrations/*`
- `database/ecommerce_mini.sql`

Backend responsibilities:

- API routes
- Authentication with Laravel Sanctum
- Product/category management
- Cart management
- Checkout/order creation
- Admin/staff order management
- User management
- Activity logs
- File uploads
- Telegram order notifications
- Password reset OTP email

### Frontend

Frontend root:

```text
ecommerce-frontend/
```

Main frontend files:

- `ecommerce-frontend/package.json`
- `ecommerce-frontend/package-lock.json`
- `ecommerce-frontend/vite.config.js`
- `ecommerce-frontend/src/main.jsx`
- `ecommerce-frontend/src/App.jsx`
- `ecommerce-frontend/src/components/ProtectedRoute.jsx`
- `ecommerce-frontend/src/components/Navbar.jsx`
- `ecommerce-frontend/src/ProductAdmin.jsx`
- `ecommerce-frontend/src/ProductDetail.jsx`
- `ecommerce-frontend/src/pages/*`
- `ecommerce-frontend/src/utils/checkout.js`

Frontend responsibilities:

- Customer shop UI
- Product/category browsing
- Product details
- Guest/authenticated cart UI
- Checkout UI
- Login/register/password reset
- Order history
- Invoice display/print/PDF
- Admin dashboard
- Product/category/user/order/admin pages

### Database

Active database engine indicated by backend `.env`:

```text
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=ecommerce_mini
```

The repository contains:

- `database/ecommerce_mini.sql`: full MariaDB/MySQL dump with e-commerce tables/data.
- `database/database.sqlite`: SQLite file with only default Laravel tables, not the full e-commerce schema/data.

Conclusion:

- The application is intended to use MySQL/MariaDB for the real e-commerce database.
- SQLite exists but is not the current complete application database.

### Public/Hosted URLs

User-provided Cloudflare Tunnel name:

```text
ecommerce-mini
```

User-provided hostnames:

```text
www.teamkh.com
smallshop.teamkh.com
api.teamkh.com
```

Repository references found:

- `https://smallshop.teamkh.com` in `config/cors.php` and frontend Vite config.
- `https://api.teamkh.com/api` in frontend `.env`.
- `http://www.teamkh.com` in Laravel session files under `storage/framework/sessions`.

No Cloudflare tunnel config was found in the repository.

---

## 2. Required Software

Required on Mac M2 Pro:

- PHP CLI/runtime
- Composer
- Node.js
- npm
- MySQL or MariaDB
- Git, ideally, although current folder has no `.git` metadata
- PHP extensions needed by Laravel and this app
- Optional but likely needed:
  - Cloudflare `cloudflared`
  - Mailtrap or SMTP service access
  - Telegram bot access

### PHP

Evidence:

- `composer.json`

Requirement:

```json
"php": "^8.2"
```

Local inspected Mac PHP version:

```text
PHP 8.2.30
```

### Composer

Evidence:

- `composer.json`
- `composer.lock`

Required because backend dependencies are Composer-managed.

### Laravel

Evidence:

- `composer.json`
- `composer.lock`

Required packages:

```json
"laravel/framework": "^12.0",
"laravel/sanctum": "^4.3",
"laravel/tinker": "^2.10.1"
```

Locked versions:

```text
laravel/framework v12.56.0
laravel/sanctum v4.3.1
laravel/tinker v2.11.1
```

### Node.js

Evidence:

- `ecommerce-frontend/package-lock.json`

Vite engine requirement:

```json
{
  "node": "^20.19.0 || >=22.12.0"
}
```

React Router DOM engine requirement:

```json
{
  "node": ">=20.0.0"
}
```

Local inspected Mac Node:

```text
v25.8.1
```

Recommendation:

- Use Node 22 LTS for stable Apple Silicon development unless project testing confirms Node 25 is acceptable.

### npm

Evidence:

- `ecommerce-frontend/package-lock.json`
- `ecommerce-frontend/package.json`

Local inspected npm:

```text
11.11.0
```

### MySQL/MariaDB

Evidence:

- `.env`
- `config/database.php`
- `database/ecommerce_mini.sql`

The SQL dump was generated from:

```text
MariaDB 10.4.32
phpMyAdmin 5.2.1
PHP 8.2.12
```

Mac options:

- MySQL 8.x
- MariaDB 10.x/11.x

Safest compatibility target:

- MariaDB, because the dump source was MariaDB.
- MySQL should likely work, but import should be tested on a copy.

### Git

Evidence:

- `.gitignore` exists.
- `git status` reports the directory is not a Git repository.

Git is required if continuing normal development safely, but this current folder has no Git metadata.

### Python

No Python runtime requirement was found in:

- `composer.json`
- frontend `package.json`
- app source
- scripts/configuration files inspected

Conclusion:

- Python is not required by this project based on repository evidence.

### Other System Dependencies

Likely needed:

- PHP extension `pdo_mysql` for MySQL/MariaDB.
- PHP extension `mbstring`.
- PHP extension `openssl`.
- PHP extension `tokenizer`.
- PHP extension `xml`.
- PHP extension `ctype`.
- PHP extension `json`.
- PHP extension `fileinfo`, needed for uploaded file validation.
- PHP extension `curl`, likely needed for Laravel HTTP client / Telegram notifications.

These are common Laravel requirements. The project itself specifically uses:

- Database via PDO MySQL.
- File upload validation.
- Laravel HTTP client for Telegram.
- SMTP mail.

No project-specific native Node module requiring special binary setup was identified beyond normal Vite/Rollup platform packages.

---

## 3. Required Versions

### Backend Version Requirements

| Requirement | Version | Source |
| --- | --- | --- |
| PHP | `^8.2` | `composer.json` |
| Laravel Framework | `^12.0`, locked `v12.56.0` | `composer.json`, `composer.lock` |
| Laravel Sanctum | `^4.3`, locked `v4.3.1` | `composer.json`, `composer.lock` |
| Laravel Tinker | `^2.10.1`, locked `v2.11.1` | `composer.json`, `composer.lock` |
| PHPUnit | `^11.5.50`, locked `11.5.55` | `composer.json`, `composer.lock` |
| Laravel Sail | `^1.41`, locked `v1.56.0` | `composer.json`, `composer.lock` |
| Laravel Pint | `^1.24`, locked `v1.29.0` | `composer.json`, `composer.lock` |
| Laravel Pail | `^1.2.2`, locked `v1.2.6` | `composer.json`, `composer.lock` |
| Faker | `^1.23`, locked `v1.24.1` | `composer.json`, `composer.lock` |

### Frontend Version Requirements

| Requirement | Version | Source |
| --- | --- | --- |
| Node.js | Vite requires `^20.19.0 || >=22.12.0` | `ecommerce-frontend/package-lock.json` |
| React | locked `19.2.4` | `ecommerce-frontend/package-lock.json` |
| React DOM | locked `19.2.4` | `ecommerce-frontend/package-lock.json` |
| React Router DOM | locked `7.14.0`; Node `>=20.0.0` | `ecommerce-frontend/package-lock.json` |
| Vite | locked `8.0.3` | `ecommerce-frontend/package-lock.json` |
| @vitejs/plugin-react | locked `6.0.1` | `ecommerce-frontend/package-lock.json` |
| Axios | locked `1.14.0` | `ecommerce-frontend/package-lock.json` |
| Bootstrap | locked `5.3.8` | `ecommerce-frontend/package-lock.json` |
| Chart.js | locked `4.5.1` | `ecommerce-frontend/package-lock.json` |
| react-chartjs-2 | locked `5.3.1` | `ecommerce-frontend/package-lock.json` |
| html2canvas | locked `1.4.1` | `ecommerce-frontend/package-lock.json` |
| jsPDF | locked `4.2.1` | `ecommerce-frontend/package-lock.json` |
| qrcode | locked `1.5.4` | `ecommerce-frontend/package-lock.json` |
| react-toastify | locked `11.1.0` | `ecommerce-frontend/package-lock.json` |

### Database Version Evidence

The SQL dump was generated from:

```text
Server version: 10.4.32-MariaDB
PHP Version: 8.2.12
phpMyAdmin version: 5.2.1
```

Exact target Mac database version is not specified by the project.

Safest target:

- MariaDB compatible with 10.4 dump syntax.

---

## 4. Database Migration

### Actual Database Engine Currently Used

The backend `.env` indicates MySQL:

```text
DB_CONNECTION=mysql
```

`database/ecommerce_mini.sql` is a MariaDB SQL dump.

Conclusion:

- The actual current intended database is MySQL/MariaDB.

### Database Name

From `.env` and SQL dump:

```text
ecommerce_mini
```

### Database Host

From `.env`:

```text
127.0.0.1
```

### Database Port

From `.env`:

```text
3306
```

### Username Format

From `.env`:

```text
DB_USERNAME=present
```

The actual username value is not included here. It appears to follow normal MySQL username format, not a socket path or URL.

### Required Database Configuration

Laravel config in `config/database.php` for MySQL uses:

- driver: `mysql`
- host from `DB_HOST`, default `127.0.0.1`
- port from `DB_PORT`, default `3306`
- database from `DB_DATABASE`
- username from `DB_USERNAME`
- password from `DB_PASSWORD`
- charset default `utf8mb4`
- collation default `utf8mb4_unicode_ci`
- strict mode enabled

### Available SQL Dump / Backup

Available:

```text
database/ecommerce_mini.sql
```

This dump contains:

- Schema
- Foreign keys
- Indexes
- Auto-increment values
- Existing data

### Migrations

Migrations exist under:

```text
database/migrations/
```

They define the e-commerce schema over time:

- users
- categories
- products
- carts
- cart_items
- orders
- order_items
- product_images
- password_otps
- personal_access_tokens
- activity_logs
- stock/status/payment fields
- checkout detail fields
- selected variant option fields

### Seeders

Seeder:

```text
database/seeders/DatabaseSeeder.php
```

It only creates a basic test user:

```php
User::factory()->create([
    'name' => 'Test User',
    'email' => 'test@example.com',
]);
```

It does not seed product/category/order data.

### Can the SQL Dump Be Imported on Mac?

Likely yes, if:

- MySQL/MariaDB is installed and running.
- Database `ecommerce_mini` exists.
- Character set/collation are compatible.
- User has permissions.
- The dump is imported with UTF-8/utf8mb4 support.

Because the dump source is MariaDB 10.4.32, MariaDB on Mac is the safest import target. MySQL may also work, but must be verified using a non-production copy.

### Windows-Specific Database Configuration

No hardcoded Windows database path was found in active database config.

Windows/XAMPP evidence exists in logs/cache, not active DB config:

- `C:/xampp/htdocs/...` in logs.
- `C:\xampp\htdocs\...` in cached views.

The SQL dump itself references:

```text
Host: 127.0.0.1
```

This is portable to Mac if MySQL/MariaDB listens on `127.0.0.1:3306`.

### Safest Database Migration Procedure

Do not run this until ready.

1. On Windows, stop writes to the existing app temporarily.
2. Export a fresh database dump from the current Windows database:

```bash
mysqldump --default-character-set=utf8mb4 -u <user> -p ecommerce_mini > ecommerce_mini_latest.sql
```

3. Copy the dump to the Mac.
4. On Mac, install/start MariaDB or MySQL.
5. Create a new empty database:

```bash
mysql -u <user> -p -e "CREATE DATABASE ecommerce_mini CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

6. Import the dump:

```bash
mysql --default-character-set=utf8mb4 -u <user> -p ecommerce_mini < ecommerce_mini_latest.sql
```

7. Verify tables:

```bash
mysql -u <user> -p -e "USE ecommerce_mini; SHOW TABLES;"
```

8. Verify row counts for important tables:

```bash
mysql -u <user> -p -e "USE ecommerce_mini; SELECT COUNT(*) FROM users; SELECT COUNT(*) FROM products; SELECT COUNT(*) FROM orders;"
```

9. Configure Laravel `.env` to point to Mac database.
10. Run Laravel read-only smoke checks.

Important:

- Use a fresh dump from Windows if Windows still has newer data than `database/ecommerce_mini.sql`.
- Do not run migrations on top of an imported dump until the `migrations` table is verified.
- Do not import into a database containing existing data unless a backup exists.

---

## 5. Laravel Setup

### PHP Requirement

From `composer.json`:

```json
"php": "^8.2"
```

### Composer Dependencies

Runtime:

```json
"laravel/framework": "^12.0",
"laravel/sanctum": "^4.3",
"laravel/tinker": "^2.10.1"
```

Dev:

```json
"fakerphp/faker": "^1.23",
"laravel/pail": "^1.2.2",
"laravel/pint": "^1.24",
"laravel/sail": "^1.41",
"mockery/mockery": "^1.6",
"nunomaduro/collision": "^8.6",
"phpunit/phpunit": "^11.5.50"
```

### Laravel Routing

`bootstrap/app.php` registers:

```php
web: __DIR__.'/../routes/web.php',
api: __DIR__.'/../routes/api.php',
commands: __DIR__.'/../routes/console.php',
health: '/up',
```

Local health path:

```text
/up
```

API paths:

```text
/api/*
```

### Storage Configuration

`config/filesystems.php`:

```php
'public' => [
    'driver' => 'local',
    'root' => storage_path('app/public'),
    'url' => rtrim(env('APP_URL', 'http://localhost'), '/').'/storage',
    'visibility' => 'public',
],
```

Expected symlink:

```php
'links' => [
    public_path('storage') => storage_path('app/public'),
],
```

Current inspection:

- `storage/app/public` exists.
- `public/storage` symlink was not found.

Eventually needed:

```bash
php artisan storage:link
```

### Uploaded Files

Controllers use:

- `Storage::disk('public')`
- `$request->file(...)->store(..., 'public')`

Upload paths:

- `categories`
- `products`
- `products/details`
- `products/gallery`
- `products/videos`

Validation:

- Images: jpg, jpeg, png, webp, max 2048 KB.
- Videos: mp4, mov, webm, max 20480 KB.

### Cache

`.env`:

```text
CACHE_STORE=database
```

Cache tables exist in migrations and SQL dump.

### Queue

`.env`:

```text
QUEUE_CONNECTION=database
```

Composer `dev` script runs:

```bash
php artisan queue:listen --tries=1 --timeout=0
```

No queued jobs were clearly identified as required for normal order flow. Telegram notification is called directly after checkout, not queued.

### Scheduler

No project-specific scheduler command was found in `routes/console.php`.

Laravel scheduler does not appear required by project-specific code from repository inspection.

### Mail

Password reset OTP uses:

```php
Mail::raw("Your password reset code is: {$code}", ...)
```

Mail env variables are required if testing forgot/reset password email.

### PDF/Invoice

Backend does not generate PDFs.

Invoice PDF generation is frontend-only using:

- `html2canvas`
- `jsPDF`

### CORS

`config/cors.php` allows:

```text
http://localhost:5173
http://127.0.0.1:5173
http://localhost:5174
http://127.0.0.1:5174
https://smallshop.teamkh.com
```

This supports local Vite and hosted frontend.

### Sanctum

Sanctum is used in token mode:

- Frontend stores token in localStorage.
- Axios sends `Authorization: Bearer <token>`.
- `auth:sanctum` protects API routes.

No cookie-based Sanctum SPA flow was found.

### Commands Eventually Used to Run Laravel Locally

Do not run until ready.

Install dependencies:

```bash
composer install
```

Create `.env` if missing:

```bash
cp .env.example .env
```

Generate key if needed:

```bash
php artisan key:generate
```

Create storage symlink:

```bash
php artisan storage:link
```

Serve Laravel:

```bash
php artisan serve
```

If needing explicit host/port:

```bash
php artisan serve --host=127.0.0.1 --port=8000
```

Optional queue listener, because Composer `dev` script includes it:

```bash
php artisan queue:listen --tries=1 --timeout=0
```

Optional logs:

```bash
php artisan pail --timeout=0
```

Testing later:

```bash
php artisan test
```

Route inspection later:

```bash
php artisan route:list
```

---

## 6. React/Vite Setup

### Frontend Location

```text
ecommerce-frontend/
```

### Node Requirement

From `ecommerce-frontend/package-lock.json`:

```text
Vite: ^20.19.0 || >=22.12.0
@vitejs/plugin-react: ^20.19.0 || >=22.12.0
react-router-dom: >=20.0.0
```

Recommended:

```text
Node 22 LTS
```

### npm Scripts

From `ecommerce-frontend/package.json`:

```json
"dev": "vite --host 0.0.0.0",
"build": "vite build",
"lint": "eslint .",
"preview": "vite preview"
```

### Vite Configuration

`ecommerce-frontend/vite.config.js`:

```js
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    allowedHosts: ['smallshop.teamkh.com'],
  },
})
```

This means:

- Frontend dev server listens on all interfaces.
- `smallshop.teamkh.com` is allowed as a host header.
- No fixed frontend port is configured in this frontend Vite config.
- Vite default port is typically 5173, but the project does not force it here.

Existing log:

```text
ecommerce-frontend/vite-dev.out.log
```

Shows a historical Vite local URL:

```text
http://localhost:5174/
```

This indicates Vite may have used 5174 previously, likely because 5173 was occupied.

### Root Vite Configuration

Root `vite.config.js`:

```js
server: {
  port: 5173,
  strictPort: true,
  proxy: {
    "/api": {
      target: "http://localhost:8000",
      changeOrigin: true,
      secure: false,
    },
    "/storage": {
      target: "http://localhost:8000",
      changeOrigin: true,
      secure: false,
    },
  },
}
```

Important:

- This root Vite config is for the Laravel root package.
- The real React app appears to be under `ecommerce-frontend/`.
- Root `composer dev` runs root `npm run dev`, which may not start the separate `ecommerce-frontend` app.
- For this project, frontend commands should likely be run from `ecommerce-frontend/`.

### Axios API Base URL

`ecommerce-frontend/src/main.jsx`:

```js
const localHosts = ["localhost", "127.0.0.1", "::1"];
const apiHost = localHosts.includes(window.location.hostname)
  ? "localhost"
  : window.location.hostname;

axios.defaults.baseURL =
  import.meta.env.VITE_API_BASE_URL || `${window.location.protocol}//${apiHost}:8000/api`;
axios.defaults.headers.common["Accept"] = "application/json";
```

Meaning:

- If `VITE_API_BASE_URL` exists, it is used.
- Otherwise, on localhost, API base becomes `http://localhost:8000/api`.
- Otherwise, it uses same hostname on port 8000.

Current frontend `.env`:

```text
VITE_PUBLIC_SITE_URL=https://smallshop.teamkh.com
VITE_API_BASE_URL=https://api.teamkh.com/api
```

For local Mac development, this likely needs to be changed later to:

```text
VITE_API_BASE_URL=http://localhost:8000/api
```

This document does not change it.

### Commands Eventually Used

Do not run until ready.

```bash
cd ecommerce-frontend
npm install
npm run dev
```

Build:

```bash
cd ecommerce-frontend
npm run build
```

Preview built app:

```bash
cd ecommerce-frontend
npm run preview
```

Lint:

```bash
cd ecommerce-frontend
npm run lint
```

---

## 7. Environment Variables

Secret values are not shown.

### Backend Variables

Variables from `.env.example`, config files, and source usage.

| Variable | Required? | Purpose | Mac change needed? |
| --- | --- | --- | --- |
| `APP_NAME` | Yes | Laravel app name | Probably no |
| `APP_ENV` | Yes | Environment name | Use `local` for Mac dev |
| `APP_KEY` | Yes | Laravel encryption key | Generate/copy securely; never expose |
| `APP_DEBUG` | Yes | Debug mode | `true` locally, `false` if publicly exposed |
| `APP_URL` | Yes | Backend URL and asset URL base | Yes, likely `http://localhost:8000` locally |
| `APP_LOCALE` | Optional | Laravel locale | Probably no |
| `APP_FALLBACK_LOCALE` | Optional | Fallback locale | Probably no |
| `APP_FAKER_LOCALE` | Optional | Faker locale | No |
| `APP_MAINTENANCE_DRIVER` | Optional | Maintenance mode driver | No |
| `BCRYPT_ROUNDS` | Optional | Password hashing cost | No |
| `LOG_CHANNEL` | Yes | Logging channel | No |
| `LOG_STACK` | Optional | Logging stack | No |
| `LOG_DEPRECATIONS_CHANNEL` | Optional | Deprecation logs | No |
| `LOG_LEVEL` | Yes | Log verbosity | No |
| `DB_CONNECTION` | Yes | Database driver | Keep `mysql` for imported DB |
| `DB_HOST` | Yes | Database host | Use Mac DB host, likely `127.0.0.1` |
| `DB_PORT` | Yes | Database port | Use Mac DB port, likely `3306` |
| `DB_DATABASE` | Yes | Database name | Keep/create `ecommerce_mini` |
| `DB_USERNAME` | Yes | DB user | Set to Mac DB user |
| `DB_PASSWORD` | Yes/optional depending DB user | DB password | Set securely, `[REDACTED]` |
| `SESSION_DRIVER` | Yes | Session storage | Current `file`; no required change |
| `SESSION_LIFETIME` | Optional | Session lifetime | No |
| `SESSION_ENCRYPT` | Optional | Session encryption | No |
| `SESSION_PATH` | Optional | Cookie path | No |
| `SESSION_DOMAIN` | Optional | Cookie domain | For token auth likely no local change |
| `BROADCAST_CONNECTION` | Optional | Broadcast driver | No |
| `FILESYSTEM_DISK` | Yes | Default disk | Current `local`; controllers use public disk explicitly |
| `QUEUE_CONNECTION` | Yes | Queue driver | Current `database`; no change if queue tables imported |
| `CACHE_STORE` | Yes | Cache store | Current `database`; no change if cache tables imported |
| `MEMCACHED_HOST` | Optional | Memcached host | Not needed unless using memcached |
| `REDIS_CLIENT` | Optional | Redis client | Not required by current `.env` cache/queue |
| `REDIS_HOST` | Optional | Redis host | Not required unless Redis enabled |
| `REDIS_PASSWORD` | Optional/secret | Redis password | `[REDACTED]`, likely not needed |
| `REDIS_PORT` | Optional | Redis port | Not required unless Redis enabled |
| `MAIL_MAILER` | Required for password reset | Mail driver | Configure for Mac/dev SMTP |
| `MAIL_SCHEME` | Optional | Mail scheme in example | No unless mail config requires |
| `MAIL_HOST` | Required for SMTP | SMTP host | Configure valid SMTP/Mailtrap |
| `MAIL_PORT` | Required for SMTP | SMTP port | Configure valid SMTP/Mailtrap |
| `MAIL_USERNAME` | Required for SMTP auth | SMTP username | `[REDACTED]` |
| `MAIL_PASSWORD` | Required for SMTP auth | SMTP password | `[REDACTED]` |
| `MAIL_ENCRYPTION` | Optional | SMTP encryption | Configure to provider |
| `MAIL_FROM_ADDRESS` | Required for mail | From address | Set valid address |
| `MAIL_FROM_NAME` | Required for mail | From display name | Probably no |
| `AWS_ACCESS_KEY_ID` | Optional/secret | S3 support | Not used unless S3 enabled |
| `AWS_SECRET_ACCESS_KEY` | Optional/secret | S3 support | `[REDACTED]` |
| `AWS_DEFAULT_REGION` | Optional | S3 region | Not used unless S3 enabled |
| `AWS_BUCKET` | Optional | S3 bucket | Not used unless S3 enabled |
| `AWS_USE_PATH_STYLE_ENDPOINT` | Optional | S3 behavior | Not used unless S3 enabled |
| `VITE_APP_NAME` | Optional | Laravel Vite app name | Probably no |
| `FRONTEND_URL` | Yes for Telegram links | Frontend URL used by Telegram service | Yes: local or public hostname depending environment |
| `TELEGRAM_BOT_TOKEN` | Optional/secret | Telegram notifications | `[REDACTED]`, required only for notifications |
| `TELEGRAM_ORDERS_CHAT_ID` | Optional/secret | Telegram order chat | `[REDACTED]`, required only for notifications |

### Frontend Variables

Variables from `ecommerce-frontend/.env.example` and source usage.

| Variable | Required? | Purpose | Mac change needed? |
| --- | --- | --- | --- |
| `VITE_PUBLIC_SITE_URL` | Optional | Public frontend URL | Use local or public depending environment |
| `VITE_API_BASE_URL` | Important | API URL used by Axios | Yes for local dev: should point to local Laravel API |

Current frontend `.env` values observed:

```text
VITE_PUBLIC_SITE_URL=https://smallshop.teamkh.com
VITE_API_BASE_URL=https://api.teamkh.com/api
```

No secrets are present in frontend `.env`, but this points local development to the remote API.

---

## 8. Windows-Specific Dependencies

Search targets included:

- `C:\`
- Windows drive patterns
- XAMPP
- Laragon
- WAMP
- PowerShell/batch files
- hardcoded localhost/IP/ports
- Cloudflare references
- public hostnames

### Findings Classified

| Finding | Location | Classification | Reason |
| --- | --- | --- | --- |
| `C:\xampp\htdocs\Sarana projects\ecommerce-mini` paths | `storage/framework/views/*.php` | C. No change required | Generated cached views only. Can be regenerated later; not source code. |
| `C:/xampp/htdocs/Sarana projects/ecommerce-mini` paths | `storage/logs/laravel.log` | C. No change required | Historical logs only. Not runtime config. |
| MariaDB/phpMyAdmin/XAMPP-style dump metadata | `database/ecommerce_mini.sql` | C. No change required | Dump metadata is informational; importable on Mac DB if compatible. |
| `DB_HOST=127.0.0.1` | `.env`, `config/database.php` default | C. No change required if DB runs locally | Portable localhost address. |
| `DB_PORT=3306` | `.env`, `config/database.php` | C. No change required if MySQL/MariaDB uses 3306 | Standard MySQL/MariaDB port. |
| `APP_URL=http://localhost` | `.env`, `config/app.php` default | B. Probably should change | For `php artisan serve` on port 8000, assets may need `http://localhost:8000`. |
| `VITE_API_BASE_URL=https://api.teamkh.com/api` | `ecommerce-frontend/.env` | A. Must change for local Mac dev | Local frontend would hit remote API instead of Mac Laravel. |
| `https://smallshop.teamkh.com` allowed origin | `config/cors.php` | C. No change required | Needed for hosted frontend. |
| Local CORS origins `localhost:5173`, `localhost:5174` | `config/cors.php` | C. No change required | Supports local Vite. |
| Root Vite proxy to `http://localhost:8000` | `vite.config.js` | C. No change required | Portable local API target. |
| Frontend fallback API `:8000/api` | `ecommerce-frontend/src/main.jsx` | C. No change required | Portable when `VITE_API_BASE_URL` absent. |
| Historical frontend dev URL `localhost:5174` | `ecommerce-frontend/vite-dev.out.log` | C. No change required | Log file only. |
| `.bat` files under `vendor/bin` | `vendor/bin/*.bat` | C. No change required | Composer-generated Windows launcher files; ignored for Mac. |
| `.ps1` files under `node_modules/.bin` | `ecommerce-frontend/node_modules/.bin/*.ps1` | C. No change required | npm-generated Windows launcher files; ignored for Mac. |
| `public/storage` missing | filesystem state | A. Must change for local media serving | Need `php artisan storage:link` later. Not Windows-specific but required on Mac. |

### No Findings

No repository Cloudflare config was found:

- No `cloudflared` config.
- No tunnel `config.yml`.
- No Cloudflare token.
- No Cloudflare scripts.

No Laragon/WAMP references were found in inspected source/config.

---

## 9. Apple Silicon Compatibility

### PHP / Laravel

Laravel/PHP dependencies are pure PHP Composer packages and should run on Apple Silicon if PHP 8.2+ and required extensions are installed.

Potential native requirements:

- `pdo_mysql` for MySQL/MariaDB.
- `curl` for Laravel HTTP client / Telegram notification.
- `fileinfo` for file upload MIME validation.
- `openssl`, `mbstring`, `xml`, `ctype`, `json`, `tokenizer`.

Risk:

- Low to medium. Main risk is missing PHP extensions, not architecture incompatibility.

### Composer Packages

No x86-only Composer package was identified.

Laravel Sail is present but no Docker files are present. Sail itself is not required unless Docker workflow is later introduced.

### Node / Vite / React

Most frontend packages are JavaScript.

Potential native/binary concern:

- Vite/Rollup ecosystem may install platform-specific optional packages for macOS ARM64.
- Running `npm install` on Mac should resolve the correct platform packages.

Risk:

- Medium if reusing `node_modules` copied from Windows.
- Low if running a clean `npm install` on Mac.

Recommendation:

- Do not rely on copied Windows `node_modules`.
- Install dependencies on Mac from `package-lock.json`.

### Database

MySQL/MariaDB on Apple Silicon is supported.

Potential risks:

- Import compatibility between MariaDB dump and chosen MySQL/MariaDB version.
- Character set/collation.
- File path assumptions are not present in DB config.

Recommendation:

- Use MariaDB for closest compatibility with dump source.
- Import into a fresh database first.
- Verify table counts and application behavior.

### PDF/Invoice

PDF generation is browser-side using `html2canvas` and `jsPDF`.

Apple Silicon risk:

- Low. Browser JavaScript libraries should be portable.

### Image/File Uploads

Backend validates MIME types and stores files through Laravel storage.

Apple Silicon risk:

- Low if PHP `fileinfo` extension is installed and `public/storage` symlink exists.

### Cloudflare Tunnel

`cloudflared` supports macOS Apple Silicon.

Risk:

- Medium/high due to deployment routing and DNS/tunnel credentials, not CPU architecture.

---

## 10. Cloudflare Tunnel Migration

### Repository Cloudflare Configuration

Result:

- No Cloudflare Tunnel configuration found in repository.
- No `cloudflared` references found in source/config.
- No tunnel token file found.
- No Cloudflare config YAML found.
- No Cloudflare scripts found.

### Hostname References in Repository

Found:

```text
https://smallshop.teamkh.com
https://api.teamkh.com/api
http://www.teamkh.com
```

Locations:

- `config/cors.php`
- `ecommerce-frontend/.env`
- `ecommerce-frontend/vite.config.js`
- generated Laravel session files under `storage/framework/sessions`

### Information Needed from Existing Windows Setup

Need from Windows environment:

- Cloudflare Tunnel ID/name confirmation for `ecommerce-mini`.
- Whether tunnel runs via token or named tunnel credentials JSON.
- Current `cloudflared` config file, likely `config.yml`.
- Current ingress rules.
- Current service targets for:
  - `www.teamkh.com`
  - `smallshop.teamkh.com`
  - `api.teamkh.com`
- Whether frontend is served by Vite dev server, a static build server, Laravel, Nginx/Apache, or another process.
- Whether API is served by `php artisan serve`, Apache/XAMPP, Nginx, or another server.
- Current local ports used on Windows.
- Cloudflare Access/Zero Trust settings, if any.
- DNS records pointing to the tunnel.
- TLS/HTTPS behavior.
- Any environment-specific firewall rules.

Do not expose tunnel tokens or credentials in chat or documents.

### What Should Eventually Point to the Mac

The Cloudflare tunnel ingress on Mac should eventually route public hostnames to Mac-local services.

Likely target architecture:

```text
smallshop.teamkh.com
  -> frontend service on Mac

api.teamkh.com
  -> Laravel API service on Mac

www.teamkh.com
  -> either frontend service or redirect/alias, depending desired public behavior
```

### Separate Ingress Routes Needed?

Likely yes.

Reason:

- Frontend and API are separate apps/services in this repository.
- Frontend expects API at `https://api.teamkh.com/api`.
- CORS explicitly allows frontend origin `https://smallshop.teamkh.com`.

Expected public architecture:

```text
smallshop.teamkh.com -> React/Vite/static frontend
api.teamkh.com       -> Laravel backend/API
```

`www.teamkh.com` purpose is unknown from repository alone.

### Does Application Code Need Changing for Cloudflare?

Maybe, but not necessarily.

Potential app-level config updates later:

- Backend `APP_URL` should match public API or local backend depending environment.
- Backend `FRONTEND_URL` should match public frontend for Telegram/invoice links.
- Frontend `VITE_API_BASE_URL` should match `https://api.teamkh.com/api` for production.
- CORS should include public frontend origin.

Currently:

- `config/cors.php` already includes `https://smallshop.teamkh.com`.
- frontend `.env` already points to `https://api.teamkh.com/api`.
- frontend Vite config allows `smallshop.teamkh.com`.

No code-level Cloudflare SDK/config exists.

### Cloudflare Migration Caution

High-risk point:

- Running the same tunnel from Mac and Windows at the same time, or changing DNS/ingress incorrectly, could interrupt the public site/API.

Safe approach:

1. Document current Windows tunnel config first.
2. Reproduce on Mac.
3. Test Mac services locally.
4. Temporarily test tunnel with a staging hostname if available.
5. Stop Windows tunnel only when Mac tunnel is ready.
6. Start Mac tunnel.
7. Verify public hostnames.
8. Keep rollback path: restart Windows tunnel.

---

## 11. Git

### Is This a Git Repository?

No.

Command result:

```text
fatal: not a git repository (or any of the parent directories): .git
```

No `.git` directory was found in the project root.

### Current Branch

Unknown / not available.

### Remote Configured?

Unknown / not available.

### Uncommitted Changes?

Cannot be determined because Git metadata is absent.

### Ignored Files

Root `.gitignore` exists.

Important ignored paths/patterns:

```text
*.log
.DS_Store
.env
.env.backup
.env.production
/.vscode
/node_modules
/public/build
/public/hot
/public/storage
/storage/*.key
/storage/pail
/vendor
```

Frontend `.gitignore` exists.

Important ignored paths/patterns:

```text
logs
*.log
node_modules
dist
dist-ssr
*.local
.vscode/*
.idea
.DS_Store
```

### Is `.env` Tracked?

Cannot be determined because this is not currently a Git repository.

However:

- Root `.gitignore` ignores `.env`.
- Frontend `.gitignore` ignores `*.local`, but not `.env` explicitly.

### Are Important Database Files Tracked?

Cannot be determined because Git metadata is absent.

Files exist:

- `database/ecommerce_mini.sql`
- `database/database.sqlite`

Root `.gitignore` does not ignore `database/ecommerce_mini.sql`.

`database/.gitignore` exists but was not needed for Git status because no Git repository exists.

### Git Recommendation

Before migration work:

- Locate the original Git repository if possible.
- If unavailable, create a new repository from this exact project state only after making a backup.
- Ensure `.env` and secret files are not committed.
- Decide whether SQL dump should be versioned or stored separately as a backup artifact.

---

## 12. Step-by-Step Migration Plan

This is a planning document. Do not execute until ready.

### PHASE 1 — Prepare Mac

What to do:

- Install PHP 8.2+.
- Install Composer.
- Install Node 22 LTS recommended.
- Install npm.
- Install MySQL or MariaDB.
- Install Git.
- Optional: install Cloudflare `cloudflared`.

Why:

- Matches project runtime requirements from Composer and package-lock.
- Prepares Mac to run backend, frontend, and database locally.

Commands when known:

```bash
php -v
composer --version
node -v
npm -v
mysql --version
git --version
```

Verify before next phase:

- PHP version satisfies `^8.2`.
- Node satisfies `^20.19.0 || >=22.12.0`.
- Composer runs.
- MySQL/MariaDB starts locally.
- `pdo_mysql` PHP extension is available.

Possible verification command:

```bash
php -m | grep -i pdo
php -m | grep -i mysql
```

### PHASE 2 — Copy/Clone Project

What to do:

- Prefer cloning/restoring the original Git repository if available.
- If no Git repository exists, copy current project folder after making a full backup.

Why:

- Git history gives safety and traceability.
- Current folder has no `.git`, so exact provenance is unknown.

Commands when known:

If original repo exists:

```bash
git clone <repo-url> ecommerce-mini
```

If using current folder:

```bash
cp -R "/path/to/ecommerce-mini" "/safe/backup/ecommerce-mini-backup"
```

Verify before next phase:

- Project files exist.
- `composer.json` exists.
- `ecommerce-frontend/package.json` exists.
- `database/ecommerce_mini.sql` exists if using included dump.

### PHASE 3 — Install Dependencies

What to do:

- Install backend Composer dependencies.
- Install frontend npm dependencies from lockfile.

Why:

- Do not reuse Windows `vendor` or `node_modules` as the source of truth.
- Mac/ARM should install platform-correct dependencies.

Commands:

```bash
composer install
```

```bash
cd ecommerce-frontend
npm install
```

Verify before next phase:

- `vendor/` exists.
- `ecommerce-frontend/node_modules/` exists.
- No native package errors.
- `composer.lock` and `package-lock.json` are respected.

Note:

- These commands were not run during this planning task.

### PHASE 4 — Configure Environment

What to do:

- Create or adjust backend `.env`.
- Create or adjust frontend `.env`.
- Keep secrets out of Git.

Why:

- Current backend `.env` expects local MySQL/MariaDB.
- Current frontend `.env` points to remote `https://api.teamkh.com/api`, which is wrong for local-only testing.

Likely backend local values:

```text
APP_ENV=local
APP_DEBUG=true
APP_URL=http://localhost:8000
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=ecommerce_mini
DB_USERNAME=<mac-db-user>
DB_PASSWORD=[REDACTED]
FRONTEND_URL=http://localhost:5173
```

Likely frontend local values:

```text
VITE_PUBLIC_SITE_URL=http://localhost:5173
VITE_API_BASE_URL=http://localhost:8000/api
```

Commands if `.env` missing:

```bash
cp .env.example .env
php artisan key:generate
```

For frontend if `.env` missing:

```bash
cd ecommerce-frontend
cp .env.example .env
```

Verify before next phase:

- Backend `.env` points to Mac DB.
- Frontend API base points to Mac Laravel for local testing.
- Secret values are present only locally, not committed.
- `APP_URL` includes `:8000` if using `php artisan serve`.

### PHASE 5 — Move Database

What to do:

- Choose source of truth:
  - use existing `database/ecommerce_mini.sql`, or
  - export fresh dump from Windows.
- Create Mac database.
- Import dump into Mac database.

Why:

- Existing SQLite file is incomplete.
- Seeder does not create product/order/category data.
- MySQL/MariaDB dump preserves current data.

Commands:

Create database:

```bash
mysql -u <user> -p -e "CREATE DATABASE ecommerce_mini CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

Import dump:

```bash
mysql --default-character-set=utf8mb4 -u <user> -p ecommerce_mini < database/ecommerce_mini.sql
```

If exporting from Windows first:

```bash
mysqldump --default-character-set=utf8mb4 -u <user> -p ecommerce_mini > ecommerce_mini_latest.sql
```

Verify before next phase:

```bash
mysql -u <user> -p -e "USE ecommerce_mini; SHOW TABLES;"
```

Important row count checks:

```bash
mysql -u <user> -p -e "USE ecommerce_mini; SELECT COUNT(*) AS users FROM users;"
mysql -u <user> -p -e "USE ecommerce_mini; SELECT COUNT(*) AS products FROM products;"
mysql -u <user> -p -e "USE ecommerce_mini; SELECT COUNT(*) AS orders FROM orders;"
```

Do not run migrations over imported data until migration table state is verified.

### PHASE 6 — Start Laravel

What to do:

- Ensure storage symlink.
- Start Laravel backend.
- Optionally start queue listener.

Why:

- Frontend needs Laravel API.
- Uploaded product/category media need `/storage` URL support.

Commands:

```bash
php artisan storage:link
php artisan serve --host=127.0.0.1 --port=8000
```

Optional:

```bash
php artisan queue:listen --tries=1 --timeout=0
```

Verify before next phase:

- Backend responds at:

```text
http://127.0.0.1:8000/up
```

- API test responds:

```text
http://127.0.0.1:8000/api/test
```

- Product API responds:

```text
http://127.0.0.1:8000/api/products
```

- Storage media URLs work.

### PHASE 7 — Start React/Vite

What to do:

- Start frontend dev server from `ecommerce-frontend`.

Why:

- The React app lives in `ecommerce-frontend`, not the Laravel root Vite setup.

Commands:

```bash
cd ecommerce-frontend
npm run dev
```

Verify before next phase:

- Vite prints local URL.
- Browser can open frontend.
- Frontend calls local API, not `https://api.teamkh.com/api`.
- Products/categories load.

### PHASE 8 — Test Locally

What to test:

- Home page loads.
- Categories load.
- Products load.
- Product detail loads.
- Images/video load.
- Guest cart works.
- Register works.
- Login works.
- Guest cart merge works.
- Authenticated cart works.
- Checkout creates order.
- Order success page shows correct payment instructions.
- Order history loads.
- Invoice loads.
- Invoice print/download works.
- Admin dashboard loads.
- Admin product/category/user pages load.
- Order status update deducts/restores stock correctly.
- Password reset email sends if SMTP configured.
- Telegram notification sends if configured.

Verify before next phase:

- No Laravel errors.
- No browser console errors for critical flows.
- No CORS errors.
- No broken API base URL.
- No missing media due to storage symlink or APP_URL.

### PHASE 9 — Move Cloudflare Tunnel

What to do:

- Retrieve existing Windows tunnel config.
- Install/configure `cloudflared` on Mac.
- Recreate ingress routes.
- Point hostnames to Mac local services.
- Stop Windows tunnel only when Mac tunnel is ready.
- Start Mac tunnel.

Why:

- Public hostnames currently depend on Cloudflare Tunnel running from Windows.
- Migration moves hosting path to Mac.

Information needed first:

- Existing tunnel config.
- Existing ingress mappings.
- Existing local service ports.
- Tunnel token or credentials file, handled securely.

Possible ingress concept, not confirmed from repository:

```yaml
tunnel: ecommerce-mini
credentials-file: /path/to/credentials.json

ingress:
  - hostname: smallshop.teamkh.com
    service: http://localhost:<frontend-port>
  - hostname: api.teamkh.com
    service: http://localhost:8000
  - hostname: www.teamkh.com
    service: http://localhost:<frontend-port>
  - service: http_status:404
```

Do not use this blindly. It must be compared with the Windows config.

Verify before next phase:

- `smallshop.teamkh.com` loads frontend.
- `api.teamkh.com/api/test` reaches Laravel API.
- Login works from public frontend.
- CORS allows public frontend.
- Media URLs work publicly.
- Windows tunnel can be restarted as rollback if needed.

### PHASE 10 — Test From Another Device

What to do:

- Test public hostnames from phone or another computer.
- Test local network access if desired.
- Test Cloudflare-routed access.

Why:

- Confirms Mac-hosted tunnel works beyond the Mac itself.

Verify:

- Frontend loads on another device.
- API works.
- Login/register works.
- Product images load.
- Checkout works.
- Admin login works.
- No mixed-content errors.
- No CORS errors.
- No stale DNS/tunnel routing to Windows.

---

## 13. Verification Checklist

### Mac Runtime

- [ ] PHP is installed and version satisfies `^8.2`.
- [ ] Composer is installed.
- [ ] Node version satisfies `^20.19.0 || >=22.12.0`.
- [ ] npm is installed.
- [ ] MySQL/MariaDB is installed and running.
- [ ] PHP `pdo_mysql` extension is enabled.
- [ ] Git situation is clarified.

### Project Files

- [ ] `composer.json` exists.
- [ ] `composer.lock` exists.
- [ ] `ecommerce-frontend/package.json` exists.
- [ ] `ecommerce-frontend/package-lock.json` exists.
- [ ] `database/ecommerce_mini.sql` or fresh Windows dump exists.
- [ ] `.env` is present locally and not exposed.
- [ ] `ecommerce-frontend/.env` is present locally and not exposing secrets.

### Backend

- [ ] `composer install` completed.
- [ ] `.env` has Mac DB credentials.
- [ ] `APP_URL` matches Laravel local URL.
- [ ] `php artisan storage:link` completed.
- [ ] `php artisan serve` starts.
- [ ] `/up` responds.
- [ ] `/api/test` responds.
- [ ] `/api/products` responds.

### Database

- [ ] Database `ecommerce_mini` exists.
- [ ] SQL dump imported successfully.
- [ ] Tables exist.
- [ ] Users/products/orders row counts look correct.
- [ ] Laravel can connect to DB.

### Frontend

- [ ] `npm install` completed in `ecommerce-frontend`.
- [ ] `npm run dev` starts.
- [ ] Frontend opens in browser.
- [ ] Frontend uses local API for local testing.
- [ ] No critical console errors.
- [ ] No CORS errors.

### App Flow

- [ ] Products load.
- [ ] Categories load.
- [ ] Product details load.
- [ ] Images load.
- [ ] Guest cart works.
- [ ] Login works.
- [ ] Register works.
- [ ] Cart merge works.
- [ ] Checkout works.
- [ ] Order history works.
- [ ] Invoice works.
- [ ] Admin dashboard works.
- [ ] Admin product management works.
- [ ] Admin user management works.
- [ ] Order status updates work.
- [ ] Stock changes correctly.

### Cloudflare

- [ ] Existing Windows tunnel config documented.
- [ ] Tunnel token/credentials handled securely.
- [ ] Mac `cloudflared` installed.
- [ ] Mac tunnel config matches intended ingress.
- [ ] Windows tunnel rollback path available.
- [ ] Public frontend hostname works.
- [ ] Public API hostname works.
- [ ] Public login works.
- [ ] Public media URLs work.

---

## 14. Risk Assessment

### LOW RISK

Things that should transfer directly:

- Laravel source code.
- React source code.
- Composer-managed PHP dependencies when installed fresh.
- npm-managed frontend dependencies when installed fresh.
- Static frontend images.
- Uploaded media files under `storage/app/public`.
- MySQL/MariaDB schema/data if imported into compatible MariaDB/MySQL.
- Browser-side invoice generation.
- Token-based Sanctum API auth model.
- Localhost development architecture.

### MEDIUM RISK

Things that need verification:

- Importing MariaDB 10.4 dump into chosen Mac MySQL/MariaDB version.
- Correct Mac DB credentials and permissions.
- `APP_URL` and storage media URL behavior.
- Missing `public/storage` symlink.
- Frontend `.env` currently pointing to remote API.
- Root Vite config versus actual `ecommerce-frontend` Vite config.
- Node 25 compatibility versus safer Node 22 LTS.
- Bootstrap Icons availability at runtime.
- Mailtrap/SMTP behavior.
- Telegram notification behavior.
- Cart merge stock behavior.
- Order ownership/security behavior.
- Chinese language fallback where components use `ZH` while app uses `CN`.

### HIGH RISK

Issues that could affect existing application/data/Cloudflare deployment:

1. Database migration could overwrite or lose existing data if import is done into the wrong database or without backups.
2. Using an outdated `database/ecommerce_mini.sql` could miss newer Windows production data if the Windows DB changed after the dump.
3. Running migrations on top of an imported live-style dump without checking migration state could alter schema unexpectedly.
4. Changing Cloudflare Tunnel routing without documenting the Windows config could break public hostnames.
5. Running Windows and Mac tunnel services with conflicting ingress or stopping Windows tunnel before Mac is verified could cause downtime.
6. Frontend local testing can accidentally target `https://api.teamkh.com/api`, causing confusion or unwanted interaction with the remote API.
7. Public exposure with `APP_DEBUG=true` would be unsafe if the Mac tunnel exposes local Laravel directly.
8. Order privacy issue in `GET /api/orders/{id}` exists before migration and could remain publicly exploitable after Cloudflare migration.

---

## 15. Questions / Unknowns

1. Is `database/ecommerce_mini.sql` the latest database backup, or does the Windows environment contain newer data?
2. What exact MySQL/MariaDB username/password is intended on the Mac? Values must be handled securely and not shared in chat.
3. Is the original Git repository available, and what is its remote URL?
4. Should the Mac run MariaDB for closest dump compatibility, or is MySQL preferred?
5. Was the Windows backend served by XAMPP Apache, `php artisan serve`, Nginx, or another server?
6. Was the Windows frontend served by Vite dev server, static `dist`, Apache, Nginx, or another server?
7. What exact local ports were Cloudflare Tunnel ingress rules using on Windows?
8. What is the current Cloudflare Tunnel `config.yml` or equivalent ingress configuration?
9. Does the tunnel use a named tunnel credentials JSON file or a remotely managed tunnel token?
10. What should `www.teamkh.com` serve: the same frontend as `smallshop.teamkh.com`, a redirect, or something else?
11. Should public production frontend remain `smallshop.teamkh.com`?
12. Should public production API remain `api.teamkh.com/api`?
13. Should payment remain manual bank transfer/COD, or will real KHQR/ABA/ACLEDA verification be added?
14. Should pending orders reserve/deduct stock at checkout, or only after admin marks completed?
15. Should hidden/inactive products be blocked at the API level?
16. Should customer invoice/order access be restricted to the order owner?
17. Should frontend logout revoke the backend Sanctum token?
18. Are the current SMTP/Mailtrap credentials still valid?
19. Are the current Telegram bot token and chat ID still valid?
20. Are hardcoded bank account/contact/social values demo data or production values?
21. Should generated Windows cache/log/session files be cleaned after a backup is made?
22. Should `dist/`, `vendor/`, `node_modules/`, SQL dumps, and uploaded media be tracked or ignored in the eventual Git workflow?

