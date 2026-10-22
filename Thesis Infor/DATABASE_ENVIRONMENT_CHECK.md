# Database Environment Check

Inspection date: 2026-09-09  
Project root: `/Users/mr/Documents/Sarana Project/ecommerce-mini`  
Purpose: read-only inspection of the current Mac/Homebrew/database environment before installing a native Apple Silicon MariaDB server for the Laravel ecommerce project.

## Read-Only Scope

The following was intentionally not done:

- No packages installed.
- No packages uninstalled.
- No services started or stopped.
- No database data changed.
- No migrations run.
- No project source files changed, except creation of this requested report.
- No `.env` files changed.
- No Git state changed.
- No Cloudflare configuration changed.

## Summary

The Mac is Apple Silicon/ARM64 and Homebrew is installed natively under `/opt/homebrew`.

Homebrew does not currently have `mariadb`, `mysql`, or `mysql-client` installed, and `brew services list` shows no Homebrew-managed MySQL/MariaDB service.

However, the machine does have non-Homebrew database installations/tools:

- Native ARM64 MySQL Community Server 9.6.0 under `/usr/local/mysql`.
- XAMPP MariaDB 10.4.28 under `/Applications/XAMPP/xamppfiles`, x86_64.
- Anaconda MySQL 5.7.24 client tools under `/opt/anaconda3/bin`, x86_64.

The process table shows at least one MySQL daemon running from `/usr/local/mysql/bin/mysqld`. Earlier process inspection also showed XAMPP MariaDB-related processes. Direct read-only connection checks to `127.0.0.1:3306`, `127.0.0.1:3308`, and the XAMPP socket did not succeed from this shell, so the environment needs attention before the project can rely on a local database connection.

The safest future direction for this project is likely to install/use one clear native Apple Silicon database server, preferably Homebrew MariaDB if that remains the chosen target, and avoid mixing it with the existing Anaconda/XAMPP/x86 client tools in `PATH`.

## 1. Homebrew Version

Command:

```sh
brew --version
```

Result:

```text
Homebrew 6.0.22
```

Status: READY

Notes:

- Homebrew is installed and functional.

## 2. Homebrew Prefix

Command:

```sh
brew --prefix
```

Result:

```text
/opt/homebrew
```

Status: READY

Notes:

- `/opt/homebrew` is the expected native Apple Silicon Homebrew prefix.
- This confirms Homebrew itself is not the older Intel/Rosetta Homebrew prefix `/usr/local`.

## 3. CPU / Shell Architecture

Commands:

```sh
arch
uname -m
```

Result:

```text
arm64
arm64
```

Status: READY

Notes:

- The current shell is running as ARM64.
- The Mac is operating in the expected native Apple Silicon mode for Homebrew work.

## 4. MariaDB Installed Through Homebrew

Commands:

```sh
brew list --versions mariadb
ls -la /opt/homebrew/opt/mariadb
ls -la /opt/homebrew/Cellar/mariadb
```

Results:

```text
brew list --versions mariadb
# no output; command exited non-zero

ls: /opt/homebrew/opt/mariadb: No such file or directory
ls: /opt/homebrew/Cellar/mariadb: No such file or directory
```

Status: MISSING

Finding:

- MariaDB is not installed through Homebrew.

Important nuance:

`brew --prefix mariadb` returned:

```text
/opt/homebrew/opt/mariadb
```

But this does not mean MariaDB is installed. Direct filesystem checks confirmed the path does not exist.

## 5. MySQL Installed Through Homebrew

Commands:

```sh
brew list --versions mysql
ls -la /opt/homebrew/opt/mysql
ls -la /opt/homebrew/Cellar/mysql
```

Results:

```text
brew list --versions mysql
# no output; command exited non-zero

ls: /opt/homebrew/opt/mysql: No such file or directory
ls: /opt/homebrew/Cellar/mysql: No such file or directory
```

Status: MISSING

Finding:

- MySQL is not installed through Homebrew.

Important nuance:

`brew --prefix mysql` returned:

```text
/opt/homebrew/opt/mysql
```

But this is Homebrew's expected formula prefix, not proof of installation. Direct filesystem checks confirmed the formula is not installed.

## 6. mysql-client Installed Through Homebrew

Commands:

```sh
brew list --versions mysql-client
ls -la /opt/homebrew/opt/mysql-client
ls -la /opt/homebrew/Cellar/mysql-client
```

Results:

```text
brew list --versions mysql-client
# no output; command exited non-zero

ls: /opt/homebrew/opt/mysql-client: No such file or directory
ls: /opt/homebrew/Cellar/mysql-client: No such file or directory
```

