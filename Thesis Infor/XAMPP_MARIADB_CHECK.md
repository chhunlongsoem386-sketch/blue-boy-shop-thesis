# XAMPP MariaDB Check

Inspection date: 2026-09-09  
Project root: `/Users/mr/Documents/Sarana Project/ecommerce-mini`  
XAMPP path inspected: `/Applications/XAMPP`  
Target thesis database name: `ecommerce_mini`  
Task type: inspection only.

## Safety Scope

The following actions were not performed:

- No database was created.
- No SQL dump was imported.
- No database or table data was modified.
- No existing database was modified.
- No `.env` file was modified.
- No Laravel source code was modified.
- No XAMPP configuration was modified.
- No native MySQL 9.6 configuration or service was changed.
- No Homebrew MariaDB configuration or service was changed.
- No service was started or stopped.
- No package was installed or uninstalled.
- No Cloudflare setting was changed.
- No Git operation was performed.

## 1. XAMPP MariaDB Version

Commands:

```sh
/Applications/XAMPP/xamppfiles/bin/mysql --version
/Applications/XAMPP/xamppfiles/bin/mysqladmin --version
```

Results:

```text
/Applications/XAMPP/xamppfiles/bin/mysql  Ver 15.1 Distrib 10.4.28-MariaDB, for osx10.10 (x86_64) using EditLine wrapper
/Applications/XAMPP/xamppfiles/bin/mysqladmin  Ver 9.1 Distrib 10.4.28-MariaDB, for osx10.10 on x86_64
```

Live server metadata query:

```sh
/Applications/XAMPP/xamppfiles/bin/mysql --connect-timeout=3 --protocol=tcp -h127.0.0.1 -P3308 -uroot -NBe "SELECT VERSION(), @@port, @@socket, @@datadir, @@hostname;"
```

Result:

```text
10.4.28-MariaDB    3308    /Applications/XAMPP/xamppfiles/var/mysql/mysql.sock    /Applications/XAMPP/xamppfiles/var/mysql/    Mrs-MacBook-Pro.local
```

Finding:

- XAMPP MariaDB version: `10.4.28-MariaDB`.
- The running server confirms the same version.

## 2. Architecture

Commands:

```sh
file /Applications/XAMPP/xamppfiles/sbin/mysqld
file /Applications/XAMPP/xamppfiles/bin/mysql
```

Results:

```text
/Applications/XAMPP/xamppfiles/sbin/mysqld: Mach-O 64-bit executable x86_64
/Applications/XAMPP/xamppfiles/bin/mysql: Mach-O 64-bit executable x86_64
```

Finding:

- XAMPP MariaDB is `x86_64`, not native Apple Silicon ARM64.
- It runs on the Mac through Rosetta when executed on Apple Silicon.
- This is less clean than a native ARM64 Homebrew MariaDB installation, but it is already installed and running.

## 3. Server Status

Process check:

```sh
pgrep -afil "xampp|/Applications/XAMPP.*mysqld|mysqld_safe"
```

Relevant result:

```text
/Applications/XAMPP/xamppfiles/bin/mysqld_safe --datadir=/Applications/XAMPP/xamppfiles/var/mysql --pid-file=/Applications/XAMPP/xamppfiles/var/mysql/Mrs-MacBook-Pro.local.pid
/Applications/XAMPP/xamppfiles/sbin/mysqld --basedir=/Applications/XAMPP/xamppfiles --datadir=/Applications/XAMPP/xamppfiles/var/mysql --plugin-dir=/Applications/XAMPP/xamppfiles/lib/mysql/plugin/ --log-error=/Applications/XAMPP/xamppfiles/var/mysql/Mrs-MacBook-Pro.local.err --pid-file=/Applications/XAMPP/xamppfiles/var/mysql/Mrs-MacBook-Pro.local.pid --socket=/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock --port=3308
```

XAMPP status script:

```sh
/Applications/XAMPP/xamppfiles/ctlscript.sh status mysql
```

Result:

