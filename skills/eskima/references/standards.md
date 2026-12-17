# Eskima schema standards

The rulebook for designing and auditing schemas that must survive growth to large systems. Each rule says **what**, **why** and its **severity** when violated. Rules tagged `[auto]` are also checked by `viewer/eskima.js`.

## Severity

| Level | Meaning | Examples |
|---|---|---|
| Critical | Data loss, silent corruption, outage, or a wall the system hits as it grows. Fix before shipping. | No PK, money in FLOAT, FK type mismatch, int key on a high-volume table, tenant data without tenant scoping, cascade that deletes financial history. |
| Warning | Integrity or performance decays with size; costly to fix later. | Unindexed FK, implicit relation without FK, lists in a column, reserved-word names, missing unique on natural keys, unbounded log tables. |
| Suggestion | Convention or hygiene; cheap now, annoying later. | Missing audit timestamps, ENUM for growing sets, mixed naming, missing comments. |

---

## 1. Naming

- `snake_case`, lowercase, ASCII only, for everything. `[auto: mixed-naming]`
- Tables: plural nouns (`users`, `order_items`). Pick plural or singular once and never mix.
- Junction tables: both entity names, alphabetical or owner-first: `product_tags`, `user_roles`.
- PK column: `id`. FK column: `<singular_referenced_table>_id` (`user_id`, `parent_id` for self references).
- Booleans: `is_`/`has_`/`can_` prefix (`is_active`). Timestamps: `_at` (`deleted_at`). Dates: `_on` or `_date`.
- Indexes and constraints are named, not auto-named: `pk_<table>`, `fk_<table>_<column>`, `uq_<table>_<cols>`, `idx_<table>_<cols>`, `ck_<table>_<rule>`. Named constraints make migrations deterministic across environments.
- No reserved words as names (`user`, `order`, `group`, `key`, `table`, `desc`, `position`, `rank`…). (warning) `[auto: reserved-word]`
- No abbreviations nobody will remember (`cst_adr_ln1`). Column names say what they hold, including units when ambiguous (`duration_ms`, `weight_grams`).

## 2. Primary keys

- Every table has a primary key. (critical) `[auto: no-primary-key]`
- Default: surrogate `id BIGINT` identity (PostgreSQL `GENERATED ALWAYS AS IDENTITY`, MySQL `BIGINT UNSIGNED AUTO_INCREMENT`).
- Never 32-bit auto-increment on tables that can grow: `INT` ends at 2,147,483,647 and the fix is a full table rewrite under load. (warning), (critical) for event/log/order/message tables. `[auto: int-primary-key]`
- Use **UUIDv7** (time-ordered) instead when ids are generated outside the DB, exposed publicly, merged across shards/regions, or created offline. Avoid random UUIDv4 as a clustered PK on big MySQL/InnoDB tables — random inserts fragment the B-tree. Store UUIDs as `uuid` (PG) or `BINARY(16)` (MySQL), not `CHAR(36)`.
- Don't expose sequential ids in public URLs if enumeration matters; add a separate `public_id` (UUIDv7 / short random) with a unique index.
- Junction tables: composite PK on the two FKs `(a_id, b_id)` plus an index on `(b_id)` for the reverse lookup. Add a surrogate `id` only if the relation has its own identity (gets referenced, edited, or has history).
- Natural keys (email, sku, code) get a **unique constraint**, not the PK — natural keys change.

## 3. Data types

- Money: `DECIMAL(19,4)` / `NUMERIC(19,4)`, or `BIGINT` minor units (cents) with a `currency CHAR(3)` (ISO 4217) column alongside. Never `FLOAT`/`DOUBLE`/`REAL`. (critical) `[auto: float-money]`
- Dates/times: real temporal types, never strings. (critical) `[auto: date-as-string]`
  - PostgreSQL: `TIMESTAMPTZ` for instants, `DATE` for calendar dates.
  - MySQL: `DATETIME(3)` storing UTC. `TIMESTAMP` overflows on 2038-01-19. (warning) `[auto: timestamp-type]`
  - Store instants in UTC; keep the user's IANA time zone (`Asia/Manila`) in a separate column when local time matters (scheduling, billing days).
