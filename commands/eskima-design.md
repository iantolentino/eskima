---
description: Design the database for this app (or from a description) - reads the app first, writes schema.sql and migrations in your framework's style, then audits them
argument-hint: "[what to build, e.g. 'a booking system for clinics'] [postgres|mysql|sqlite]"
---

Design a database schema with the Eskima skill. Never write a table before the app is understood: a schema built from a guess is the most expensive bug there is.

Arguments: $ARGUMENTS

1. **Load the `eskima` skill.** Paths below are relative to its folder (`<skill>`). Read `<skill>/references/standards.md` before designing.
2. **Understand the app first** (SKILL.md step 1). If there is code, read the README, models, routes, forms and jobs. If there is only a description (the arguments), ask at most three questions about what changes the schema's shape: who the users and tenants are, the main things stored and how they relate, and the expected size. Write the domain brief: entities, relationships with cardinality and ownership, lifecycles, top access patterns, expected scale, tenancy, PII, engine.
3. **Design** (SKILL.md step 2), following the standards: surrogate `BIGINT` identity keys (or UUIDv7 when ids are public or generated outside the database), correct types (money as `DECIMAL`, times as `TIMESTAMPTZ` / `DATETIME`, flags as `BOOLEAN`), `NOT NULL` by default, foreign keys with a chosen `ON DELETE`, indexes for the brief's access patterns, `created_at` / `updated_at`, soft delete only where the brief needs it, tenant id on every tenant-owned table.
4. **Write the files** in the project's own style: `schema.sql`, plus migrations for the framework in use (Laravel, Django, Prisma, Rails, TypeORM, Sequelize, Alembic...). Comment every non-obvious table and column.
5. **Check your own work.** Run `node <skill>/viewer/eskima.js schema.sql`. Fix every critical and warning finding, or say in one line why it is intended. Run `--order` to confirm the tables can be created and seeded in order.
6. **Show the result**: the brief, a table list with one line each, `node <skill>/viewer/eskima.js schema.sql --mermaid` as the ER diagram, the decisions you made and why (keys, delete rules, tenancy), and what to revisit as the app grows.
7. Never run SQL against a database. End with one line: `/eskima-seed` fills it with test data, and the online tool shows it as a diagram.
