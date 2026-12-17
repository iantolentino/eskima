---
description: Make the database faster - reads the app's real queries, finds what makes them slow, and writes the index migrations and query fixes
argument-hint: "[schema file or folder] [focus, e.g. orders list, dashboard, search, a slow endpoint]"
---

Optimize this project's database speed with the Eskima skill. This is about how the app **queries** the schema: indexes that match real queries, N+1 loops, unbounded lists, slow pagination, heavy reports. Correctness and design problems belong to `/eskima-review`.

Arguments: $ARGUMENTS

1. **Load the `eskima` skill.** Paths below are relative to its folder (`<skill>`). Read section 13 of `<skill>/references/standards.md` (query performance) before you start.
2. **Map the schema.** Get it as SQL DDL (convert ORM models or migrations to a temporary `.sql` file if needed) and run `node <skill>/viewer/eskima.js <file>`. Keep the index-related findings (`fk-not-indexed`, `redundant-index`, `duplicate-index`, `too-many-indexes`, `uuid-as-text`) for the report.
3. **Collect the real queries.** Read the data access code, not just the schema: ORM calls (`where`, `filter`, `order_by`, `include` / `with` / `joinedload`, `paginate`), raw SQL, repositories, list and search endpoints, dashboards, reports, background jobs and cron tasks. For each hot path write one line: the endpoint or job, the tables, the WHERE / JOIN / ORDER BY / GROUP BY columns, how many rows it can touch, and how often it runs. If the arguments name a focus, start there and go deep.
4. **Find what is slow.** Check every hot path against the section 13 checklist. Name the code that proves each problem (file and line), for example "`OrderController@index` filters by `status` and sorts by `created_at` with no index on (status, created_at)".
5. **Report** in this order, most expensive first:
   - **Indexes to add**: the exact `CREATE INDEX` with column order explained (equality columns first, then the range or sort column), and which queries it serves.
   - **Indexes to drop**: redundant, duplicate or unused ones, and what each costs on writes.
   - **Query fixes**: N+1 loops, `SELECT *` on wide tables, missing `LIMIT`, `OFFSET` pagination on big tables, functions on indexed columns, leading-wildcard `LIKE`, count-the-whole-table, each with the corrected code in the project's own language and ORM.
   - **Schema changes for speed** only when a query cannot be fixed otherwise: a counter or summary column, a materialized view or rollup table, partitioning by time. Say what keeps them correct.
   - **What to measure**: the `EXPLAIN` (PostgreSQL: `EXPLAIN (ANALYZE, BUFFERS)`; MySQL: `EXPLAIN ANALYZE`) for the top three queries, for the user to run on a copy of production data, and what to look for (sequential scans on big tables, rows estimated vs actual, sorts spilling to disk).
6. **Fixes.** Ask one question: which ones to apply. On the answer, write indexes as a new migration in the project's framework (PostgreSQL: `CREATE INDEX CONCURRENTLY`, outside a transaction; MySQL: `ALGORITHM=INPLACE, LOCK=NONE`), and edit the query code for the query fixes. Never edit migrations that already ran, and never run SQL against a database.
7. End with one line: re-run `/eskima-optimize` after the change ships, with the slow-query log or `pg_stat_statements` output, to confirm the gain.