- Booleans: `BOOLEAN` (MySQL `TINYINT(1)`), `NOT NULL DEFAULT false`. Not `'Y'/'N'` strings.
- Strings: `VARCHAR(n)` with a deliberate `n` for bounded values; `TEXT` for free text. Use `utf8mb4` on MySQL (plain `utf8` cannot store emoji and some scripts).
- Fixed codes: `CHAR(2)` country (ISO 3166-1), `CHAR(3)` currency, `VARCHAR(35)` language tags.
- Identifiers that reference other rows use **exactly** the same type, length and signedness as the referenced key. (critical) `[auto: fk-type-mismatch]`
- JSON (`JSONB` in PG, `JSON` in MySQL) only for genuinely schemaless, rarely-filtered data (provider payloads, settings blobs). If you filter, join, sort or enforce rules on a field, it is a column. (warning)
- Enumerations: `CHECK (status IN (...))` or `ENUM` only for small sets that are fixed by code. Sets that business users extend → lookup table + FK. (suggestion) `[auto: enum-type]`
- Files/blobs: store in object storage; keep `storage_key`, `content_type`, `byte_size`, `checksum` in the DB.
- IPs: `INET` (PG) / `VARBINARY(16)` (MySQL). Emails: `VARCHAR(320)`, compared case-insensitively (`CITEXT` or a lowercased unique index).
- UUIDs use the native type: `uuid` in PostgreSQL, `BINARY(16)` with `UUID_TO_BIN()` in MySQL; `CHAR(36)` is twice the size and slows every index. (warning on PostgreSQL, suggestion on MySQL) `[auto: uuid-as-text]`
- Yes/no flags are `BOOLEAN NOT NULL DEFAULT false`, never `'Y'`/`'yes'`/`'1'` text. (warning) `[auto: boolean-as-text]`
- MySQL text is `utf8mb4`. `utf8` (utf8mb3) cannot hold emoji or some Asian characters: inserts fail or are cut off. (critical) `[auto: utf8-not-utf8mb4]`
- MySQL tables use InnoDB. MyISAM has no transactions, foreign keys or crash recovery. (warning) `[auto: myisam-engine]`
- Store a currency (`CHAR(3)`, ISO 4217) next to amounts, or on the parent row they belong to. (suggestion) `[auto: money-no-currency]`

## 4. Nullability, defaults and constraints

- `NOT NULL` by default; nullable only when "unknown/not applicable" is a real state. Every nullable column must have a reason.
- Defaults for flags, counters and `created_at`.
- Enforce rules in the database, not only in app code: `UNIQUE`, `CHECK (qty > 0)`, `CHECK (ends_at > starts_at)`. Many apps write to one DB over time (jobs, scripts, admin tools, a second service); only DB constraints protect all of them.
- Natural keys that must be unique get a unique constraint (email, username, slug, sku, external provider ids). (warning) `[auto: likely-unique]`
- Soft-delete + unique: use a partial unique index (`WHERE deleted_at IS NULL`, PG) or include `deleted_at`/a tombstone in the key (MySQL).

## 5. Relationships and referential integrity

- Every reference is a declared `FOREIGN KEY`. A `*_id` column without one becomes orphaned rows. (warning) `[auto: implicit-relation]` Exception: ids of external systems (name them `stripe_customer_id`, `external_id`) and cross-database/service references — document them.
- FK targets must exist and point at a PK or unique key. (critical) `[auto: fk-missing-table, fk-missing-column]`
- Explicit `ON DELETE` on every FK, chosen from the domain brief: (suggestion) `[auto: fk-no-on-delete]`
  - `CASCADE` — child has no meaning without parent (order_items → orders).
  - `RESTRICT` / `NO ACTION` — child is a record of fact (payments, invoices, audit). **Never cascade-delete financial, legal or audit history.** (critical)
  - `SET NULL` — optional association (orders.coupon_id).
- M:N always via a junction table. Never comma lists, arrays or JSON arrays of ids. (warning) `[auto: multi-value-column]`
- 1:1: FK column with a `UNIQUE` constraint (or shared PK). Prefer it only for splitting optional/rarely-read/sensitive data off a wide table.
- Polymorphic associations (`commentable_type` + `commentable_id`) cannot have FKs. Prefer one nullable FK per target with a `CHECK` that exactly one is set, or a separate junction per target. (warning)
- Self-references (trees): `parent_id` FK to the same table. For deep/large hierarchies add a materialized path or closure table so subtree reads don't need recursion everywhere.
- `ON DELETE SET NULL` only on nullable columns; on `NOT NULL` it makes the parent delete fail. (critical) `[auto: set-null-not-null]`
- Payments, invoices, transactions, orders, refunds and audit logs never `ON DELETE CASCADE`: use `RESTRICT` and soft-delete or anonymise the parent. (warning) `[auto: cascade-history]`

## 6. Normalization

- Design to **3NF** by default: every non-key column depends on the key, the whole key, and nothing but the key.
- One fact in one place. Repeated groups (`phone1`, `phone2`, `phone3`) → child table. (warning)
- Denormalize only on purpose, for a measured read path, and record: the source of truth, how the copy stays in sync (trigger, job, event), and what happens when it drifts.
- **Snapshots are not denormalization.** Values that must not change when the source changes are copied on purpose: `order_items.unit_price`, invoice addresses, tax rate at time of sale. Missing snapshots = historical records silently rewritten. (critical)
- Wide tables (50+ columns) usually hide several entities or optional groups. (warning) `[auto: wide-table]`

