---
name: eskima
description: Design, audit and visualize relational database schemas for real applications. Use when the user asks to create, design, generate, review, audit, fix, normalize, scale or document a database schema, tables, ERD, data model, migrations or DDL (MySQL, PostgreSQL, SQLite, Prisma, Laravel, Django, TypeORM, Sequelize), or wants to see a schema as a flowchart, tree, ER diagram or spreadsheet.
---

# Eskima — schema design, audit and visualization

Eskima has three parts, all in this skill folder:

| Path | What it is |
|---|---|
| `references/standards.md` | The rulebook. Every design and review decision follows it. Read it before step 2. |
| `viewer/eskima.js` | `--order` lists tables parents-first (seed/create order) with links to defer in cycles; `--mermaid` prints an ER diagram. Parser, automated auditor, rule catalog (`RULES`) and fixer (`improve`). CLI: `node viewer/eskima.js <schema.sql\|.json> [--json]` audits (exit 1 on critical findings); add `--fix[=all\|rule,rule] [--dialect=postgres\|mysql\|sqlite] [--out=dir]` to write `<name>.migration.sql` and `<name>.improved.sql`. |
| `viewer/index.html` | Viewer site: upload, overview, diagram (detailed or simple flowchart), tree, spreadsheet, issues, improved schema, raw schema, how it works. Built on the web-app-design system (`tokens.css`, `components.css`). Opens straight from disk; drag a schema onto it. |

Paths below are relative to this skill's folder. Always run the CLI with the absolute path to it.

Slash commands (Claude Code plugin): `/eskima-audit` checks a schema on its own and offers fixes; `/eskima-review` reads the app first and reviews the schema against it; `/eskima-optimize` reads the app's queries and makes them faster (standards section 13). `/eskima-design` designs a new schema from the app or a description; `/eskima-migrate` plans a safe change to a live database (standards section 10); `/eskima-seed` writes realistic test data in insert order; `/eskima-docs` writes an ER diagram and data dictionary. All follow the workflow below. Other agents (Codex, Cursor, Copilot, Gemini CLI) run the same workflow when asked in words, for example "audit my schema with Eskima".

## Workflow

Never write a schema before step 1 is done. A schema built from a guess at the app is the most expensive bug there is.

### 1. Understand the app first

Read the project before designing anything. Look for, in this order:

1. README, docs, product specs, PRDs, tickets the user points to.
2. Existing data layer: migrations, `schema.sql`, ORM models/entities (`models/`, `entities/`, `prisma/schema.prisma`, `database/migrations/`, `*.entity.ts`, `models.py`), seeders/fixtures.
3. Behaviour: routes/controllers/API handlers, forms and validation rules, background jobs, reports and exports. These show what is read together, filtered, sorted and aggregated — the real access patterns.
4. Config: DB engine and version, multi-tenancy, auth provider, queues, caches.

Then write a short **domain brief** and show it to the user:

- **Entities** and what each one represents in the business (one line each).
- **Relationships** with cardinality (1:1, 1:N, M:N) and ownership (what happens to children when a parent is deleted).
- **Lifecycles**: statuses and state transitions, soft delete or hard delete, what must be kept for audit/legal.
- **Access patterns**: top queries, filters, sorts, lookups by natural key.
- **Scale**: expected row counts and growth per table (order of magnitude), hot write tables, retention.
- **Cross-cutting**: multi-tenancy model, time zones, currencies, i18n, PII/compliance.
- **Engine**: the target database (from the project; ask only if there is no signal).

If something that changes the shape of the schema is unknown (tenancy model, M:N vs 1:N, delete semantics, engine), ask the user — at most a few focused questions. For everything else, pick the standard default from `references/standards.md` and state it as an assumption.

### 2. Design the schema

Follow `references/standards.md` exactly. Produce:

- `schema.sql` — complete DDL in the target dialect: tables, PKs, FKs with explicit `ON DELETE`, `NOT NULL`, `UNIQUE`, `CHECK`, indexes for every FK and every known access pattern, comments on non-obvious columns.
- Migrations in the project's own framework, if it has one (Laravel, Prisma, Django, Rails, Knex, Flyway…), matching its conventions.
- A **design notes** section in your reply: each non-obvious decision and the standard it follows, plus the assumptions from step 1.

For an existing app, design changes as **expand → migrate → contract** migrations (see standards §10) — never a destructive rewrite of a live schema.

### 3. Audit / review

Run this for any schema you produce and for any schema the user gives you.

1. **Automated pass.** Get the schema as SQL DDL or Eskima JSON. If it lives in an ORM format (Prisma, Laravel, Django, TypeORM…), write the equivalent DDL to a temp file first. Then run:
   ```
   node <skill-dir>/viewer/eskima.js <file>
   ```
   The dialect (postgres, mysql, sqlite) is detected from the file; pass `--dialect` if it guesses wrong. SQL Server DDL is not parsed: convert it to PostgreSQL-style DDL first. It catches mechanical problems: missing PKs, FK type mismatches, missing/unknown FK targets, unindexed FKs, money in floats, dates in strings, implicit relations, list-in-a-column, int keys that overflow, reserved words, and more.
2. **Judgment pass.** Go through every section of `references/standards.md` against the schema *and the domain brief*. The tool cannot see these: wrong cardinality, missing entities, denormalization without a reason, tenancy leaks, indexes that don't match real queries, delete semantics that lose data, hot rows, unbounded growth with no retention/partitioning plan, PII exposure.
3. **Report** using exactly this format, most severe first:

   ```
   ## Schema audit — <n> critical · <n> warning · <n> suggestion

   ### Critical — will cause data loss, corruption, outages or blocked growth
   1. **<table.column>** — <problem>.
      Why it breaks later: <the concrete future failure, with the scale/when if known>.
      Fix: <SQL migration or exact change>.

   ### Warning — will hurt performance, integrity or maintainability as it grows
   ...

   ### Suggestion — best practice, low risk
   ...

   ### What is already good
   <short list, so the user knows what to keep>
   ```

   Only call something critical if it really is (see severity table in standards). Every finding needs a concrete fix; for live schemas give a safe migration path, not just the end state.
4. **Apply fixes only after the user chooses.** Ask which to apply (all automatic, some rules, none). Then run `node <skill-dir>/viewer/eskima.js <file> --fix=<choice> --dialect=<dialect>`: it writes a migration script for the existing database and the original file with the fixes applied (comments and constraints kept). Fixes that need a decision are written by hand, as migrations in the project's own framework. Never run SQL against a database.

### 4. Visualize and apply fixes

Tell the user to open `<skill-dir>/viewer/index.html` (double-click works; the diagram and icons load from a CDN, so they need internet) and upload the schema on the Upload page. Point them at the page that fits:

- **Overview**: health check, what to fix first, most connected tables. Start here.
- **Diagram**: Detailed (tables with columns and link types) or Simple (boxes and arrows). Centre on one table for big systems.
- **Tree**: a branching tree from the schema or one table: columns, parent tables, child tables, issues. Best for huge schemas.
- **Spreadsheet**: one sheet per table, each row one column (type, required, key, link, issues); download for Excel.
- **Issues**: findings grouped by level. Tick the automatic fixes to apply.
- **Improved schema**: confirm the ticked fixes to get a migration script for the existing database and the full schema with the fixes applied (the original file, patched, comments and constraints kept).
- **Raw schema**: the source text, editable.
- **How it works**: how the checks and levels work, and every rule with its automatic fix.

The automatic fixes cover the mechanical rules only. Fixes that need a decision (delete behaviour, splitting lists into junction tables, renames) come from your judgment pass in step 3.

## Rules

- Understanding before DDL. Always.
- Standards file over habit. If you deviate from it, say which rule and why.
- Never drop, rename or retype a column in a live schema in one step. Expand/contract.
- Don't invent volumes or requirements; mark guesses as assumptions.
- Keep the user's dialect and framework conventions.
