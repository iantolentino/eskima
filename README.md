# Eskima

Website and online tool: **https://eskima.vercel.app**

Eskima checks a database schema for the problems that cause lost data, wrong totals and slow systems later, and turns the fixes you choose into SQL.

You can use it in two ways:

| | Website | AI agent (Claude Code) | 
|---|---|---|
| For | Looking at a schema and fixing it yourself | Letting Claude review your project and write the fixes |
| How | Open a page, upload a `.sql` file | Type `/eskima-audit`, `/eskima-review` or `/eskima-optimize` |
| Gives you | Diagram, tree, spreadsheet, issue list, migration script | A written review, migration files, an improved schema |

Both use the same rules, so they always give the same results.

---

## Use the website

1. Open https://eskima.vercel.app/app/, or `skills/eskima/viewer/index.html` from this folder. Double-clicking the file works; no install or server is needed.
2. On the **Upload** page, drop a `.sql` or `.json` file, choose one, or paste the SQL, then press **Analyze schema**. It opens the Overview. **Clear** empties the box and forgets the loaded schema.
3. Look around, then fix:

| Page | What you do there |
|---|---|
| Overview | See the health check: how many problems, which to fix first |
| Diagram | See tables and how they link. **Detailed** shows columns, **Simple** shows boxes and arrows |
| Tree | Start from the schema or one table and open branches: columns, the tables it points to, the tables that point to it |
| Spreadsheet | One sheet per table: every column with its type, required or optional, keys, links and issues. Download for Excel |
| Issues | Read each problem and tick the ones Eskima can fix automatically |
| Improved schema | Confirm the ticked fixes. Copy or download the migration script and the fixed schema |
| Raw schema | See or edit the SQL you uploaded |
| How it works | How Eskima decides what is critical, and the full list of rules |

Works with MySQL / MariaDB, PostgreSQL and SQLite `CREATE TABLE` scripts and dumps (`mysqldump`, `pg_dump`). SQL Server scripts are not supported yet. The diagram and icons load from the internet; everything else works offline. Your schema stays in your browser.

### Try it with the example schemas

The `examples` folder has three schemas to upload, from small to large:

| File | Size | What it is | What Eskima finds |
|---|---|---|---|
| `examples/1-easy-blog.sql` | 4 tables, MySQL | A personal blog, written like a first project | 1 critical, 5 warnings: a date stored as text, IDs that will run out, a list of IDs in one column |
| `examples/2-mvp-shop.sql` | 8 tables, PostgreSQL | An online shop at launch | 4 critical, 10 warnings: money as a float, mismatched key types, a table with no primary key |
| `examples/3-scalable-saas.sql` | 49 tables, PostgreSQL | A multi-tenant platform built to grow | 1 critical, 2 warnings: a few small issues left in on purpose in an otherwise solid design |

---

## Use it with an AI agent

### Install

Download this project folder, open Claude Code in the folder that contains it, and type:

```
/plugin marketplace add ./eskima
/plugin install eskima@eskima
```

Or copy the files by hand (PowerShell, run from inside the `eskima` folder):

```powershell
Copy-Item -Recurse skills\eskima "$env:USERPROFILE\.claude\skills\eskima"
Copy-Item commands\*.md "$env:USERPROFILE\.claude\commands\"
```

### Other agents (Codex, Cursor, Copilot, Gemini CLI, Windsurf)

Eskima is a standard skill: a folder with a `SKILL.md`.

- Agents with skills support (for example Codex): copy `skills/eskima` into the agent's skills folder, e.g. `~/.codex/skills/eskima`.
- Any other agent: put the `eskima` folder in your project and add one line to `AGENTS.md`, `GEMINI.md` or `.github/copilot-instructions.md`:

  ```
  For database schema design or review, follow eskima/skills/eskima/SKILL.md.
  ```

Slash commands are a Claude Code feature. In other agents ask in words, for example "Audit my database schema with Eskima" or "Review this app's database with Eskima". The agent needs Node.js to run the automated pass.

### Commands (Claude Code)

| Type this | What Claude does |
|---|---|
| `/eskima-audit` | Finds the schema in your project (SQL, or Prisma, Laravel, Django and other migrations), checks it, reports Critical / Warning / Suggestion, then asks which fixes to apply |
| `/eskima-audit db/schema.sql --fix` | Same, for that file, and applies every automatic fix straight away |
| `/eskima-review` | Reads your app first (models, routes, queries), then checks that the schema fits how the app really works and will grow |
| `/eskima-review orders` | Same, looking deeper at one area |
| `/eskima-optimize` | Reads the queries your app really runs, finds what makes them slow (missing indexes, N+1 loops, deep pagination, full scans), and writes the index migrations and query fixes |
| "Design the database for this app" | Reads the app, writes a new `schema.sql` and migrations, then checks them |

Claude writes migration files for you to review. It never runs SQL against your database.

---

## Use it from the command line

Needs Node.js 18 or newer.

```powershell
node skills/eskima/viewer/eskima.js examples/2-mvp-shop.sql          # list the problems
node skills/eskima/viewer/eskima.js examples/2-mvp-shop.sql --fix    # apply all automatic fixes
node skills/eskima/viewer/eskima.js examples/2-mvp-shop.sql --fix=float-money,fk-not-indexed --dialect=mysql --out=fixes
```

`--fix` writes two files next to the schema (or in `--out`):

- `<name>.migration.sql`: the changes to run on a database that already has data
- `<name>.improved.sql`: your schema with the fixes applied, comments and constraints kept

The command exits with code 1 when critical problems remain, so it can block a build.

---

## How it decides what is critical

Every problem is found by a fixed rule, and every rule has a fixed level:

- **Critical**: can lose or corrupt data, or stop the system from growing. Fix before going live.
- **Warning**: will make the system slower or the data messier as it grows.
- **Suggestion**: good practice that is cheap now and harder later.

The full rule list, with why each one matters, is on the website's **How it works** page and in `skills/eskima/references/standards.md`.

---

## What is in this repository

```
examples/                three schemas to try: easy, MVP, scalable
skills/eskima/           the skill
  SKILL.md               instructions Claude follows
  references/            the schema standards
  viewer/                the website and the engine (eskima.js)
commands/                /eskima-audit, /eskima-review and /eskima-optimize
.claude-plugin/          plugin install files
site/                    landing page and docs (node site/build.mjs builds dist/ for Vercel)
test.js                  run with: node test.js
```