```text
cat: /Applications/XAMPP/xamppfiles/var/mysql/Mrs-MacBook-Pro.local.pid: Permission denied
mysql not running
```

Finding:

- The process table shows XAMPP MariaDB is running.
- Direct MariaDB connection tests also show the server is accepting connections.
- The XAMPP status script output is unreliable from this permission context because it could not read the PID file.

Conclusion:

- XAMPP MariaDB is currently running.

## 4. Actual Port

XAMPP MariaDB process argument:

```text
--port=3308
```

XAMPP configuration:

```text
[mysqld]
port=3308
```

Live server metadata:

```text
@@port = 3308
```

Finding:

- Actual XAMPP MariaDB server port: `3308`.
- This is distinct from native MySQL 9.6 on `3306`.

## 5. Actual Socket

XAMPP MariaDB process argument:

```text
--socket=/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock
```

XAMPP configuration:

```text
[mysqld]
socket=/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock
```

Socket file:

```sh
ls -la /Applications/XAMPP/xamppfiles/var/mysql/mysql.sock
```

Result:

```text
srwxrwxrwx@ 1 _mysql  702  0 Sep  9 08:59 /Applications/XAMPP/xamppfiles/var/mysql/mysql.sock
```

Live server metadata:

```text
@@socket = /Applications/XAMPP/xamppfiles/var/mysql/mysql.sock
```

Finding:

- Actual XAMPP MariaDB socket: `/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock`.

## 6. Data Directory

Process argument:

```text
--datadir=/Applications/XAMPP/xamppfiles/var/mysql
```

Live server metadata:

```text
@@datadir = /Applications/XAMPP/xamppfiles/var/mysql/
```

Directory listing showed existing database directories:

```text
cms_system
dbstudentms
mysql
myProject
performance_schema
phpmyadmin
restaurant_pos
school_db
test
```

Finding:

- Actual XAMPP MariaDB data directory: `/Applications/XAMPP/xamppfiles/var/mysql`.
- It already contains multiple non-thesis databases.
- This suggests XAMPP has been used for other projects/applications.

## 7. Configuration File

Configuration file:

```text
/Applications/XAMPP/xamppfiles/etc/my.cnf
```

File status:

```text
-rw-rw-r--@ 1 mr  admin  5352 May 9 17:14 /Applications/XAMPP/xamppfiles/etc/my.cnf
```

Relevant non-secret configuration lines:

```text
[client]
port        =3306
socket      =/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock

[mysqld]
user=mysql
port=3308
socket      =/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock
tmpdir=/Applications/XAMPP/xamppfiles/temp/mysql
```

Finding:

- XAMPP MariaDB server is configured to use port `3308`.
- XAMPP's `[client]` section still lists port `3306`, but the socket path is set to the XAMPP socket.
- For Laravel over TCP, the important value is the server port `3308`.

## 8. Listening / Connection On 127.0.0.1:3308

TCP ping:

```sh
/Applications/XAMPP/xamppfiles/bin/mysqladmin --connect-timeout=3 --protocol=tcp -h127.0.0.1 -P3308 ping
```

Result when no username was supplied:

```text
Access denied for user 'mr'@'localhost' (using password: NO)
```

Root TCP ping:

```sh
/Applications/XAMPP/xamppfiles/bin/mysqladmin --connect-timeout=3 --protocol=tcp -h127.0.0.1 -P3308 -uroot ping
```

Result:

```text
mysqld is alive
```

Socket ping:

```sh
/Applications/XAMPP/xamppfiles/bin/mysqladmin --connect-timeout=3 --socket=/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock -uroot ping
```

Result:

```text
mysqld is alive
```

Finding:

- XAMPP MariaDB accepts connections on `127.0.0.1:3308`.
- XAMPP MariaDB accepts connections through its socket.
- Passwordless `root` access is available in the current XAMPP configuration.

Security note:

- Passwordless root access is acceptable for some local XAMPP development setups, but it is not appropriate for production or exposed database access.
- This should not be exposed through Cloudflare or any public interface.

## 9. Authentication

Root passwordless checks:

```sh
/Applications/XAMPP/xamppfiles/bin/mysqladmin --connect-timeout=3 --protocol=tcp -h127.0.0.1 -P3308 -uroot ping
/Applications/XAMPP/xamppfiles/bin/mysqladmin --connect-timeout=3 --socket=/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock -uroot ping
```

Results:

```text
mysqld is alive
mysqld is alive
```

Finding:

- XAMPP MariaDB `root` can connect without a password in the current local setup.
- No password or secret was displayed.

## 10. Existing Databases

Because read-only authenticated access was available, database names only were listed.

Commands:

```sh
/Applications/XAMPP/xamppfiles/bin/mysql --connect-timeout=3 --protocol=tcp -h127.0.0.1 -P3308 -uroot -NBe "SHOW DATABASES;"
/Applications/XAMPP/xamppfiles/bin/mysql --connect-timeout=3 --socket=/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock -uroot -NBe "SHOW DATABASES;"
```

Database names:

```text
cms_system
dbstudentms
information_schema
myProject
mysql
performance_schema
phpmyadmin
restaurant_pos
school_db
test
```

Specific check:

```sh
SHOW DATABASES LIKE 'ecommerce_mini';
```

Result:

```text
# no rows
```

Finding:

- `ecommerce_mini` does not currently exist in XAMPP MariaDB.
- No tables or table data were inspected.

## 11. Thesis SQL Dump

File inspected:

```text
database/ecommerce_mini.sql
```

Header:

```text
-- phpMyAdmin SQL Dump
-- version 5.2.1
-- Host: 127.0.0.1
-- Generation Time: Aug 30, 2026 at 06:09 AM
-- Server version: 10.4.32-MariaDB
-- PHP Version: 8.2.12
```

Expected database name:

```text
-- Database: `ecommerce_mini`
```

Dump characteristics:

```text
CREATE TABLE statements: 19
INSERT INTO statements: 11
```

The dump includes:

```text
SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";
/*!40101 SET NAMES utf8mb4 */;
ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
COMMIT;
```

The dump does not appear to contain:

```text
CREATE DATABASE
USE database
DEFINER
DELIMITER
PROCEDURE
FUNCTION
TRIGGER
VIEW
EVENT
```

Finding:

- Source database engine/version: MariaDB `10.4.32`.
- XAMPP MariaDB engine/version: MariaDB `10.4.28`.
- The versions are very close within the same MariaDB 10.4 family.
- The dump appears highly compatible with XAMPP MariaDB 10.4.28.
- Because the dump does not contain `CREATE DATABASE` or `USE`, the database `ecommerce_mini` must be created/selected before import later.
- No import was performed.

## 12. Laravel Compatibility

Current Laravel `.env` database settings:

```text
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=ecommerce_mini
DB_USERNAME=root
DB_PASSWORD=
```

Relevant Laravel config:

```text
config/database.php uses env('DB_CONNECTION', 'sqlite')
config/database.php mysql host default: env('DB_HOST', '127.0.0.1')
config/database.php mysql port default: env('DB_PORT', '3306')
config/database.php mysql database default: env('DB_DATABASE', 'laravel')
config/database.php mysql username default: env('DB_USERNAME', 'root')
config/database.php mysql password default: env('DB_PASSWORD', '')
```

Eventual Laravel values for XAMPP MariaDB on port `3308`:

```text
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3308
DB_DATABASE=ecommerce_mini
DB_USERNAME=root
DB_PASSWORD=[REDACTED_DATABASE_PASSWORD] not print; currently XAMPP root accepts blank local auth]
```

Finding:

- Laravel can use XAMPP MariaDB over TCP on `127.0.0.1:3308`.
- Laravel's `mysql` connection driver can connect to MariaDB.
- The only required Laravel environment change later would be changing `DB_PORT` from `3306` to `3308`, assuming the selected local user remains `root`.
- No `.env` file was modified.

## 13. phpMyAdmin

phpMyAdmin directory:

```text
/Applications/XAMPP/xamppfiles/phpmyadmin
```

