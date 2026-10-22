# XAMPP Backup Report

Backup date: 2026-09-09  
Project root: `/Users/mr/Documents/Sarana Project/ecommerce-mini`  
Backup phase: PHASE 1 ONLY - backup before `ecommerce_mini` creation/import  
XAMPP MariaDB: `127.0.0.1:3308`  
XAMPP MariaDB user used for backup: `root`  
Password: [REDACTED_DATABASE_PASSWORD] displayed

## Safety Scope

The following actions were not performed:

- No `ecommerce_mini` database was created.
- No SQL dump was imported.
- No existing database was modified.
- No database table data was modified.
- No Laravel file was modified.
- No `.env` file was modified.
- No XAMPP configuration was modified.
- No native MySQL 9.6 configuration or service was modified.
- No Homebrew MariaDB configuration or service was modified.
- No database service was started, stopped, or restarted.
- No Cloudflare setting was changed.
- No Git operation was performed.

This phase only created backup files inside the project backup directory and this report.

## 1. Backup Directory

Backup directory:

```text
database/backups/xampp-before-ecommerce-migration/
```

Absolute path:

```text
/Users/mr/Documents/Sarana Project/ecommerce-mini/database/backups/xampp-before-ecommerce-migration
```

The directory is inside the project but separated from the application source.

## 2. Source Database Server

Connection used:

```text
Host: 127.0.0.1
Port: 3308
User: root
Password: [REDACTED_DATABASE_PASSWORD] local XAMPP access, not printed
```

Read-only server check:

```text
mysqld is alive
```

## 3. Databases Found Before Backup

Database names listed from XAMPP MariaDB:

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

System/internal databases identified:

```text
information_schema
mysql
performance_schema
phpmyadmin
```

Application/non-system databases selected for backup:

```text
cms_system
dbstudentms
myProject
restaurant_pos
school_db
test
```

Notes:

- The five expected application databases were backed up: `cms_system`, `dbstudentms`, `myProject`, `restaurant_pos`, and `school_db`.
- The extra non-system/default database `test` was also backed up because it exists in XAMPP MariaDB and is not one of the internal metadata schemas.
- `mysql` and `phpmyadmin` were not backed up in this phase to avoid copying system/security metadata into the project backup folder.

## 4. Backup Command Pattern

The successful backup command pattern was:

```sh
/Applications/XAMPP/xamppfiles/bin/mysqldump \
  --protocol=tcp \
  -h127.0.0.1 \
  -P3308 \
  -uroot \
  --single-transaction \
  --quick \
  --skip-routines \
  --skip-events \
  --triggers \
  --databases DATABASE_NAME \
  > database/backups/xampp-before-ecommerce-migration/DATABASE_NAME.sql
```

No password value was printed or stored in the command.

## 5. Backup Files And Sizes

| Database | Backup file | Size |
| --- | --- | ---: |
| `cms_system` | `database/backups/xampp-before-ecommerce-migration/cms_system.sql` | 9,310 bytes |
| `dbstudentms` | `database/backups/xampp-before-ecommerce-migration/dbstudentms.sql` | 17,640 bytes |
| `myProject` | `database/backups/xampp-before-ecommerce-migration/myProject.sql` | 9,612 bytes |
| `restaurant_pos` | `database/backups/xampp-before-ecommerce-migration/restaurant_pos.sql` | 124,846 bytes |
| `school_db` | `database/backups/xampp-before-ecommerce-migration/school_db.sql` | 41,979 bytes |
| `test` | `database/backups/xampp-before-ecommerce-migration/test.sql` | 1,438 bytes |

Total backup size:

```text
204,825 bytes
```

## 6. File Existence And Non-Empty Verification

Command results confirmed all backup files exist and are non-empty:

```text
database/backups/xampp-before-ecommerce-migration/cms_system.sql
database/backups/xampp-before-ecommerce-migration/dbstudentms.sql
database/backups/xampp-before-ecommerce-migration/myProject.sql
database/backups/xampp-before-ecommerce-migration/restaurant_pos.sql
database/backups/xampp-before-ecommerce-migration/school_db.sql
database/backups/xampp-before-ecommerce-migration/test.sql
```

`wc -c` total:

```text
204825 total
```

Verification result:

```text
PASS - all selected backup files exist and are non-empty.
```

## 7. Structural Sanity Check

The backup files were checked without importing them.

Basic structure verified:

- Each dump contains a host/database header.
- Each dump contains a `CREATE DATABASE` statement.
- Each dump contains a `USE` statement.
- Application dumps contain table structure.
- Dumps that have table data contain `INSERT INTO` statements.
- Each dump contains a dump completion marker.

Examples of checked patterns:

```text
-- Host:
-- Current Database:
CREATE DATABASE
USE
CREATE TABLE
INSERT INTO
-- Dump completed
```

Verification result:

```text
PASS - backup files appear structurally restorable as SQL dumps.
```

Important:

- The SQL contents are not pasted in this report.
- The backup files themselves may contain sensitive application data, user records, session data, password hashes, or personal data from existing projects.

## 8. Checksums

SHA-256 checksums:

```text
b6a1ef84e55449b90668b5ab09ffab7b13a89e8228f0a42fae669886332b0f18  cms_system.sql
1e5e079257bba9ed2e5c4d72f807cbb93d0c2d63a6a4e7c43a97ce88c3c1c032  dbstudentms.sql
e9b29b9f165442863d23dd402aefd331c9d242d54953f248f05f21e02f67906c  myProject.sql
1bac7265919c0ac3e5fd16271e537652bd263ddca36f6ca4b07d1db1c6d5338b  restaurant_pos.sql
9ed2cffe07cff7c8490b69361e8e5ea136ac3e743fc0000c7cf19763cc149f87  school_db.sql
55e276143687b0d311f3ebd48ceb9a99c71ad3dee61b934210817c548d8c8a1a  test.sql
```

These checksums can be used later to confirm that the backup files have not changed.

## 9. Warnings

### Routines Were Not Included

An attempted backup with `--routines` failed with:

```text
Column count of mysql.proc is wrong. Expected 21, found 20. Created with MariaDB 100108, now running 100428. Please use mysql_upgrade to fix this error (1558)
```

No `mysql_upgrade` or repair command was run because this phase is backup-only and must not modify XAMPP MariaDB.

Impact:

- Stored procedures and stored functions were not included in these backup files.
- This is likely acceptable for the identified application databases if they do not depend on stored routines.
- It should be verified later if any existing non-thesis project depends on routines.

### Events Were Not Included

An attempted backup with `--events` failed with:

```text
Cannot proceed, because event scheduler is disabled (1577)
```

No event scheduler or server setting was changed.

Impact:

- Scheduled database events were not included.
- This is likely acceptable for the immediate thesis safety backup, but it is not a complete server-level administrative backup.

### System Databases Were Not Backed Up

The following system/internal databases were not included:

```text
information_schema
mysql
performance_schema
phpmyadmin
```

Reason:

- `information_schema` and `performance_schema` are metadata schemas.
- `mysql` can contain user/security metadata.
- `phpmyadmin` is phpMyAdmin configuration storage.
- The goal of this phase was to preserve existing user/application databases before creating/importing the thesis database.

Impact:

- This backup is suitable for protecting existing user/application databases before the thesis import.
- It is not a full XAMPP server disaster-recovery backup.

### Backup Files May Contain Sensitive Data

The SQL files may contain:

- Application users.
- Email addresses.
- Phone numbers.
- Session data.
- Password hashes.
- Business records.
- Personal/student/customer records from existing local projects.

Handle the backup directory as sensitive.

## 10. Restore Instructions

These are instructions only. They were not executed.

To restore one database later:

```sh
/Applications/XAMPP/xamppfiles/bin/mysql \
  --protocol=tcp \
  -h127.0.0.1 \
  -P3308 \
  -uroot \
  < database/backups/xampp-before-ecommerce-migration/DATABASE_NAME.sql
```

Example:

```sh
/Applications/XAMPP/xamppfiles/bin/mysql \
  --protocol=tcp \
  -h127.0.0.1 \
  -P3308 \
  -uroot \
  < database/backups/xampp-before-ecommerce-migration/restaurant_pos.sql
```

To restore all backed-up application/non-system databases later:

```sh
for file in database/backups/xampp-before-ecommerce-migration/*.sql; do
  /Applications/XAMPP/xamppfiles/bin/mysql \
    --protocol=tcp \
    -h127.0.0.1 \
    -P3308 \
    -uroot \
    < "$file"
done
```

Restore notes:

- Confirm the target server is XAMPP MariaDB on `127.0.0.1:3308` before restoring.
- Restoring these dumps can create databases because the dumps include `CREATE DATABASE IF NOT EXISTS`.
- Restoring these dumps can modify existing database contents if run against databases with matching names.
- Do not run restore commands unless a restore is intentionally needed.

## 11. Backup Verification Summary

| Check | Result |
| --- | --- |
| Backup directory created | PASS |
| Expected app databases backed up | PASS |
| Other non-system database considered | PASS, `test` also backed up |
| Backup files exist | PASS |
| Backup files non-empty | PASS |
| Sizes recorded | PASS |
| SHA-256 checksums recorded | PASS |
| Basic SQL structure present | PASS |
| Completion markers present | PASS |
| SQL import test performed | Not performed by instruction |
| Existing databases modified | No |
| `ecommerce_mini` created/imported | No |

Overall verification result:

```text
PASS WITH WARNINGS
```

The backups are usable logical table/data/triggers dumps for the selected application/non-system databases. They do not include routines/events because XAMPP MariaDB reported server metadata issues, and system/security databases were intentionally excluded.

## 12. Databases Backed Up

Count:

```text
6
```

Backed up:

```text
cms_system
dbstudentms
myProject
restaurant_pos
school_db
test
```

All expected application databases backed up:

```text
Yes
```

Expected application databases:

```text
cms_system
dbstudentms
myProject
restaurant_pos
school_db
```

## 13. Stop Point

This task stops after backup verification.

Next phase, not executed:

- Create `ecommerce_mini` in XAMPP MariaDB.
- Import `database/ecommerce_mini.sql`.
- Update Laravel `.env` to use `DB_PORT=3308`.
- Test Laravel database connection.

