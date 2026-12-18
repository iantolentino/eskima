---
description: Plan a safe change to a live database - zero-downtime steps, batched backfills, lock-safe DDL for your engine, and a rollback plan
argument-hint: "<the change, e.g. 'split name into first_name and last_name' or 'orders.total to DECIMAL'> [postgres|mysql|sqlite]"
---

Plan a schema change on a database that is already in production, with the Eskima skill. The goal: the app keeps working during every step, no table is locked for long, and every step can be undone.

Arguments: $ARGUMENTS

1. **Load the `eskima` skill.** Paths below are relative to its folder (`<skill>`). Read sections 10 (migrations) and 13 (query performance) of `<skill>/references/standards.md`.
2. **Understand the change and its blast radius.** Find the schema and every place in the code that reads or writes the affected tables and columns (models, raw SQL, reports, jobs, other services, analytics). Ask for the table's row count and write rate if you cannot infer them; they decide how careful each step must be.
3. **Split it into expand -> migrate -> contract**, one deploy per phase:
   - **Expand**: add new columns, tables or indexes without breaking the current code. New columns are nullable or have a constant default. Indexes are built online (PostgreSQL `CREATE INDEX CONCURRENTLY`; MySQL `ALGORITHM=INPLACE, LOCK=NONE`). Constraints are added without a full check first (PostgreSQL `NOT VALID`, then `VALIDATE CONSTRAINT`).
   - **Migrate**: the code writes to both old and new places; existing rows are backfilled in batches (a few thousand rows per batch, by primary key range, with a pause between batches), never one `UPDATE` over the whole table.
   - **Contract**: once every reader uses the new shape and the data is verified, stop writing the old place, then drop it in a later release.
4. **Engine traps to check and name**: operations that rewrite the whole table (changing a column type, adding a column with a volatile default, MySQL `utf8mb4` conversion), long `ACCESS EXCLUSIVE` locks, lock queues behind a slow query (set `lock_timeout` / `lock_wait_timeout` and retry), replication lag during backfills, and SQLite's limited `ALTER TABLE` (rebuild the table instead).
5. **Write it**: one migration file per phase in the project's framework, the backfill as a resumable job or script, and the code changes for dual writes and the switch of reads. Give each phase its **rollback** and its **verification** query (for example, count rows where the new column is still empty).
6. **Report**: the phases in order with what ships in each, the risks named in step 4 with how they are avoided, how long the backfill will take at the given size, and what to watch while it runs.
7. Never run SQL against a database. Never edit migrations that already ran.