## 7. Indexing

- Every FK column is the leading column of some index (PK, unique or plain). PostgreSQL and SQLite do not create these automatically; without them joins and parent deletes scan the child table. (warning) `[auto: fk-not-indexed]`
- Index for the queries in the domain brief, not "every column". Each index costs every write.
- Composite index column order: equality filters first, then range/sort columns. `(tenant_id, status, created_at)` serves `WHERE tenant_id=? AND status=? ORDER BY created_at`.
- No duplicate or left-prefix-redundant indexes (`(a)` is redundant with `(a, b)`). (suggestion) `[auto: duplicate-index]`
- Partial/filtered indexes for hot subsets (`WHERE deleted_at IS NULL`, `WHERE status = 'pending'`).
- Large text search → full-text index or a search engine, not `LIKE '%x%'`.
- On live big tables create indexes online (`CREATE INDEX CONCURRENTLY` in PG; `ALGORITHM=INPLACE, LOCK=NONE` / online DDL tools in MySQL).
- An index that is the first columns of a longer one is redundant. (suggestion) `[auto: redundant-index]`. More than ~10 indexes on one table needs a reason. (suggestion) `[auto: too-many-indexes]`

## 8. Audit, history and deletion

- `created_at` and `updated_at` (`NOT NULL`, UTC) on every entity table; optional on pure junction tables. (suggestion) `[auto: no-audit-timestamps]`
- `created_by` / `updated_by` FKs where accountability matters.
- Decide per table: hard delete, soft delete (`deleted_at`), or archive table. Soft delete needs every query and unique constraint to respect it — use it only where restore/audit is a real requirement.
- History that matters (prices, statuses, permissions) → append-only history/event table, or temporal/versioned rows (`valid_from`, `valid_to`). Overwriting in place loses it forever.
- Optimistic concurrency for records edited by multiple users: `version INT NOT NULL DEFAULT 0`.
- With soft deletes, unique indexes ignore deleted rows: `CREATE UNIQUE INDEX ... WHERE deleted_at IS NULL` (PostgreSQL), or include the delete marker. Otherwise a deleted email or slug can never be used again. (warning) `[auto: soft-delete-unique]`

## 9. Scale and future-proofing

- **Keys**: 64-bit or UUIDv7 everywhere growth is possible (§2).
- **Multi-tenancy**: choose once, early — shared tables with `tenant_id`, schema-per-tenant, or database-per-tenant. With shared tables: `tenant_id NOT NULL` on every tenant-owned table, first column in composite indexes and unique keys (`UNIQUE (tenant_id, email)`), FKs that include `tenant_id` where cross-tenant links must be impossible, and row-level security where the engine supports it. A missing `tenant_id` is a data leak. (critical)
- **Growth tables** (events, logs, messages, notifications, audit, metrics): plan retention and partitioning up front — range partition by time (`PARTITION BY RANGE (created_at)`), drop old partitions instead of mass `DELETE`. Unbounded growth with no plan (warning).
- **Hot rows**: avoid single counter rows updated on every request (`stats.total_views`); use append + aggregate, sharded counters, or a cache.
- **Sharding readiness**: keep the shard key (usually `tenant_id` or `user_id`) on child tables so related rows can live together; avoid cross-tenant joins in core paths.
- **Read/write split**: anything read-after-write critical must be readable from the primary; design reports to tolerate replica lag.
- **Large values**: keep big TEXT/JSON/blobs out of hot tables (side table or object storage) so hot rows stay small.
- **Internationalization**: Unicode everywhere; translatable content in `<entity>_translations (entity_id, locale, ...)`.
- **Configurable vocabularies** (statuses, categories, types business users add) are lookup tables, not code enums.
- In multi-tenant tables, values people choose (email, slug, code, name) are unique per tenant: `UNIQUE (tenant_id, slug)`. (warning) `[auto: tenant-unique-scope]`

## 10. Migrations and change safety

- Every change is a versioned migration in source control. No manual prod DDL.
- **Expand → migrate → contract** for live systems:
  1. Expand: add new nullable column/table/index (online). Deploy code that writes both.
  2. Migrate: backfill in batches (e.g. 1–10k rows per transaction), throttled.
  3. Contract: switch reads, add `NOT NULL`/constraints (PG: `NOT VALID` then `VALIDATE CONSTRAINT`), then drop the old column in a later release.
- Never in one step on a live table: rename a column, change a type, add `NOT NULL` without a default, drop a column still read by deployed code. (critical)
- Every migration has a rollback plan (a down migration or a documented forward fix).
- Avoid long locks: no table-rewriting `ALTER` on big tables during traffic; use online schema change tools (`gh-ost`, `pt-online-schema-change`) on MySQL.

