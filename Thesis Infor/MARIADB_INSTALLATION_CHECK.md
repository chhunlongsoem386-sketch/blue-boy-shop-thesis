# MariaDB Installation Check

Inspection/install date: 2026-09-09  
Project root: `/Users/mr/Documents/Sarana Project/ecommerce-mini`  
Target database for thesis project: `ecommerce_mini`  
Chosen database direction: separate native Apple Silicon MariaDB managed by Homebrew.

## Safety Scope

The following existing installations were not modified, stopped, started, restarted, reconfigured, or uninstalled:

- `/usr/local/mysql` MySQL 9.6.0
- `/Applications/XAMPP` MariaDB 10.4.28 x86_64
- `/opt/anaconda3` MySQL 5.7.24 x86_64 client

The following project/database actions were not performed:

- No thesis database was created.
- No SQL dump was imported.
- No Laravel migrations were run.
- No `.env` files were modified.
- No project source code was modified, except creation of this requested report file.
- No Cloudflare configuration was changed.
- No Git operation was performed.

## 1. Pre-Install Verification

Before installation, Homebrew MariaDB was checked again.

Commands:

```sh
brew list --versions mariadb
ls -la /opt/homebrew/opt/mariadb
```

Results:

```text
# brew list --versions mariadb produced no output and exited non-zero
ls: /opt/homebrew/opt/mariadb: No such file or directory
```

Finding:

- Homebrew MariaDB was not installed before this operation.

## 2. Port 3306 Pre-Start Guard

Before starting MariaDB, the existing native MySQL 9.6 server was checked.

Command:

```sh
/usr/local/mysql/bin/mysqladmin --connect-timeout=3 --protocol=tcp -h127.0.0.1 -P3306 ping
```

Result:

```text
mysqladmin: connect to server at '127.0.0.1' failed
error: 'Access denied for user 'root'@'localhost' (using password: NO)'
```

Finding:

- `127.0.0.1:3306` is already answering as a MySQL service.
- The response is an authentication failure, not a connection failure.
- This confirms the existing native MySQL 9.6 server is occupying the endpoint needed by a default MariaDB service.

Decision:

- Homebrew MariaDB installation was allowed to proceed.
- Homebrew MariaDB service was not started, because starting it with default settings would likely conflict with the existing MySQL 9.6 server.

## 3. Installation Command

Command run:

```sh
brew install mariadb
```

Result:

```text
MariaDB installed successfully.
Installed formula: mariadb 12.3.3
Install path: /opt/homebrew/Cellar/mariadb/12.3.3
Opt symlink: /opt/homebrew/opt/mariadb -> ../Cellar/mariadb/12.3.3
```

Homebrew installed MariaDB and its dependencies. Homebrew output showed ARM64 bottles, including:

```text
mariadb--12.3.3.arm64_tahoe.bottle.tar.gz
```

Homebrew also upgraded several Homebrew-managed dependencies as part of the install:

```text
simdjson
xz
ca-certificates
openssl@3
pcre2
```

Important note:

- This changed Homebrew-managed package state, as expected from `brew install mariadb`.
- It did not modify the Laravel project, existing MySQL 9.6 installation, XAMPP, Anaconda, project `.env`, database data, Git, or Cloudflare.

## 4. Installation Path

Commands:

```sh
brew --prefix mariadb
ls -la /opt/homebrew/opt/mariadb
```

Results:

```text
/opt/homebrew/opt/mariadb
lrwxr-xr-x@ 1 mr  admin  24 Sep  9 19:26 /opt/homebrew/opt/mariadb -> ../Cellar/mariadb/12.3.3
```

Finding:

- Homebrew MariaDB is installed under native Homebrew prefix `/opt/homebrew`.
- Active opt path: `/opt/homebrew/opt/mariadb`.
- Cellar path: `/opt/homebrew/Cellar/mariadb/12.3.3`.

## 5. MariaDB Version

Commands:

```sh
brew list --versions mariadb
/opt/homebrew/opt/mariadb/bin/mariadb --version
/opt/homebrew/opt/mariadb/bin/mariadbd --version
```

Results:

```text
mariadb 12.3.3
/opt/homebrew/opt/mariadb/bin/mariadb from 12.3.3-MariaDB, client 15.2 for osx10.21 (arm64) using EditLine wrapper
/opt/homebrew/opt/mariadb/bin/mariadbd  Ver 12.3.3-MariaDB for osx10.21 on arm64 (Homebrew)
```

Finding:

- Installed MariaDB version: 12.3.3.
- Server binary: `mariadbd`.
- Client binary: `mariadb`.

## 6. Architecture

