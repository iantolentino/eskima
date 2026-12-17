---
description: Full schema review against your app - reads the code first, then checks the schema fits how the app really works and will scale
argument-hint: "[schema file or folder] [focus, e.g. orders, multi-tenancy, performance]"
---

Review this project's database schema with the Eskima skill. Unlike `/eskima-audit`, this reads the application first, so it can catch problems a schema-only check cannot: missing entities, wrong relationships, indexes that do not match real queries, unsafe delete rules, tenancy leaks.

Arguments: $ARGUMENTS

1. **Load the `eskima` skill** and follow its workflow. Paths below are relative to its folder (`<skill>`).
2. **Understand the app first** (SKILL.md step 1). Read the README, the data layer (migrations, ORM models, `schema.sql`), then routes/controllers, forms and validation, jobs and reports. Write the short domain brief: entities, relationships with cardinality and ownership, lifecycles, top access patterns, expected scale, tenancy, PII, engine. If the arguments name a focus area, go deeper there.
3. **Confirm the brief** with the user only if something that changes the schema's shape is unknown (tenancy model, delete behaviour, one-to-many vs many-to-many, engine). Otherwise state your assumptions and continue.
4. **Automated pass.** Get the schema as SQL DDL (convert ORM or migration sources to a temporary `.sql` file if needed) and run `node <skill>/viewer/eskima.js <file>`.
5. **Judgment pass.** Walk every section and the review checklist of `<skill>/references/standards.md` against the schema and the brief. For each problem, name the code path or feature that proves it (for example "the orders list filters by status and created_at but there is no index for it").
6. **Report** in the audit format from `SKILL.md` step 3, adding a short "How the schema maps to the app" section before the findings, and marking each finding "automatic fix" or "fix by hand".
7. **Fixes.** Ask one question: which fixes to apply. On the answer:
   - automatic ones: `node <skill>/viewer/eskima.js <file> --fix=<rules> --dialect=<dialect>` to write the migration and improved schema;
   - the rest: write them as migrations in the project's own framework, using expand -> migrate -> contract for anything on a live table (standards section 10).
   Never edit existing migrations that have already run, and never run SQL against a database.
8. End with one line: they can open `<skill>/viewer/index.html` and upload the schema to see it as a diagram, a tree or a spreadsheet.
