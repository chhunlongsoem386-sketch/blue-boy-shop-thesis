# Mac Environment Check

Read-only environment inspection for running the `ecommerce-mini` Laravel + React/Vite project locally on Mac M2 Pro.

Project path:

`/Users/mr/Documents/Sarana Project/ecommerce-mini`

Inspection constraints followed:

- No project source code was modified.
- No package files were modified.
- No Composer files were modified.
- No `.env` files were modified.
- No packages were installed.
- No database was changed.
- No migrations were run.
- No Git state was changed.
- No Cloudflare configuration was changed.

Secrets policy:

- Secret values were not printed.
- This report only includes non-secret environment values relevant to local readiness.

---

## Summary

| Status | Count |
| --- | ---: |
| READY | 13 |
| MISSING | 2 |
| NEEDS ATTENTION | 2 |

Overall result:

The Mac is mostly ready for PHP/Laravel and React/Vite development, but the database layer is not ready yet. A MySQL client exists, but it is an old x86_64 MySQL 5.7 client, the `mariadb` CLI is not installed, and no MySQL/MariaDB server is currently reachable. The frontend `.env` also currently points to the remote production-style API instead of a local Laravel API.

---

## Readiness Table

| # | Item | Status | Current Value | Required Value for This Project | What We Should Do Later |
| ---: | --- | --- | --- | --- | --- |
| 1 | macOS version | READY | macOS `26.6.2`, build `25G83` | macOS capable of running PHP 8.2+, Node 20.19+/22.12+, MySQL/MariaDB | No action required from project evidence. |
| 2 | CPU architecture | READY | `arm64` | Apple Silicon / ARM64 for Mac M2 Pro | No action required. |
| 3 | PHP version | READY | PHP `8.2.30` | `^8.2` from `composer.json` | No action required. |
| 4 | PHP extensions required by Laravel project | READY | Required extensions present: `bcmath`, `ctype`, `curl`, `dom`, `fileinfo`, `filter`, `gd`, `json`, `mbstring`, `mysqli`, `mysqlnd`, `openssl`, `PDO`, `pdo_mysql`, `pdo_sqlite`, `session`, `SimpleXML`, `tokenizer`, `xml`, `xmlreader`, `xmlwriter`, `zip` | Laravel/PHP runtime plus MySQL, file upload validation, HTTP client, and XML/string support | No action required unless runtime testing reveals extension-specific errors. |
| 5 | Composer version | READY | Composer `2.9.5`, using PHP `8.2.30` | Composer available for Laravel dependencies | No action required. |
| 6 | Node.js version | READY | Node `v25.8.1` | Vite requires `^20.19.0 || >=22.12.0`; React Router requires `>=20.0.0` | Current version satisfies requirements. Consider Node 22 LTS later for stability if any frontend tooling issue appears. |
| 7 | npm version | READY | npm `11.11.0` | npm available for frontend dependencies/scripts | No action required. |
| 8 | MySQL version, if installed | NEEDS ATTENTION | `mysql Ver 14.14 Distrib 5.7.24, for osx10.9 (x86_64)` | MySQL/MariaDB server/client compatible with `database/ecommerce_mini.sql`; project `.env` expects MySQL on `127.0.0.1:3306` | Later install/use an Apple Silicon-compatible MySQL or MariaDB server/client. MariaDB is safest because the dump came from MariaDB `10.4.32`. |
| 9 | MariaDB version, if installed | MISSING | `mariadb` command not found | MySQL or MariaDB is required; MariaDB preferred for closest dump compatibility | Later install MariaDB or use a compatible MySQL installation. |
| 10 | MySQL/MariaDB service running | MISSING | `mysqladmin ping` failed: cannot connect through `/tmp/mysql.sock`; no listener found on port `3306` | Running MySQL/MariaDB service reachable by Laravel | Later start/configure database service and create/import `ecommerce_mini`. |
| 11 | Git version | READY | `git version 2.50.1 (Apple Git-155)` | Git available for safe development workflow | Git is installed. Project folder itself still needs Git repository status clarified separately. |
| 12 | cloudflared version | READY | `cloudflared version 2026.8.3` | `cloudflared` available for eventual Cloudflare Tunnel migration | No local app action now. Later obtain Windows tunnel config/credentials securely. |
| 13 | Ports `3306`, `8000`, `5173`, `5174` | READY | No listening process found on these ports | Ports available for MySQL/MariaDB, Laravel, and Vite | Ports are free. Later verify again before starting services. |
| 14 | Project has `vendor/` | READY | `vendor/` exists, size about `76M` | Backend dependencies installed or installable through Composer | Existing folder is present. Later consider fresh `composer install` if dependency/platform issues appear. |
| 15 | `ecommerce-frontend/node_modules/` exists | READY | `ecommerce-frontend/node_modules/` exists, size about `178M` | Frontend dependencies installed or installable through npm | Existing folder is present. Later consider fresh `npm install` on Mac if copied from Windows or if native package issues appear. |
| 16 | Laravel `.env` exists | READY | `.env` exists; relevant non-secret values: `APP_URL=http://localhost`, `DB_CONNECTION=mysql`, `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_DATABASE=ecommerce_mini`, `FRONTEND_URL=http://localhost:5173` | `.env` present with local Laravel/MySQL settings | File exists. Later likely change `APP_URL` to `http://localhost:8000` for local media URLs after approval. |
| 17 | `ecommerce-frontend/.env` exists | NEEDS ATTENTION | Exists, but currently `VITE_PUBLIC_SITE_URL=https://smallshop.teamkh.com` and `VITE_API_BASE_URL=https://api.teamkh.com/api` | For local Mac testing, frontend should call local Laravel API, likely `http://localhost:8000/api` | Later change frontend env for local development after approval. Do not test local backend while it points to remote API unless intentional. |