Status: MISSING

Finding:

- `mysql-client` is not installed through Homebrew.

Important nuance:

`brew --prefix mysql-client` returned:

```text
/opt/homebrew/opt/mysql-client
```

But direct filesystem checks confirmed that the package is not installed.

## 7. MySQL/MariaDB-Related Homebrew Packages

Commands:

```sh
brew list --formula
brew list --formula | rg -i 'mysql|maria|percona'
```

Result:

```text
# No mysql, mariadb, mysql-client, or percona formula matched.
```

Status: READY

Finding:

- No MySQL/MariaDB/Percona-related Homebrew formulae were found.

Observed Homebrew formulae include unrelated developer/runtime tools such as:

```text
cloudflared
composer
node
php
php@8.2
sqlite
```

These are not MySQL/MariaDB server packages.

## 8. Homebrew Services Related To MySQL/MariaDB

Command:

```sh
brew services list
```

Result:

```text
Name        Status User File
cloudflared none
php         none
php@8.2     none
```

Filtered command:

```sh
brew services list | rg -i 'mysql|maria|percona'
```

Result:

```text
# No matching Homebrew services.
```

Status: READY

Finding:

- No Homebrew-managed MySQL/MariaDB service is registered/running.
- Homebrew shows `cloudflared`, `php`, and `php@8.2`, all with status `none`.

## 9. Current MySQL/MariaDB Processes

Command:

```sh
ps aux | rg -i '[m]ysql|[m]aria|[m]ysqld'
```

Earlier read-only process output showed:

```text
_mysql 807 ... /usr/local/mysql/bin/mysqld --user=_mysql --basedir=/usr/local/mysql --datadir=/usr/local/mysql/data --plugin-dir=/usr/local/mysql/lib/plugin --log-error=/usr/local/mysql/data/mysqld.local.err --pid-file=/usr/local/mysql/data/mysqld.local.pid
_mysql 93061 ... /Applications/XAMPP/xamppfiles/sbin/mysqld --basedir=/Applications/XAMPP/xamppfiles --datadir=/Applications/XAMPP/xamppfiles/var/mysql --plugin-dir=/Applications/XAMPP/xamppfiles/lib/mysql/plugin/ --log-error=/Applications/XAMPP/xamppfiles/var/mysql/Mrs-MacBook-Pro.local.err --pid-file=/Applications/XAMPP/xamppfiles/var/mysql/Mrs-MacBook-Pro.local.pid --socket=/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock --port=3308
root 92904 ... /bin/sh /Applications/XAMPP/xamppfiles/bin/mysqld_safe --datadir=/Applications/XAMPP/xamppfiles/var/mysql --pid-file=/Applications/XAMPP/xamppfiles/var/mysql/Mrs-MacBook-Pro.local.pid
root 5031 ... /bin/sh /Applications/XAMPP/xamppfiles/ctlscript.sh status mysql
```

Later full process listing still showed:

```text
_mysql 807 ... /usr/local/mysql/bin/mysqld --user=_mysql --basedir=/usr/local/mysql --datadir=/usr/local/mysql/data --plugin-dir=/usr/local/mysql/lib/plugin --log-error=/usr/local/mysql/data/mysqld.local.err --pid-file=/usr/local/mysql/data/mysqld.local.pid
```

Status: NEEDS ATTENTION

Finding:

- A MySQL daemon from `/usr/local/mysql` is running.
- XAMPP MariaDB-related processes were also observed earlier.
- These are not Homebrew services.
- This creates a mixed database environment that should be cleaned up conceptually before installing or selecting a project database server.

## 10. Port / Socket Checks

Commands:

```sh
lsof -nP -iTCP:3306 -sTCP:LISTEN
lsof -nP -iTCP:3308 -sTCP:LISTEN
```

Results:

```text
# No listener output returned for 3306.
# No listener output returned for 3308.
```

Read-only connection checks:

```sh
/usr/local/mysql/bin/mysqladmin --protocol=tcp -h127.0.0.1 -P3306 ping
/usr/local/mysql/bin/mysqladmin --protocol=tcp -h127.0.0.1 -P3308 ping
/Applications/XAMPP/xamppfiles/bin/mysqladmin --socket=/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock ping
/Applications/XAMPP/xamppfiles/bin/mysqladmin --protocol=tcp -h127.0.0.1 -P3308 ping
```

Results:

```text
mysqladmin: connect to server at '127.0.0.1' failed
error: 'Can't connect to MySQL server on '127.0.0.1:3306' (1)'

mysqladmin: connect to server at '127.0.0.1' failed
error: 'Can't connect to MySQL server on '127.0.0.1:3308' (1)'

/Applications/XAMPP/xamppfiles/bin/mysqladmin: connect to server at 'localhost' failed
error: 'Can't connect to local MySQL server through socket '/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock' (1)'

/Applications/XAMPP/xamppfiles/bin/mysqladmin: connect to server at '127.0.0.1' failed
error: 'Can't connect to MySQL server on '127.0.0.1' (1)'
```

Socket files:

```sh
ls -la /Applications/XAMPP/xamppfiles/var/mysql/mysql.sock
ls -la /tmp/mysql.sock
ls -la /var/mysql/mysql.sock
```

Results:

```text
srwxrwxrwx@ 1 _mysql  702    0 Sep  9 08:59 /Applications/XAMPP/xamppfiles/var/mysql/mysql.sock
srwxrwxrwx  1 _mysql  wheel  0 Aug 31 19:41 /tmp/mysql.sock
ls: /var/mysql/mysql.sock: No such file or directory
```

Status: NEEDS ATTENTION

Finding:

- Database daemon processes exist, but connectivity via checked TCP ports and XAMPP socket failed.
- `/tmp/mysql.sock` exists and may belong to the `/usr/local/mysql` installation.
- XAMPP's socket file exists, but `mysqladmin` could not connect through it at the time of inspection.
- The Laravel project expects `DB_HOST=127.0.0.1` and `DB_PORT=3306`, so the current connection state is not ready for the project without further investigation/configuration.

## 11. Current MySQL/MariaDB Configuration Files

Checked paths:

```text
/etc/my.cnf
/etc/mysql
/usr/local/etc/my.cnf
/opt/homebrew/etc/my.cnf
/usr/local/mysql/my.cnf
/usr/local/mysql/etc/my.cnf
/Applications/XAMPP/xamppfiles/etc/my.cnf
```

Results:

```text
/etc/my.cnf: missing
/etc/mysql: missing
/usr/local/etc/my.cnf: missing
/opt/homebrew/etc/my.cnf: missing
/usr/local/mysql/my.cnf: missing
/usr/local/mysql/etc/my.cnf: missing
/Applications/XAMPP/xamppfiles/etc/my.cnf: present
```

XAMPP config file:

```text
-rw-rw-r--@ 1 mr admin 5352 May 9 17:14 /Applications/XAMPP/xamppfiles/etc/my.cnf
```

Relevant non-secret lines from XAMPP config:

```text
18:[client]
20:port        =3306
21:socket      =/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock
27:[mysqld]
28:user=mysql
29:port=3308
30:socket      =/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock
118:tmpdir=/Applications/XAMPP/xamppfiles/temp/mysql
143:[mysqldump]
146:[mysql]
150:[isamchk]
156:[myisamchk]
162:[mysqlhotcopy]
```

Status: NEEDS ATTENTION

Findings:

- No Homebrew MySQL/MariaDB config file was found.
- XAMPP has a MariaDB config file.
- XAMPP client default port is shown as `3306`, while XAMPP `mysqld` is configured as `3308`. That mismatch may be intentional, but it is a possible source of confusion.
- The Laravel project expects TCP `127.0.0.1:3306`, not the XAMPP socket or XAMPP `3308`.

## 12. PATH Locations

Current `PATH`:

```text
/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/System/Cryptexes/App/usr/bin:/usr/bin:/bin:/usr/sbin:/sbin:/var/run/com.apple.security.cryptexd/codex.system/bootstrap/usr/local/bin:/var/run/com.apple.security.cryptexd/codex.system/bootstrap/usr/bin:/var/run/com.apple.security.cryptexd/codex.system/bootstrap/usr/appleinternal/bin:/pkg/env/global/bin:/Users/mr/.codex/tmp/arg0/codex-arg00C4yQb:/opt/anaconda3/bin:/opt/anaconda3/condabin:/Users/mr/Documents/flutter/bin:/Users/mr/.vscode/extensions/openai.chatgpt-26.903.61454-darwin-arm64/bin/macos-aarch64:/Users/mr/Documents/flutter/bin
```

Commands:

```sh
which -a mysql
which -a mysqladmin
which -a mariadb
which -a mariadb-admin
```

Results:

```text
mysql: /opt/anaconda3/bin/mysql
mysqladmin: /opt/anaconda3/bin/mysqladmin
mariadb: not found
mariadb-admin: not found
```

Status: NEEDS ATTENTION

Findings:

- The default `mysql` and `mysqladmin` commands resolve to Anaconda x86_64 MySQL 5.7 client tools.
- The native `/usr/local/mysql/bin` tools are not first in PATH.
- No `mariadb` or `mariadb-admin` commands are currently in PATH.
- Installing Homebrew MariaDB later will require PATH care so the intended native client/server tools are used.

## 13. Existing x86_64 MySQL 5.7 Client Origin

Commands:

```sh
which -a mysql
file /opt/anaconda3/bin/mysql
/opt/anaconda3/bin/mysql --version

which -a mysqladmin
file /opt/anaconda3/bin/mysqladmin
/opt/anaconda3/bin/mysqladmin --version
```

Results:

```text
/opt/anaconda3/bin/mysql
/opt/anaconda3/bin/mysql: Mach-O 64-bit executable x86_64
/opt/anaconda3/bin/mysql  Ver 14.14 Distrib 5.7.24, for osx10.9 (x86_64) using EditLine wrapper

/opt/anaconda3/bin/mysqladmin
/opt/anaconda3/bin/mysqladmin: Mach-O 64-bit executable x86_64
/opt/anaconda3/bin/mysqladmin  Ver 8.42 Distrib 5.7.24, for osx10.9 on x86_64
```

Status: NEEDS ATTENTION

Finding:

- The existing x86_64 MySQL 5.7 client is from Anaconda, not Homebrew.
- It is located under `/opt/anaconda3/bin`.
- Because `/opt/anaconda3/bin` is in PATH, these tools may be selected accidentally when running `mysql` or `mysqladmin`.

## 14. Non-Homebrew Native MySQL Installation

Commands:

```sh
ls -ld /usr/local/mysql
file /usr/local/mysql/bin/mysqld
file /usr/local/mysql/bin/mysql
/usr/local/mysql/bin/mysql --version
/usr/local/mysql/bin/mysqladmin --version
```

Results:

```text
/usr/local/mysql -> mysql-9.6.0-macos15-arm64
/usr/local/mysql/bin/mysqld: Mach-O 64-bit executable arm64
/usr/local/mysql/bin/mysql: Mach-O 64-bit executable arm64
/usr/local/mysql/bin/mysql  Ver 9.6.0 for macos15 on arm64 (MySQL Community Server - GPL)
/usr/local/mysql/bin/mysqladmin  Ver 9.6.0 for macos15 on arm64 (MySQL Community Server - GPL)
```

Status: NEEDS ATTENTION

Finding:

- A native Apple Silicon MySQL Community Server 9.6.0 installation exists outside Homebrew.
- It is likely an Oracle/MySQL package installer installation, not Homebrew.
- A daemon from this installation is currently visible in the process table.
- This could conflict with future Homebrew MariaDB installation if both try to use the same port, socket, launch agent behavior, or data directory assumptions.

## 15. XAMPP MariaDB Installation

Commands:

```sh
ls -ld /Applications/XAMPP/xamppfiles
file /Applications/XAMPP/xamppfiles/sbin/mysqld
file /Applications/XAMPP/xamppfiles/bin/mysql
/Applications/XAMPP/xamppfiles/bin/mysql --version
/Applications/XAMPP/xamppfiles/bin/mysqladmin --version
```

Results:

```text
drwxrwxr-x@ 39 root admin 1248 May 9 17:12 /Applications/XAMPP/xamppfiles
/Applications/XAMPP/xamppfiles/sbin/mysqld: Mach-O 64-bit executable x86_64
/Applications/XAMPP/xamppfiles/bin/mysql: Mach-O 64-bit executable x86_64
/Applications/XAMPP/xamppfiles/bin/mysql  Ver 15.1 Distrib 10.4.28-MariaDB, for osx10.10 (x86_64) using EditLine wrapper
/Applications/XAMPP/xamppfiles/bin/mysqladmin  Ver 9.1 Distrib 10.4.28-MariaDB, for osx10.10 on x86_64
```

Status: NEEDS ATTENTION

Finding:

- XAMPP includes MariaDB 10.4.28.
- The XAMPP database binaries are x86_64.
- On Apple Silicon, these binaries require Rosetta translation.
- The project's SQL dump was produced by MariaDB 10.4.32, so XAMPP's MariaDB 10.4 family is closer to the dump version than MySQL 9.6, but the XAMPP installation is not native ARM64 and is not Homebrew-managed.

## 16. Rosetta / x86_64 Involvement

Evidence:

```text
/opt/anaconda3/bin/mysql: Mach-O 64-bit executable x86_64
/opt/anaconda3/bin/mysqladmin: Mach-O 64-bit executable x86_64
/Applications/XAMPP/xamppfiles/sbin/mysqld: Mach-O 64-bit executable x86_64
/Applications/XAMPP/xamppfiles/bin/mysql: Mach-O 64-bit executable x86_64
```

