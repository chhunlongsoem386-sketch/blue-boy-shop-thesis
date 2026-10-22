# Existing Native MySQL Server Check

Inspection date: 2026-09-09  
Project root: `/Users/mr/Documents/Sarana Project/ecommerce-mini`  
Target inspected: `/usr/local/mysql`  
Scope: read-only investigation only.

## Read-Only Safety Statement

The following actions were not performed:

- No software was installed.
- No software was uninstalled.
- No MySQL or XAMPP service was started.
- No MySQL or XAMPP service was stopped.
- No database was created, dropped, imported, migrated, or modified.
- No database data was changed.
- No project source code was modified, except creation of this requested report file.
- No `.env` file was modified.
- No Git state was modified.
- No Cloudflare configuration was modified.

## Executive Summary

The native MySQL installation at `/usr/local/mysql` is MySQL Community Server 9.6.0 for macOS ARM64.

It is currently running as a system LaunchDaemon:

```text
com.oracle.oss.mysql.mysqld
```

The running process is:

```text
/usr/local/mysql/bin/mysqld --user=_mysql --basedir=/usr/local/mysql --datadir=/usr/local/mysql/data --plugin-dir=/usr/local/mysql/lib/plugin --log-error=/usr/local/mysql/data/mysqld.local.err --pid-file=/usr/local/mysql/data/mysqld.local.pid
```

The previous failure to connect to `127.0.0.1:3306` was most likely caused by sandbox/local-network visibility rather than MySQL being offline. When the same read-only TCP check was run outside the sandbox, MySQL responded with an authentication error:

```text
Access denied for user 'root'@'localhost' (using password: NO)
```

That means the native MySQL server is reachable, but passwordless client authentication is not possible.

The database names could not be listed safely because authentication is required and no credentials were used. Therefore, whether `ecommerce_mini` already exists inside the native MySQL 9.6 server is unknown.

For this thesis project, a separate native MariaDB server remains the safer recommendation because the project database dump was produced by MariaDB 10.4.32 and the current native MySQL 9.6 server appears to be a system-wide Oracle MySQL installation with unknown existing data and unknown ownership.

## 1. MySQL Server Version

Commands:

```sh
/usr/local/mysql/bin/mysqld --version
/usr/local/mysql/bin/mysql --version
```

Results:

```text
/usr/local/mysql/bin/mysqld  Ver 9.6.0 for macos15 on arm64 (MySQL Community Server - GPL)
/usr/local/mysql/bin/mysql  Ver 9.6.0 for macos15 on arm64 (MySQL Community Server - GPL)
```

Finding:

- Server version: MySQL Community Server 9.6.0.
- Architecture: ARM64 / Apple Silicon native.
- Installation location: `/usr/local/mysql`.
- This is not a Homebrew installation.

## 2. Whether `/usr/local/mysql/bin/mysqld` Is Currently Running

Command:

```sh
ps -p 807 -o user,pid,ppid,stat,lstart,etime,command
```

Result:

```text
USER     PID  PPID STAT STARTED                          ELAPSED COMMAND
_mysql   807     1 Ss   Mon Aug 31 19:41:13 2026     08-22:59:04 /usr/local/mysql/bin/mysqld --user=_mysql --basedir=/usr/local/mysql --datadir=/usr/local/mysql/data --plugin-dir=/usr/local/mysql/lib/plugin --log-error=/usr/local/mysql/data/mysqld.local.err --pid-file=/usr/local/mysql/data/mysqld.local.pid
```

Finding:

- Yes, `/usr/local/mysql/bin/mysqld` is currently running.
- It runs as user `_mysql`.
- Its parent process is PID `1`, which is `launchd`.

## 3. How The MySQL Server Was Started

Command:

```sh
launchctl print system/com.oracle.oss.mysql.mysqld
```

Important result:

