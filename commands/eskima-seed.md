---
description: Generate realistic test data and factories that respect every key and constraint, in the right insert order
argument-hint: "[schema file] [size, e.g. small | 1000 users] [focus, e.g. 'a customer with overdue invoices']"
---

Create seed data for this project's database with the Eskima skill: realistic, consistent with every constraint, and loadable in one go.

Arguments: $ARGUMENTS

1. **Load the `eskima` skill.** Paths below are relative to its folder (`<skill>`).
2. **Read the schema and the insert order.** Get the schema as SQL DDL (convert ORM models or migrations to a temporary `.sql` file if needed), then run `node <skill>/viewer/eskima.js <file> --order`. It lists the tables parents first, and the links that form a cycle: insert those rows with the link empty, then fill it in with an `UPDATE` once both rows exist.
3. **Read the app** for what realistic means: enums and status values, validation rules, which states rows move through (draft -> paid -> refunded), which values must be unique, and per-tenant data. Seeds that the app's own validation would reject are useless.
4. **Decide the shape** from the arguments (default: small, a few rows per table, enough to click through every screen). Cover the cases that matter, not just the happy path: an empty account, a customer with many orders, a soft-deleted row, a row at each status, a long name, a non-ASCII name, a tenant that must not see another tenant's data.
5. **Write it the project's way**: seeders or factories in the framework in use (Laravel factories and seeders, Django fixtures or factory_boy, Prisma `seed.ts`, Rails `seeds.rb`, ...), or a plain `seed.sql` in the order from step 2. Use fixed ids or deterministic random seeds so runs are repeatable; generate money as exact decimals, times in UTC, and emails on a reserved domain (`example.com`).
6. **Check it.** Every foreign key points at a row that exists, every unique value is unique (per tenant where the index says so), every `NOT NULL` is filled, and the totals add up (order total = sum of its items).
7. Never use real personal data, and never run it against a production database. End with the command that loads it, for development only.
