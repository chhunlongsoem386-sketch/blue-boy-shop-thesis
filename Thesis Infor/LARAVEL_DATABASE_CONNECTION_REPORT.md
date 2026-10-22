# Laravel Database Connection Report

Report date: 2026-09-09  
Project root: `/Users/mr/Documents/Sarana Project/ecommerce-mini`  
Phase: PHASE 3 ONLY - connect Laravel to local XAMPP MariaDB  
Target database: `ecommerce_mini`

## 1. Environment Change

Approved change made:

```text
DB_PORT=3306
```

changed to:

```text
DB_PORT=3308
```

File modified:

```text
.env
```

No other `.env` values were intentionally changed.

Current non-secret Laravel database values:

```text
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3308
DB_DATABASE=ecommerce_mini
DB_USERNAME=root
DB_PASSWORD=[REDACTED_DATABASE_PASSWORD] displayed]
```

## 2. Database Configuration

Target server:

```text
Server: XAMPP MariaDB
Host: 127.0.0.1
Port: 3308
Database: ecommerce_mini
User: root
Password: [REDACTED_DATABASE_PASSWORD] displayed]
```

Laravel resolved database configuration after the `.env` change:

```text
connection=mysql
host=127.0.0.1
port=3308
database=ecommerce_mini
username=root
```

## 3. Laravel Connection Test

Laravel was bootstrapped directly and used to run a read-only metadata query.

Query result:

```text
database: ecommerce_mini
port: 3308
server version: 10.4.28-MariaDB
```

Result:

```text
SUCCESS
```

This confirms Laravel is connecting to XAMPP MariaDB on `127.0.0.1:3308`, not native MySQL 9.6 on `3306`.

## 4. Read-Only Query Test

Laravel read-only table count:

```text
19 tables
```

Laravel read-only table names:

```text
activity_logs
cache
cache_locks
carts
cart_items
categories
failed_jobs
jobs
job_batches
migrations
orders
order_items
password_otps
password_reset_tokens
personal_access_tokens
products
product_images
sessions
users
```

Laravel read-only application counts:

```text
users: 19
products: 43
orders: 62
```

Result:

```text
SUCCESS
```

No table data was displayed.

## 5. Configuration Cache

Command run:

```sh
php artisan config:clear
```

Result:

```text
Configuration cache cleared successfully.
```

An attempted:

```sh
php artisan cache:clear
```

failed because Laravel tried to delete rows from the database-backed `cache` table:

```text
SQL: delete from `cache`
```

It was not retried because the phase requires read-only database verification and forbids modifying database tables.

Current `bootstrap/cache` inspection showed no `config.php` config cache file. Existing package/service cache files remain:

```text
packages.php
services.php
```

## 6. Result

Overall result:

```text
PASS
```

Confirmed:

- Laravel `.env` database port changed to `3308`.
- Laravel resolved the `mysql` connection to `127.0.0.1:3308`.
- Laravel connected to `ecommerce_mini`.
- Laravel confirmed the server version as `10.4.28-MariaDB`.
- Laravel saw 19 expected tables.
- Laravel successfully queried safe aggregate counts from `users`, `products`, and `orders`.
- No Laravel migrations were run.
- No Laravel seeders were run.
- No Laravel or React source code was modified.
- No database structure or table data was intentionally modified.
- No Laravel web server was started.
- No React/Vite server was started.
- No Cloudflare changes were made.

## 7. Problems / Warnings

Warnings:

1. `php artisan cache:clear` attempted to modify the database-backed cache table and failed before completion. It was not retried to preserve the no-database-modification rule.
2. Laravel now points to XAMPP MariaDB on port `3308`, while native MySQL 9.6 remains on port `3306`.
3. XAMPP MariaDB is x86_64, not native ARM64, but it is the approved database target for this phase.
4. The database user is `root` with local blank-password XAMPP access. This may be acceptable for local thesis development, but it is not production-safe.

Errors:

```text
No blocking Laravel database connection errors remain.
```

## 8. Next Step

Stop point:

```text
Laravel database connectivity verified.
```

Next phase, not executed:

```text
Start/test the Laravel application locally and verify API behavior against XAMPP MariaDB 127.0.0.1:3308.
```