## 11. Security and privacy

- Passwords: only slow salted hashes (argon2id, bcrypt) in a `password_hash` column. Plaintext or reversible encryption (critical).
- Tokens/API keys: store a hash, never the raw token. (critical)
- PII (names, emails, phones, addresses, government ids, health, financial): list it, keep it in as few tables as possible, encrypt highly sensitive fields at rest, plan erasure (GDPR/Data Privacy Act right to be forgotten) without breaking FKs — e.g. anonymize in place.
- Don't log PII or secrets into audit/event JSON blobs.
- Least privilege: the app's DB user cannot `DROP`/`ALTER`; migrations run with a separate role.
- Never store card numbers or CVV/CVC: keep the payment provider token and the last 4 digits. (critical) `[auto: card-data-stored]`
- Passwords are stored only as a bcrypt/argon2 hash in `password_hash VARCHAR(255)`; a `password` column shorter than 60 means plain text. (critical) `[auto: password-too-short]`
- API keys and access/refresh tokens are stored hashed (SHA-256), and keys the app must read back are encrypted. (warning) `[auto: secret-in-column]`

## 12. Documentation

- Comment every non-obvious table and column in the DDL (`COMMENT ON` / `COMMENT '...'`): units, allowed values, source of truth, why it is nullable.
- Keep the ER view current: regenerate it with the Eskima viewer after each migration.

## 13. Query performance (used by `/eskima-optimize`)

Find the app's hot paths first (list and search endpoints, dashboards, reports, jobs), then check each one:

- **Index the real query.** Every WHERE, JOIN and ORDER BY on a big table is served by an index. Column order: equality filters first, then the range or sort column. `WHERE org_id = ? AND status = ? ORDER BY created_at DESC` needs `(org_id, status, created_at)`.
- **Covering indexes** for very hot reads: add the selected columns (`INCLUDE (...)` in PostgreSQL) so the table is not read at all.
- **Partial indexes** for hot subsets: `WHERE deleted_at IS NULL`, `WHERE status = 'pending'`.
- **No N+1.** A query inside a loop over rows becomes one query with a join or an `IN (...)`: eager loading (`include`, `with`, `joinedload`, `select_related`, `prefetch_related`).
- **No `SELECT *`** on wide tables or tables with large text/JSON columns in lists: select the columns the screen shows.
- **Every list has a `LIMIT`.** Deep `OFFSET` pagination reads and throws away every skipped row: use keyset pagination (`WHERE (created_at, id) < (?, ?) ORDER BY created_at DESC, id DESC LIMIT 50`).
- **Keep indexed columns bare.** `WHERE lower(email) = ?`, `WHERE DATE(created_at) = ?` or a type cast skip the index: use an expression index or a range (`created_at >= ? AND created_at < ?`).
- **No leading wildcard.** `LIKE '%term%'` scans the table: full-text search (`tsvector` + GIN, MySQL FULLTEXT) or trigram indexes (`pg_trgm`).
- **Do not count the whole table** for page numbers or badges: cache the count, keep a counter column, or show "more".
- **Batch writes.** Insert and update in batches, not one statement per row; keep transactions short.
- **Heavy reports** read from a summary table, a materialized view refreshed on a schedule, or a read replica, not the live tables on every page load.
- **Time-series tables** that grow without end (events, logs, metrics) are partitioned by time and old partitions are dropped or archived.
- **Measure, do not guess.** Confirm with `EXPLAIN (ANALYZE, BUFFERS)` (PostgreSQL) or `EXPLAIN ANALYZE` (MySQL) on production-sized data, and with `pg_stat_statements` or the slow query log. Look for sequential scans on big tables, estimated rows far from actual rows, and sorts or hashes spilling to disk.

---

## Review checklist (judgment pass)

Walk this list against the schema **and** the domain brief:

1. Does every entity in the brief exist, with the right cardinality and ownership?
2. Every table: PK? 64-bit or UUIDv7 if it grows? timestamps?
3. Every reference: declared FK, same type, indexed, deliberate `ON DELETE`? Any cascade that can erase financial/legal/audit rows?
4. Money, time, booleans, codes in the right types?
5. Natural keys unique (tenant-scoped where needed)? Soft delete compatible with uniques?
6. Lists in columns, repeated groups, polymorphic links, JSON that gets filtered?
7. Snapshot values present where history must not change?
8. Indexes match the real queries; no duplicates; hot subsets partial-indexed?
9. Multi-tenancy enforced on every tenant-owned table?
10. Growth tables have retention/partitioning; no hot counter rows?
11. PII listed; secrets hashed; erasure possible?
12. Changes to a live DB written as expand → migrate → contract?