```text
system/com.oracle.oss.mysql.mysqld = {
    path = /Library/LaunchDaemons/com.oracle.oss.mysql.mysqld.plist
    type = LaunchDaemon
    state = running
    program = /usr/local/mysql/bin/mysqld
    working directory = /usr/local/mysql
    username = _mysql
    group = _mysql
    pid = 807
    properties = runatload | creates session | managed LWCR | has LWCR
}
```

Finding:

- The native MySQL server is started by macOS `launchd`.
- It is configured as a system LaunchDaemon.
- It is not started by Homebrew services.
- It is not started by the thesis project.

## 4. LaunchDaemon / LaunchAgent / Startup Configuration

Commands:

```sh
find /Library/LaunchDaemons /Library/LaunchAgents /Users/mr/Library/LaunchAgents -maxdepth 1 -iname '*oracle*' -o -iname '*mysql*' -o -iname '*maria*'
ls -la /Library/LaunchDaemons/com.oracle.oss.mysql.mysqld.plist
plutil -p /Library/LaunchDaemons/com.oracle.oss.mysql.mysqld.plist
```

Results:

```text
/Library/LaunchDaemons/com.oracle.oss.mysql.mysqld.plist
```

```text
-rwxr-xr-x  1 root  wheel  1645 Dec 16  2025 /Library/LaunchDaemons/com.oracle.oss.mysql.mysqld.plist
```

Important plist contents:

```text
"Disabled" => false
"GroupName" => "_mysql"
"Label" => "com.oracle.oss.mysql.mysqld"
"Program" => "/usr/local/mysql/bin/mysqld"
"ProgramArguments" => [
  "/usr/local/mysql/bin/mysqld"
  "--user=_mysql"
  "--basedir=/usr/local/mysql"
  "--datadir=/usr/local/mysql/data"
  "--plugin-dir=/usr/local/mysql/lib/plugin"
  "--log-error=/usr/local/mysql/data/mysqld.local.err"
  "--pid-file=/usr/local/mysql/data/mysqld.local.pid"
]
"RunAtLoad" => true
"UserName" => "_mysql"
"WorkingDirectory" => "/usr/local/mysql"
```

Finding:

- Startup file exists at `/Library/LaunchDaemons/com.oracle.oss.mysql.mysqld.plist`.
- `RunAtLoad` is enabled.
- `Disabled` is false.
- This explains why MySQL is running automatically after boot/login.
- No other MySQL/MariaDB LaunchDaemon/LaunchAgent was found in the checked launchd locations.

## 5. Actual Data Directory

Evidence from process arguments and LaunchDaemon:

```text
--datadir=/usr/local/mysql/data
```

Attempted read-only directory listing:

```sh
ls -la /usr/local/mysql/data
```

Result:

```text
ls: /usr/local/mysql/data: Permission denied
```

Finding:

- Actual configured data directory: `/usr/local/mysql/data`.
- The current user cannot list it directly.
- This is normal for a system MySQL data directory owned by `_mysql`/root, but it prevents safely verifying database names from the filesystem.

## 6. Actual Configuration File

Checked for configuration files:

```sh
find /usr/local/mysql -maxdepth 3 -name 'my.cnf' -o -name '*.cnf'
```

Result:

```text
# no configuration files found under /usr/local/mysql within maxdepth 3
```

Previous standard config path checks also found no files at:

```text
/etc/my.cnf
/etc/mysql
/usr/local/etc/my.cnf
/opt/homebrew/etc/my.cnf
/usr/local/mysql/my.cnf
/usr/local/mysql/etc/my.cnf
```

Additional command:

```sh
/usr/local/mysql/bin/my_print_defaults mysqld server mysql_server mysql.server
```

Result:

```text
# no output
```

Finding:

- No active native MySQL `my.cnf` was found from the checked locations.
- The LaunchDaemon provides explicit runtime arguments for basedir, datadir, plugin directory, error log, PID file, and user.
- Port/socket settings appear to be defaults or internal configuration, not a discovered `my.cnf`.

Important note:

An attempted read-only defaults probe:

```sh
/usr/local/mysql/bin/mysqld --verbose --help
```

exited with a MySQL signal 11 crash output. This did not alter the running server, but it is a concerning behavior of the `mysqld` binary when invoked for help/defaults in this environment.

## 7. Actual Port

Evidence:

```sh
/usr/local/mysql/bin/mysqladmin --connect-timeout=3 --protocol=tcp -h127.0.0.1 -P3306 ping
```

Outside the sandbox, result:

```text
mysqladmin: connect to server at '127.0.0.1' failed
error: 'Access denied for user 'root'@'localhost' (using password: NO)'
```

Finding:

- MySQL responds on TCP `127.0.0.1:3306`.
- The response is an authentication failure, not a connection failure.
- Therefore, native MySQL is listening on port `3306`.

Related command:

```sh
/usr/local/mysql/bin/mysql_config --port
```

Result:

```text
0
```

Interpretation:

- `mysql_config --port` did not provide a useful runtime port value.
- The live TCP behavior is stronger evidence for actual port usage than this compile/config helper output.

## 8. Actual Socket

Commands:

```sh
ls -la /tmp/mysql.sock
/usr/local/mysql/bin/mysql_config --socket
/usr/local/mysql/bin/mysqladmin --connect-timeout=3 --socket=/tmp/mysql.sock ping
```

Results:

```text
srwxrwxrwx  1 _mysql  wheel  0 Aug 31 19:41 /tmp/mysql.sock
```

```text
/tmp/mysql.sock
```

Outside the sandbox, result:

```text
mysqladmin: connect to server at 'localhost' failed
error: 'Access denied for user 'root'@'localhost' (using password: NO)'
```

Finding:

- Native MySQL socket: `/tmp/mysql.sock`.
- The socket exists.
- The socket responds, but passwordless `root` authentication is denied.

## 9. Whether It Is Listening On TCP

Evidence:

```sh
/usr/local/mysql/bin/mysqladmin --connect-timeout=3 --protocol=tcp -h127.0.0.1 -P3306 ping
```

Result outside sandbox:

```text
Access denied for user 'root'@'localhost' (using password: NO)
```

Finding:

- Yes, it is listening on TCP.
- The previous `lsof` checks did not show listener details, but the TCP MySQL protocol response confirms that TCP is reachable outside the sandbox.

## 10. Why `127.0.0.1:3306` Did Not Respond In The Previous Check

Previous sandboxed command:

```sh
/usr/local/mysql/bin/mysqladmin --protocol=tcp -h127.0.0.1 -P3306 ping
```

Previous result:

```text
Can't connect to MySQL server on '127.0.0.1:3306' (1)
```

Same command outside sandbox:

```text
Access denied for user 'root'@'localhost' (using password: NO)
```

Finding:

- The earlier failure was most likely caused by sandbox/local-network restrictions or visibility differences, not because MySQL was offline.
- Outside the sandbox, the server responds.
- The remaining issue is authentication, not network availability.

## 11. Whether It Is Configured To Listen Only On A Unix Socket

Finding:

- No. It is not socket-only.
- It responds over TCP on `127.0.0.1:3306`.
- It also responds through Unix socket `/tmp/mysql.sock`.

## 12. Whether MySQL Client Authentication Is Possible

Commands:

```sh
/usr/local/mysql/bin/mysqladmin --connect-timeout=3 --socket=/tmp/mysql.sock ping
/usr/local/mysql/bin/mysqladmin --connect-timeout=3 --protocol=tcp -h127.0.0.1 -P3306 ping
/usr/local/mysql/bin/mysql --connect-timeout=3 --socket=/tmp/mysql.sock -uroot -NBe "SHOW DATABASES;"
```

Results outside sandbox:

```text
Access denied for user 'root'@'localhost' (using password: NO)
ERROR 1045 (28000): Access denied for user 'root'@'localhost' (using password: NO)
```

Finding:

- Client connectivity is possible.
- Authentication without a password is not possible for `root`.
- No credentials were supplied or displayed.
- Authenticated access may work if the correct MySQL user/password is known.

## 13. Database Names

Attempted safe query:

```sh
/usr/local/mysql/bin/mysql --connect-timeout=3 --socket=/tmp/mysql.sock -uroot -NBe "SHOW DATABASES;"
```

Result:

```text
ERROR 1045 (28000): Access denied for user 'root'@'localhost' (using password: NO)
```

Finding:

- Database names could not be listed safely.
- No credentials were used.
- No database names from native MySQL 9.6 are known from this inspection.

## 14. Whether `ecommerce_mini` Exists In Native MySQL

Filesystem check:

```sh
ls -la /usr/local/mysql/data/ecommerce_mini
```

Result:

```text
ls: /usr/local/mysql/data/ecommerce_mini: Permission denied
```

SQL check:

```sh
SHOW DATABASES;
```

Result:

```text
ERROR 1045 (28000): Access denied for user 'root'@'localhost' (using password: NO)
```

Finding:

- Unknown.
- The inspection could not confirm whether `ecommerce_mini` exists in the native MySQL server.
- Confirmation requires valid credentials or permission to inspect the data directory.

## 15. Credentials / Secrets

No passwords, tokens, private keys, or credentials were printed in this report.

Authentication findings are limited to:

```text
Access denied for user 'root'@'localhost' (using password: NO)
```

## 16. Does This MySQL Installation Belong To Another Project/Application?

Evidence:

- Installed as a system-wide Oracle-style LaunchDaemon.
- Path is `/usr/local/mysql -> mysql-9.6.0-macos15-arm64`.
- LaunchDaemon label is `com.oracle.oss.mysql.mysqld`.
- Data directory is `/usr/local/mysql/data`, but database names could not be listed.
- The thesis project's Laravel `.env` expects `DB_DATABASE=ecommerce_mini`, but the project itself did not create or control this server.

Finding:

- Unknown.
- It does not appear to be owned by this thesis project directly.
- It appears to be a global MySQL server installation on the Mac.
- Because database names could not be listed, it is not possible to determine whether it is unused or belongs to another application/project.

## 17. Would Using Existing MySQL 9.6 For The Thesis Be Technically Reasonable?

Technically possible:

- Laravel supports MySQL connections.
- The project `.env` is configured for `DB_CONNECTION=mysql`, `DB_HOST=127.0.0.1`, and `DB_PORT=3306`.
- Native MySQL 9.6 responds on `127.0.0.1:3306`.
- The server is ARM64 native.

Concerns:

- The existing server is global and auto-started by LaunchDaemon.
- Existing databases/users are unknown.
- `ecommerce_mini` existence is unknown.
- Authentication credentials are unknown.
- The project SQL dump was produced by MariaDB 10.4.32, not MySQL 9.6.
- MySQL 9.6 is much newer than the dump's source engine and may behave differently with SQL mode, deprecated syntax, character sets/collations, and MariaDB-specific statements.
- Using an existing unknown server could risk mixing thesis data with unrelated local data.

Conclusion:

- Using this server could be made to work technically if credentials and compatibility are verified.
- It is not the cleanest or safest thesis migration target.
- A separate native MariaDB setup is still recommended unless you intentionally choose to standardize this project on MySQL 9.6.

## 18. Compatibility With The Project's MariaDB 10.4.32 SQL Dump

Known project database evidence from prior project inspection:

```text
database/ecommerce_mini.sql
```

The dump identifies MariaDB/phpMyAdmin context:

```text
MariaDB 10.4.32
```

Compatibility considerations:

- MariaDB 10.4 dumps are often importable into MySQL, but not guaranteed.
- MariaDB and MySQL have diverged.
- Potential issues include SQL mode differences, generated columns, collations, indexes, `utf8mb4` defaults, authentication/plugin differences, dump comments, and MariaDB-specific syntax.
- MySQL 9.6 is significantly newer than MariaDB 10.4, so strictness/default behavior may differ.