Rosetta process observed:

```text
_oahd ... /usr/libexec/rosetta/oahd
```

Status: NEEDS ATTENTION

Finding:

- Rosetta is involved on this Mac.
- Existing Anaconda MySQL 5.7 client tools are x86_64.
- Existing XAMPP MariaDB 10.4 tools/server are x86_64.
- Native Homebrew MariaDB would avoid this x86 dependency for the project.

## 17. Readiness For Native Apple Silicon MariaDB

Current status: NOT READY YET

Reasons:

- Homebrew itself is native and ready.
- Homebrew MariaDB is not currently installed.
- No Homebrew MySQL/MariaDB service exists.
- A non-Homebrew native MySQL 9.6 daemon is already present.
- XAMPP MariaDB 10.4 x86_64 is present and was observed as a process earlier.
- Default `mysql` and `mysqladmin` commands resolve to Anaconda x86_64 MySQL 5.7 clients.
- The Laravel project expects `127.0.0.1:3306`, but read-only connection checks to `3306` failed.

## 18. Safest Future Direction

Recommended later approach, not executed:

1. Decide whether the project should use MariaDB or MySQL on the Mac.
2. Because the project database dump is MariaDB 10.4.32 and the target architecture is native Apple Silicon, prefer a native Homebrew MariaDB server unless a specific MySQL-only requirement is found later.
3. Before installing or starting Homebrew MariaDB, account for the existing `/usr/local/mysql` server and XAMPP MariaDB installation to avoid port/socket conflicts.
4. Ensure the active CLI tools are the intended native Homebrew MariaDB tools after installation.
5. Avoid using `/opt/anaconda3/bin/mysql` for this project because it is x86_64 and MySQL 5.7-era.
6. Configure Laravel to connect to the selected local database host/port only after the database decision is made.
7. Import the existing SQL dump only after confirming the correct target server, database name, user, and character set/collation compatibility.

## 19. Later Actions To Consider

These are planning notes only. They were not executed.

- Identify how `/usr/local/mysql` is being launched.
- Identify whether XAMPP is intended to continue being used.
- Decide whether to keep, disable, or ignore non-Homebrew database installations.
- Install native Homebrew MariaDB if selected.
- Confirm MariaDB service status after installation.
- Confirm `mysql`, `mysqladmin`, `mariadb`, and `mariadb-admin` resolve to the intended native tools.
- Confirm port `3306` is available or intentionally assigned.
- Import the project SQL dump into the selected database server.
- Update project environment only after the database endpoint is confirmed.

## 20. Final Classification

| Item | Result |
| --- | --- |
| Homebrew version | `6.0.22` |
| Homebrew prefix | `/opt/homebrew` |
| Homebrew MariaDB installed | No |
| Homebrew MySQL installed | No |
| Homebrew mysql-client installed | No |
| Any MySQL/MariaDB-related Homebrew package installed | No |
| Homebrew MySQL/MariaDB service | No |
| Non-Homebrew MySQL installed | Yes, `/usr/local/mysql`, MySQL 9.6.0 ARM64 |
| XAMPP MariaDB installed | Yes, MariaDB 10.4.28 x86_64 |
| Anaconda MySQL client installed | Yes, MySQL 5.7.24 x86_64 |
| Default `mysql` command | `/opt/anaconda3/bin/mysql` |
| Default `mysqladmin` command | `/opt/anaconda3/bin/mysqladmin` |
| Default `mariadb` command | Not found |
| Default `mariadb-admin` command | Not found |
| Rosetta involved | Yes, for x86_64 database tools/processes |
| Database process currently visible | Yes, `/usr/local/mysql/bin/mysqld` |
| Database TCP connectivity on 3306 | Failed during check |
| Database TCP connectivity on 3308 | Failed during check |
| XAMPP socket connectivity | Failed during check |
| Ready for project database as-is | No, needs attention |

## 21. Questions / Unknowns

1. Should the future Mac setup use native Homebrew MariaDB, native Oracle MySQL, or XAMPP MariaDB?
2. Is the existing `/usr/local/mysql` MySQL 9.6.0 installation needed for another project?
3. Is XAMPP currently being used intentionally for this thesis project or only left over from earlier testing?
4. Why is `/usr/local/mysql/bin/mysqld` visible as a process while TCP checks to `127.0.0.1:3306` fail?
5. Should the Laravel project continue using `DB_PORT=3306`, or should a separate local port be used to avoid conflicts?
6. Does the existing Windows/Parallels database contain the authoritative current data, or is there a newer Mac-side database already present?