Apache/phpMyAdmin routing evidence:

```text
/Applications/XAMPP/xamppfiles/etc/httpd.conf: Listen 80
/Applications/XAMPP/xamppfiles/etc/httpd.conf: ServerName localhost
/Applications/XAMPP/xamppfiles/etc/httpd.conf: DocumentRoot "/Applications/XAMPP/xamppfiles/htdocs"
/Applications/XAMPP/xamppfiles/etc/httpd.conf: Include etc/extra/httpd-xampp.conf
/Applications/XAMPP/xamppfiles/etc/extra/httpd-xampp.conf: Alias /phpmyadmin "/Applications/XAMPP/xamppfiles/phpmyadmin"
```

Likely local URL:

```text
http://localhost/phpmyadmin
```

phpMyAdmin config:

```text
$cfg['Servers'][$i]['auth_type'] = 'config';
$cfg['Servers'][$i]['user'] = 'root';
$cfg['Servers'][$i]['password'] = [blank in config; secret not printed]
//$cfg['Servers'][$i]['host'] = 'localhost';
$cfg['Servers'][$i]['compress'] = false;
$cfg['Servers'][$i]['AllowNoPassword'] = true;
```

XAMPP PHP MySQL defaults:

```text
pdo_mysql.default_socket=
mysqli.default_port=3306
mysqli.default_socket=
mysqli.default_host=
mysqli.default_user=
mysqli.default_pw=
```

Finding:

- phpMyAdmin is installed and routed through XAMPP Apache as `/phpmyadmin`.
- The local URL appears to be `http://localhost/phpmyadmin`.
- phpMyAdmin uses config authentication with the `root` user and allows no password.
- The phpMyAdmin config does not explicitly set host, port, or socket.
- Because phpMyAdmin runs inside the XAMPP stack and XAMPP's MariaDB server uses `/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock`, it is expected to connect to XAMPP MariaDB.
- The exact phpMyAdmin runtime connection path is inferred from XAMPP defaults and successful XAMPP root connectivity, not from an explicit phpMyAdmin `host`/`port` setting.

## 14. Other Database Servers

### Native MySQL 9.6

Read-only check:

```sh
/usr/local/mysql/bin/mysqladmin --connect-timeout=3 --protocol=tcp -h127.0.0.1 -P3306 ping
```

Result:

```text
Access denied for user 'root'@'localhost' (using password: NO)
```

Finding:

- Native MySQL 9.6 remains active on `127.0.0.1:3306`.
- It was not changed.

### Homebrew MariaDB 12.3.3

Commands:

```sh
brew list --versions mariadb
brew services list
```

Results:

```text
mariadb 12.3.3
```

```text
Name        Status User File
cloudflared none
mariadb     none
php         none
php@8.2     none
```

Finding:

- Homebrew MariaDB 12.3.3 remains installed.
- Homebrew MariaDB service remains stopped/not running.
- It was not changed.

### XAMPP MariaDB

Finding:

- XAMPP MariaDB is running on `127.0.0.1:3308`.
- It was not changed.

## 15. Coexistence Assessment

Current database layout:

```text
Native MySQL 9.6:
  TCP: 127.0.0.1:3306
  Socket: /tmp/mysql.sock
  Path: /usr/local/mysql

XAMPP MariaDB 10.4.28:
  TCP: 127.0.0.1:3308
  Socket: /Applications/XAMPP/xamppfiles/var/mysql/mysql.sock
  Path: /Applications/XAMPP/xamppfiles

Homebrew MariaDB 12.3.3:
  Installed: yes
  Service: stopped
  Default TCP if started unchanged: 3306
  Default socket if started unchanged: /tmp/mysql.sock
```

Finding:

- XAMPP MariaDB can coexist with native MySQL 9.6 because it uses port `3308` and a separate socket.
- Homebrew MariaDB cannot safely start with defaults while native MySQL 9.6 remains on `3306` and `/tmp/mysql.sock`.
- XAMPP MariaDB avoids the `3306` conflict without modifying MySQL 9.6 or Homebrew MariaDB.