Commands:

```sh
file /opt/homebrew/opt/mariadb/bin/mariadb
file /opt/homebrew/opt/mariadb/bin/mariadbd
```

Results:

```text
/opt/homebrew/opt/mariadb/bin/mariadb: Mach-O 64-bit executable arm64
/opt/homebrew/opt/mariadb/bin/mariadbd: Mach-O 64-bit executable arm64
```

Finding:

- Homebrew MariaDB client and server binaries are ARM64.
- This is native Apple Silicon, not x86_64/Rosetta.

## 7. Data Directory Created By Install

Command:

```sh
ls -la /opt/homebrew/var/mysql
```

Result:

```text
total 283576
drwxr-xr-x@  15 mr  admin        480 Sep  9 19:26 .
drwxrwxr-x@   8 mr  admin        256 Sep  9 19:26 ..
-rw-rw----@   1 mr  admin     417792 Sep  9 19:26 aria_log.00000001
-rw-rw----@   1 mr  admin         52 Sep  9 19:26 aria_log_control
-rw-r-----@   1 mr  admin        806 Sep  9 19:26 ib_buffer_pool
-rw-rw----@   1 mr  admin  100663296 Sep  9 19:26 ib_logfile0
-rw-rw----@   1 mr  admin   12582912 Sep  9 19:26 ibdata1
-rw-r--r--@   1 mr  admin         14 Sep  9 19:26 mariadb_upgrade_info
drwx------@  90 mr  admin       2880 Sep  9 19:26 mysql
drwx------@   3 mr  admin         96 Sep  9 19:26 performance_schema
drwx------@ 107 mr  admin       3424 Sep  9 19:26 sys
drwx------@   3 mr  admin         96 Sep  9 19:26 test
-rw-rw----@   1 mr  admin   10485760 Sep  9 19:26 undo001
-rw-rw----@   1 mr  admin   10485760 Sep  9 19:26 undo002
-rw-rw----@   1 mr  admin   10485760 Sep  9 19:26 undo003
```

Finding:

- Homebrew initialized MariaDB system tables in `/opt/homebrew/var/mysql`.
- No thesis database was created or imported.
- Only MariaDB's own initialized system/test structures are present.

## 8. Configuration File

Commands:

```sh
ls -la /opt/homebrew/etc/my.cnf
sed -n '1,120p' /opt/homebrew/etc/my.cnf
find /opt/homebrew/etc -maxdepth 3 -iname '*maria*' -o -iname '*mysql*' -o -iname '*.cnf'
```

Results:

```text
-rw-r--r--@ 1 mr  admin  206 Sep  9 19:26 /opt/homebrew/etc/my.cnf
```

```text
#
# This group is read both by the client and the server
# use it for options that affect everything
#
[client-server]

#
# include *.cnf from the config directory
#
!includedir /opt/homebrew/etc/my.cnf.d
```

Config-related paths found:

```text
/opt/homebrew/etc/my.cnf
/opt/homebrew/etc/init.d/mysql
/opt/homebrew/etc/logrotate.d/mariadb
```

Finding:

- Homebrew MariaDB has a minimal default config at `/opt/homebrew/etc/my.cnf`.
- No custom port or socket override was added.
- No configuration was changed.

## 9. Default Port And Socket

Commands:

```sh
/opt/homebrew/opt/mariadb/bin/mariadb_config --port
/opt/homebrew/opt/mariadb/bin/mariadb_config --socket
/opt/homebrew/opt/mariadb/bin/my_print_defaults mysqld server mariadb
```

Results:

```text
3306
/tmp/mysql.sock
```

`my_print_defaults` produced no output.

Finding:

- Homebrew MariaDB default port: `3306`.
- Homebrew MariaDB default socket: `/tmp/mysql.sock`.
- No config override is currently present to move MariaDB to a different port/socket.

## 10. Service Status

Command:

```sh
brew services list
```

Result:

```text
Name        Status User File
cloudflared none
mariadb     none
php         none
php@8.2     none
```

Finding:

- Homebrew MariaDB service is registered but not running.
- It was intentionally not started because of the existing MySQL 9.6 port/socket conflict.

## 11. Existing MySQL 9.6 Conflict

Existing native MySQL check:

```sh
/usr/local/mysql/bin/mysqladmin --connect-timeout=3 --protocol=tcp -h127.0.0.1 -P3306 ping
```

Result:

```text
mysqladmin: connect to server at '127.0.0.1' failed
error: 'Access denied for user 'root'@'localhost' (using password: NO)'
```

Socket check:

```sh
ls -la /tmp/mysql.sock
```

Result:

```text
srwxrwxrwx  1 _mysql  wheel  0 Aug 31 19:41 /tmp/mysql.sock
```

Process check:

```sh
pgrep -afil "mariadbd|/opt/homebrew.*maria|/usr/local/mysql/bin/mysqld"
```

Result:

```text
807 /usr/local/mysql/bin/mysqld --user=_mysql --basedir=/usr/local/mysql --datadir=/usr/local/mysql/data --plugin-dir=/usr/local/mysql/lib/plugin --log-error=/usr/local/mysql/data/mysqld.local.err --pid-file=/usr/local/mysql/data/mysqld.local.pid
```

Finding:

- Existing native MySQL 9.6 is active.
- It responds on `127.0.0.1:3306`.
- It owns/responds through `/tmp/mysql.sock`.
- Homebrew MariaDB defaults to the same port and socket.
- This is a real conflict for running both simultaneously with default settings.

## 12. MariaDB Client Connection Test

Commands:

```sh
/opt/homebrew/opt/mariadb/bin/mariadb-admin --connect-timeout=3 --protocol=tcp -h127.0.0.1 -P3306 ping
/opt/homebrew/opt/mariadb/bin/mariadb-admin --connect-timeout=3 --socket=/tmp/mysql.sock ping
```

Results:

```text
/opt/homebrew/opt/mariadb/bin/mariadb-admin: connect to server at '127.0.0.1' failed
error: 'Access denied for user 'mr'@'localhost' (using password: NO)'

/opt/homebrew/opt/mariadb/bin/mariadb-admin: connect to server at 'localhost' failed
error: 'Access denied for user 'mr'@'localhost' (using password: NO)'
```

Interpretation:

- The Homebrew MariaDB client can connect to a database service at the default endpoints.
- That service is the existing MySQL 9.6 server, not the new Homebrew MariaDB server.
- This further confirms that starting MariaDB on defaults would conflict.

## 13. Was Homebrew MariaDB Started?

Finding:

- No.
- The instruction said not to force MariaDB onto port `3306` if MySQL 9.6 is already using it.
- Since a conflict was confirmed, the service start was intentionally skipped.
- No `brew services start mariadb` command was run.

## 14. Can Port 3306 Be Used For New MariaDB Now?

Finding:

- No, not while the existing native MySQL 9.6 server remains running on `127.0.0.1:3306`.
- Starting MariaDB on `3306` would likely fail or cause ambiguous client behavior.
- The same problem exists for the default socket `/tmp/mysql.sock`.

## 15. Safe To Proceed To Database Creation / Import?

Finding:

- Not yet.

Reason:

- Homebrew MariaDB is installed, but not running.
- It cannot safely start with default port/socket while existing MySQL 9.6 is active on `3306` and `/tmp/mysql.sock`.
- The next step is an explicit decision:

  1. Stop/disable existing MySQL 9.6 later, if you confirm it is not needed and approve that change.
  2. Or configure Homebrew MariaDB to use a separate port and socket later, such as a non-3306 port, after discussing implications for Laravel `.env` and documentation.

No database creation/import should happen until that decision is made.

## 16. Next Required Step

Before creating/importing `ecommerce_mini`, choose one database coexistence strategy:

- Strategy A: Keep existing MySQL 9.6 running and configure Homebrew MariaDB on a separate port/socket.
- Strategy B: Stop/disable existing MySQL 9.6 later and let Homebrew MariaDB use the standard `3306` and `/tmp/mysql.sock`.

Given earlier concern that the existing MySQL 9.6 may belong to another project, Strategy A is safer unless you confirm MySQL 9.6 can be stopped.

## 17. Final Status

| Item | Result |
| --- | --- |
| MariaDB installed | Yes |
| MariaDB version | 12.3.3 |
| Architecture | ARM64 |
| Install path | `/opt/homebrew/Cellar/mariadb/12.3.3` |
| Opt path | `/opt/homebrew/opt/mariadb` |
| Data path initialized | `/opt/homebrew/var/mysql` |
| Config file | `/opt/homebrew/etc/my.cnf` |
| Service status | Registered, not running |
| Service started? | No |
| Default port | `3306` |
| Default socket | `/tmp/mysql.sock` |
| Existing MySQL 9.6 on 3306 | Yes |
| Existing MySQL 9.6 socket conflict | Yes, `/tmp/mysql.sock` |
| Homebrew MariaDB connection test | Not tested as server because service not started |
| MariaDB client test | Client reached existing MySQL endpoint and was denied authentication |
| Port/socket conflict | Yes |
| Safe to import thesis database | No, not until conflict strategy is chosen |