Finding:

- Compatibility is possible but not guaranteed.
- The safest matching target is native MariaDB, preferably a modern Homebrew MariaDB version that can import a MariaDB 10.4 dump.
- Testing the import into MySQL 9.6 should only be done on a separate disposable database after backup/restore planning, not directly into an unknown existing server.

## 19. Light XAMPP Inspection

Purpose:

- Inspect XAMPP only enough to determine whether it appears actively configured/used.
- No XAMPP services were started or stopped.

### XAMPP Processes

Command:

```sh
pgrep -afil "xampp|mysqld|mysql.server|mysqld_safe"
```

Relevant result:

```text
92716 /bin/sh /Applications/XAMPP/xamppfiles/manager-osx.app/Contents/MacOS/installbuilder.sh
92727 /Applications/XAMPP/xamppfiles/manager-osx.app/Contents/MacOS/Application Manager osx-x86_64
92737 /Applications/XAMPP/xamppfiles/manager-osx.app/Contents/MacOS/osx-x86_64
92904 /bin/sh /Applications/XAMPP/xamppfiles/bin/mysqld_safe --datadir=/Applications/XAMPP/xamppfiles/var/mysql --pid-file=/Applications/XAMPP/xamppfiles/var/mysql/Mrs-MacBook-Pro.local.pid
93061 /Applications/XAMPP/xamppfiles/sbin/mysqld --basedir=/Applications/XAMPP/xamppfiles --datadir=/Applications/XAMPP/xamppfiles/var/mysql --plugin-dir=/Applications/XAMPP/xamppfiles/lib/mysql/plugin/ --log-error=/Applications/XAMPP/xamppfiles/var/mysql/Mrs-MacBook-Pro.local.err --pid-file=/Applications/XAMPP/xamppfiles/var/mysql/Mrs-MacBook-Pro.local.pid --socket=/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock --port=3308
93105 /Applications/XAMPP/xamppfiles/bin/httpd -k start -E /Applications/XAMPP/xamppfiles/logs/error_log -DSSL -DPHP
```

Finding:

- XAMPP manager is active.
- XAMPP Apache/httpd processes are active.
- XAMPP MariaDB-related processes are active.

### XAMPP Status Script

Command:

```sh
/Applications/XAMPP/xamppfiles/ctlscript.sh status mysql
```

Result:

```text
cat: /Applications/XAMPP/xamppfiles/var/mysql/Mrs-MacBook-Pro.local.pid: Permission denied
mysql not running
```

Interpretation:

- The status script reports `mysql not running`, but it also could not read the PID file.
- Because direct process inspection and client connection attempts show XAMPP MariaDB responding, this status output is not reliable from the current permission context.

### XAMPP MariaDB Version

Previously checked:

```sh
/Applications/XAMPP/xamppfiles/bin/mysql --version
/Applications/XAMPP/xamppfiles/bin/mysqladmin --version
```

Results:

```text
/Applications/XAMPP/xamppfiles/bin/mysql  Ver 15.1 Distrib 10.4.28-MariaDB, for osx10.10 (x86_64) using EditLine wrapper
/Applications/XAMPP/xamppfiles/bin/mysqladmin  Ver 9.1 Distrib 10.4.28-MariaDB, for osx10.10 on x86_64
```

Finding:

- XAMPP includes MariaDB 10.4.28.
- It is x86_64, not ARM64.

### XAMPP Configuration

Config file:

```text
/Applications/XAMPP/xamppfiles/etc/my.cnf
```

Relevant non-secret lines:

```text
[client]
port        =3306
socket      =/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock

[mysqld]
user=mysql
port=3308
socket      =/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock
```

Finding:

- XAMPP MariaDB server is configured for port `3308`.
- XAMPP client section still says port `3306`.
- XAMPP uses socket `/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock`.

### XAMPP Data Directory

Command:

```sh
ls -la /Applications/XAMPP/xamppfiles/var/mysql
```

