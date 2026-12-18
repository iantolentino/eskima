---
description: Document the database - an ER diagram plus a data dictionary (every table and column, what it means, who writes it) for the README or onboarding
argument-hint: "[schema file or folder] [output file, default docs/database.md]"
---

Write the database documentation for this project with the Eskima skill: what a new developer needs to understand the data without reading every migration.

Arguments: $ARGUMENTS

1. **Load the `eskima` skill.** Paths below are relative to its folder (`<skill>`).
2. **Get the schema** as SQL DDL (convert ORM models or migrations to a temporary `.sql` file if needed).
3. **Diagram.** Run `node <skill>/viewer/eskima.js <file> --mermaid` and include the output in a ```` ```mermaid ```` block; GitHub, GitLab and most docs tools draw it. For more than about 25 tables, add one diagram per area (billing, catalog, users) as well as the full one.
4. **Read the app** to learn what the data means: where each table is written (endpoints, jobs, imports), who reads it, the allowed values of status and type columns, units (cents or currency units, seconds or milliseconds), time zones, and which columns hold personal data.
5. **Write the data dictionary**, one section per table: what one row is, in one sentence; its columns in a table (name, type, required, meaning, allowed values or unit, personal data yes/no); its keys and links (what deleting a parent does); and where in the code it is written. Group tables by area.
6. **Add the facts people ask about**: the insert order from `--order`, how soft delete works, how tenants are separated, retention and deletion of personal data, and the known issues from `node <skill>/viewer/eskima.js <file>` (criticals and warnings only), each with its rule name.
7. Write it to the output file (default `docs/database.md`) and link it from the README. Where the code and the schema disagree, say so instead of guessing. Do not change the schema in this command.