## 16. Final Recommendation

### A. Is XAMPP MariaDB 10.4.28 suitable for this thesis?

Yes, for local development/testing it is suitable.

Reasons:

- It is already running.
- It accepts local connections on `127.0.0.1:3308`.
- It is MariaDB 10.4.28, very close to the dump source MariaDB 10.4.32.
- The dump appears compatible.
- Laravel can connect to MariaDB using its `mysql` driver.

Caveat:

- It is x86_64 under XAMPP, not native Apple Silicon.
- It is less clean/reproducible than a fresh native Homebrew MariaDB setup.
- It already contains databases from other projects, so care is needed.

### B. Can it safely coexist with native MySQL 9.6 on 3306?

Yes.

Reasons:

- Native MySQL 9.6 responds on `127.0.0.1:3306`.
- XAMPP MariaDB responds on `127.0.0.1:3308`.
- Their sockets are different.
- No direct port/socket conflict was found between XAMPP MariaDB and native MySQL 9.6.

### C. Can Laravel use port 3308?

Yes.

Laravel's MySQL/MariaDB connection can use any TCP port specified by `DB_PORT`.

Eventual setting:

```text
DB_PORT=3308
```

No Laravel code change should be necessary for the port change.

### D. Is it better to use XAMPP MariaDB 10.4.28 instead of Homebrew MariaDB 12.3.3?

For this Mac's current state, XAMPP MariaDB 10.4.28 is the lower-disruption choice.

Reasons:

- It already runs on `3308`.
- It does not conflict with native MySQL 9.6 on `3306`.
- It closely matches the MariaDB 10.4.32 dump source.
- It avoids configuring Homebrew MariaDB around the existing MySQL 9.6 conflict.

Tradeoff:

- Homebrew MariaDB is native ARM64 and cleaner architecturally.
- XAMPP MariaDB is x86_64 and shared with other local databases.

Practical recommendation:

- Use XAMPP MariaDB 10.4.28 for the immediate thesis recovery/migration path if the priority is least disruption and highest dump compatibility.
- Revisit native Homebrew MariaDB later if/when the native MySQL 9.6 conflict can be resolved or a separate Homebrew MariaDB port/socket strategy is intentionally chosen.

### E. Safest next step

Do not import yet until you explicitly approve the next phase.

Safest next step:

1. Back up or export the current XAMPP MariaDB state before creating anything new.
2. Then create an empty `ecommerce_mini` database in XAMPP MariaDB on port `3308`.
3. Import `database/ecommerce_mini.sql` into that empty database.
4. Update Laravel `.env` later to use `DB_PORT=3308`.
5. Test Laravel database connection.

## 17. Final Status Table

| Item | Result |
| --- | --- |
| XAMPP MariaDB version | `10.4.28-MariaDB` |
| Architecture | `x86_64` |
| Running? | Yes |
| Actual port | `3308` |
| Actual socket | `/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock` |
| Data directory | `/Applications/XAMPP/xamppfiles/var/mysql` |
| Config file | `/Applications/XAMPP/xamppfiles/etc/my.cnf` |
| Accepts TCP on `127.0.0.1:3308`? | Yes |
| Accepts socket connection? | Yes |
| Root auth available? | Yes, passwordless local root worked |
| Existing database names listed? | Yes, names only |
| `ecommerce_mini` exists? | No |
| SQL dump source | MariaDB `10.4.32` via phpMyAdmin `5.2.1` |
| Dump compatible with XAMPP MariaDB 10.4.28? | Appears compatible |
| Laravel can use port 3308? | Yes |
| phpMyAdmin path | `/Applications/XAMPP/xamppfiles/phpmyadmin` |
| likely phpMyAdmin URL | `http://localhost/phpmyadmin` |
| Native MySQL 9.6 unchanged? | Yes |
| Homebrew MariaDB 12.3.3 unchanged/stopped? | Yes |
| Suitable for thesis? | Yes, with caveats |
| Safest next step | Back up XAMPP MariaDB, then create/import only after approval |