Relevant database directory names visible:

```text
cms_system
dbstudentms
myProject
mysql
performance_schema
phpmyadmin
restaurant_pos
school_db
test
```

Finding:

- XAMPP appears to have multiple existing databases.
- XAMPP appears to have been used for other projects/applications.
- No `ecommerce_mini` directory was visible in the XAMPP data directory listing.
- XAMPP is actively configured and likely in use or recently used, but it is x86_64.

## 20. Port / Socket Conflict Assessment

Native MySQL:

```text
Port: 3306
Socket: /tmp/mysql.sock
```

XAMPP MariaDB:

```text
Port: 3308
Socket: /Applications/XAMPP/xamppfiles/var/mysql/mysql.sock
```

Finding:

- No direct TCP port conflict was proven between native MySQL and XAMPP because they appear to use different ports.
- No direct Unix socket conflict was proven because they use different socket paths.
- There is still an operational conflict/risk because multiple database servers and multiple client versions exist on the same Mac.
- The default `mysql` CLI still resolves to Anaconda's x86_64 MySQL 5.7 client, which can confuse future setup/testing.

## 21. Native MySQL Usability

Current usability:

- Server process: running.
- TCP connectivity: responds on `127.0.0.1:3306` outside sandbox.
- Socket connectivity: responds on `/tmp/mysql.sock` outside sandbox.
- Authentication: requires credentials.
- Database listing: not possible without credentials.
- `ecommerce_mini`: unknown.

Conclusion:

- Native MySQL 9.6 is currently usable at the server/network layer.
- It is not currently usable for this thesis project from this inspection alone because credentials/database/user setup were not verified.

## 22. Recommendation For Thesis Project

Recommended choice: separate native MariaDB.

Reasons:

- The project SQL dump came from MariaDB 10.4.32.
- XAMPP's MariaDB version is close but x86_64 and not ideal for Apple Silicon development.
- The existing native MySQL 9.6 server is global, auto-started, and may contain unrelated data.
- Using a separate native MariaDB instance would reduce risk of damaging or mixing unrelated database data.
- MariaDB is the more compatible target for a MariaDB-origin dump.
- A clean MariaDB setup makes the thesis environment easier to document and reproduce.

Existing MySQL 9.6 could be used only if:

- You confirm it is safe to use.
- You provide or create appropriate credentials later.
- A test import of the MariaDB dump succeeds.
- You intentionally choose MySQL 9.6 as the thesis database engine.

## 23. Final Answers

| Question | Finding |
| --- | --- |
| MySQL server version | MySQL Community Server 9.6.0 for macOS ARM64 |
| Is `/usr/local/mysql/bin/mysqld` running? | Yes, PID 807 |
| How was it started? | macOS LaunchDaemon via `launchd` |
| LaunchDaemon path | `/Library/LaunchDaemons/com.oracle.oss.mysql.mysqld.plist` |
| Data directory | `/usr/local/mysql/data` |
| Native MySQL config file found? | No `my.cnf` found in checked paths |
| Actual port | `3306`, confirmed by TCP authentication response |
| Actual socket | `/tmp/mysql.sock` |
| Listening on TCP? | Yes |
| Why earlier `127.0.0.1:3306` failed? | Most likely sandbox/local-network visibility; outside sandbox it responded |
| Socket-only? | No |
| Client authentication possible? | Connectivity yes; passwordless `root` denied |
| Database names listed? | No, authentication required |
| `ecommerce_mini` exists there? | Unknown |
| Belongs to another project? | Unknown; appears global/non-project-owned |
| Reasonable for thesis? | Possible but not recommended as first choice |
| MariaDB dump compatibility | Possible but less certain than native MariaDB |
| XAMPP active/configured? | Yes, active processes and configured MariaDB 10.4.28 x86_64 |
| Port/socket conflict? | No direct conflict proven; environment conflict/risk exists |
| Recommended thesis choice | Separate native MariaDB |