---

## Command Evidence

### 1. macOS Version

Command:

```bash
sw_vers
```

Output:

```text
ProductName:    macOS
ProductVersion: 26.6.2
BuildVersion:   25G83
```

Status: READY

Reason:

- Modern macOS is suitable for PHP, Composer, Node, npm, MySQL/MariaDB, Git, and cloudflared.

### 2. CPU Architecture

Command:

```bash
uname -m
```

Output:

```text
arm64
```

Status: READY

Reason:

- Confirms Apple Silicon / ARM64 architecture.

### 3. PHP Version

Command:

```bash
php -v
```

Output:

```text
PHP 8.2.30 (cli) (built: Dec 16 2025 17:18:12) (NTS)
Zend Engine v4.2.30 with Zend OPcache v8.2.30
```

Project requirement from `composer.json`:

```json
"php": "^8.2"
```

Status: READY

Reason:

- PHP `8.2.30` satisfies project requirement `^8.2`.

### 4. PHP Extensions

Command:

```bash
php -m
```

Relevant installed extensions:

```text
bcmath
ctype
curl
dom
fileinfo
filter
gd
json
mbstring
mysqli
mysqlnd
openssl
PDO
pdo_mysql
pdo_sqlite
session
SimpleXML
tokenizer
xml
xmlreader
xmlwriter
zip
```

Status: READY

Reason:

- `pdo_mysql` is present for MySQL/MariaDB access.
- `fileinfo` is present for uploaded file validation.
- `curl` is present for Laravel HTTP client / Telegram notification support.
- XML/string/session/json extensions are present for Laravel runtime.
- `gd` is present, useful for image-related handling even though the project does not explicitly require image manipulation packages.

### 5. Composer Version

Command:

```bash
composer --version
```

Output:

```text
Composer version 2.9.5 2026-01-29 11:40:53
PHP version 8.2.30 (/opt/homebrew/Cellar/php@8.2/8.2.30/bin/php)
```

Status: READY

Reason:

- Composer is available and uses the same PHP 8.2 runtime.

### 6. Node.js Version

Command:

```bash
node -v
```

Output:

```text
v25.8.1
```

Frontend requirements from `ecommerce-frontend/package-lock.json`:

```text
Vite: ^20.19.0 || >=22.12.0
@vitejs/plugin-react: ^20.19.0 || >=22.12.0
react-router-dom: >=20.0.0
```

Status: READY

Reason:

- Node `25.8.1` satisfies the declared package engine requirements.

Note:

- Node 25 is newer than the usual LTS line. If frontend tooling behaves unexpectedly, use Node 22 LTS later.

### 7. npm Version

Command:

```bash
npm -v
```

Output:

```text
11.11.0
```

Status: READY

Reason:

- npm is available for frontend dependency installation and scripts.

### 8. MySQL Version

Command:

```bash
mysql --version
```

Output:

```text
mysql  Ver 14.14 Distrib 5.7.24, for osx10.9 (x86_64) using EditLine wrapper
```

Status: NEEDS ATTENTION

Reason:

- A MySQL client exists, but it is old and reports `x86_64`.
- The project SQL dump came from MariaDB `10.4.32`.
- The current check did not confirm a running MySQL server.

Required:

- MySQL/MariaDB server compatible with the project database dump.
- Laravel `.env` expects MySQL at `127.0.0.1:3306`.

What to do later:

- Install or configure an Apple Silicon-compatible MySQL/MariaDB server.
- Prefer MariaDB if matching the dump source is important.
- Verify server version and import compatibility before using project data.

### 9. MariaDB Version

Command:

```bash
mariadb --version
```

Output:

```text
zsh:1: command not found: mariadb
```

Status: MISSING

Reason:

- MariaDB CLI was not found.

Required:

- MySQL or MariaDB is required. MariaDB is preferred for closest compatibility with the existing SQL dump source.

What to do later:

- Install MariaDB or use a compatible MySQL setup.

### 10. MySQL/MariaDB Service Running

Command:

```bash
mysqladmin ping
```

Output:

```text
mysqladmin: connect to server at 'localhost' failed
error: 'Can't connect to local MySQL server through socket '/tmp/mysql.sock' (1)'
Check that mysqld is running and that the socket: '/tmp/mysql.sock' exists!
```

Port check:

```bash
lsof -nP -iTCP:3306 -sTCP:LISTEN
```

Output:

```text
No listening process found.
```

Status: MISSING

Reason:

- No reachable local MySQL/MariaDB server was detected.
- Port `3306` is free, but no DB service is listening.

Required:

- Running MySQL/MariaDB service for Laravel.

What to do later:

- Start or install database service.
- Create database `ecommerce_mini`.
- Import existing SQL dump or fresh Windows export.

### 11. Git Version

Command:

```bash
git --version
```

Output:

```text
git version 2.50.1 (Apple Git-155)
```

Status: READY

Reason:

- Git is installed.

Note:

- This checks the Mac environment only. The project folder itself was previously found not to contain a `.git` repository.

### 12. cloudflared Version

Command:

```bash
cloudflared --version
```

Output:

```text
cloudflared version 2026.8.3 (built 2026-08-31T09:48:10Z)
```

Status: READY

Reason:

- `cloudflared` is installed and available for eventual Cloudflare Tunnel migration.

What to do later:

- Obtain current Windows Cloudflare Tunnel config/credentials securely.
- Do not change tunnel routing until local services are verified.

### 13. Available Ports

Commands:

```bash
lsof -nP -iTCP:3306 -sTCP:LISTEN
lsof -nP -iTCP:8000 -sTCP:LISTEN
lsof -nP -iTCP:5173 -sTCP:LISTEN
lsof -nP -iTCP:5174 -sTCP:LISTEN
```

Outputs:

```text
No listening process found on 3306.
No listening process found on 8000.
No listening process found on 5173.
No listening process found on 5174.
```

Status: READY

Required by project evidence:

- `3306`: Laravel `.env` DB port.
- `8000`: frontend Axios fallback and root Vite proxy target Laravel here.
- `5173`: backend CORS allows this local frontend port; `FRONTEND_URL` uses it.
- `5174`: backend CORS also allows this, and old Vite log showed it.

What to do later:

- Recheck immediately before starting services.

### 14. `vendor/`

Command:

```bash
find vendor -maxdepth 0 -type d -print
du -sh vendor
```

Output:

```text
vendor
76M vendor
```

Status: READY

Reason:

- Backend dependency directory exists.

What to do later:

- If this folder was copied from Windows or if Composer issues occur, run a fresh `composer install` later after approval.

### 15. `ecommerce-frontend/node_modules/`

Command:

```bash
find ecommerce-frontend/node_modules -maxdepth 0 -type d -print
du -sh ecommerce-frontend/node_modules
```

Output:

```text
ecommerce-frontend/node_modules
178M ecommerce-frontend/node_modules
```

Status: READY

Reason:

- Frontend dependency directory exists.

What to do later:

- If this folder was copied from Windows or frontend native optional packages fail, run fresh `npm install` later after approval.

### 16. Laravel `.env`

Command:

```bash
find .env -maxdepth 0 -type f -print
```

Output:

```text
.env
```

Relevant non-secret values:

```text
APP_URL=http://localhost
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=ecommerce_mini
FRONTEND_URL=http://localhost:5173
```

Status: READY

Reason:

- The file exists and has local MySQL-oriented settings.

Needs later review:

- `APP_URL=http://localhost` likely should become `http://localhost:8000` for local Laravel media URLs when using `php artisan serve`.
- No change was made during this check.

### 17. Frontend `.env`

Command:

```bash
find ecommerce-frontend/.env -maxdepth 0 -type f -print
```

Output:

```text
ecommerce-frontend/.env
```

Relevant values:

```text
VITE_PUBLIC_SITE_URL=https://smallshop.teamkh.com
VITE_API_BASE_URL=https://api.teamkh.com/api
```

Status: NEEDS ATTENTION

Reason:

- File exists, but it points frontend API calls to the remote API instead of local Laravel.

Required for local Mac testing:

```text
VITE_API_BASE_URL=http://localhost:8000/api
```

What to do later:

- Change frontend local environment only after approval.
- Until then, running Vite would target the remote API.

---

## Project Requirements Referenced

### Backend Requirement Evidence

From `composer.json`:

```json
{
  "php": "^8.2",
  "laravel/framework": "^12.0",
  "laravel/sanctum": "^4.3",
  "laravel/tinker": "^2.10.1"
}
```

Locked versions from `composer.lock`:

```text
laravel/framework v12.56.0
laravel/sanctum v4.3.1
laravel/tinker v2.11.1
```

### Frontend Requirement Evidence

From `ecommerce-frontend/package-lock.json`:

```text
react 19.2.4
react-dom 19.2.4
react-router-dom 7.14.0
vite 8.0.3
@vitejs/plugin-react 6.0.1
axios 1.14.0
bootstrap 5.3.8
chart.js 4.5.1
react-chartjs-2 5.3.1
html2canvas 1.4.1
jspdf 4.2.1
qrcode 1.5.4
react-toastify 11.1.0
```

Node engine requirements:

```text
Vite: ^20.19.0 || >=22.12.0
React Router DOM: >=20.0.0
```

### Database Requirement Evidence

From Laravel `.env`:

```text
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=ecommerce_mini
```

From SQL dump:

```text
database/ecommerce_mini.sql
Server version: 10.4.32-MariaDB
```

---

## Conclusion

Mac readiness:

- PHP/Laravel tooling: ready.
- Composer: ready.
- Node/npm frontend tooling: ready by declared engine requirements.
- Git: ready.
- cloudflared: ready for future migration work.
- Ports: ready/free.
- Existing dependency folders: present.
- Environment files: present.

Not ready yet:

- Local MySQL/MariaDB service is not running.
- MariaDB CLI is missing.
- Existing MySQL client is old/x86_64 and needs attention.
- Frontend `.env` currently targets remote API, not local Mac Laravel.

Recommended next step after approval:

1. Decide MySQL vs MariaDB for Mac.
2. Install/start Apple Silicon-compatible database service.
3. Create/import `ecommerce_mini`.
4. Adjust local-only `.env` values.
5. Start Laravel and Vite for local smoke testing.

