# Eskima

Design, audit and visualize database schemas built to last in large systems. Use it two ways:

- **As a website**: upload a schema, see it as a diagram, tree or spreadsheet, tick the fixes you want and get the SQL.
- **As an AI agent skill**: in Claude Code, `/eskima-audit` and `/eskima-review` check your project's schema and write the fixes, and the `eskima` skill designs new schemas after reading your app.

Both use the same engine (`skills/eskima/viewer/eskima.js`) and the same rules (`skills/eskima/references/standards.md`), so they always agree.

## 1. Use the website

Open `skills/eskima/viewer/index.html` in a browser (double-click is fine) and upload or paste a schema, or press **Try the sample**.

| Page | What it is for |
|---|---|
| Upload | Home page: drop, choose or paste a `.sql` or `.json` schema |
| Overview | Health check: counts, what to fix first, most connected tables |
| Diagram | Detailed (tables with columns) or Simple (boxes and arrows); centre on one table for big systems |
| Tree | Walk from a table to its parents and children |
| Spreadsheet | Every column as a row; download CSV for Excel |
| Issues | Findings by level; tick the automatic fixes |
| Improved schema | Confirm the ticked fixes: migration script + your file with the fixes applied |
| Raw schema | The source text, editable |
| How it works | How checks and levels work, and every rule |

The diagram and icons load from a CDN, so they need internet. Your schema never leaves the browser.

## 2. Use it as an AI agent skill (Claude Code)

Install as a plugin (gives the skill and the commands):

```
/plugin marketplace add iantolentino/eskima
/plugin install eskima@eskima
```

Or install by hand:

```powershell
git clone https://github.com/iantolentino/eskima.git "$env:TEMP\eskima"
Copy-Item -Recurse "$env:TEMP\eskima\skills\eskima" "$env:USERPROFILE\.claude\skills\eskima"
Copy-Item "$env:TEMP\eskima\commands\*.md" "$env:USERPROFILE\.claude\commands\"
```

| Command | What it does |
|---|---|
| `/eskima-audit [file] [--fix]` | Checks a schema on its own (SQL, Prisma, Laravel, Django… migrations), reports Critical / Warning / Suggestion, then applies the fixes you choose |
| `/eskima-review [file] [focus]` | Reads the app first (models, routes, queries), then reviews the schema against how the app really works and will scale |
| `/eskima` or plain requests | "Design the database for this app": understands the app, writes `schema.sql` and migrations, audits them |

The agent never runs SQL against a database; it writes migration files for you to review.

## Command line

```powershell
node skills/eskima/viewer/eskima.js schema.sql                    # audit, exit 1 if any critical
node skills/eskima/viewer/eskima.js schema.sql --json             # parsed model + findings
node skills/eskima/viewer/eskima.js schema.sql --fix              # all automatic fixes
node skills/eskima/viewer/eskima.js schema.sql --fix=float-money,fk-not-indexed --dialect=mysql --out=fixes
```

`--fix` writes `<name>.migration.sql` (for an existing database) and `<name>.improved.sql` (your file with the fixes applied).

## Layout

```
.claude-plugin/        plugin and marketplace manifests
commands/              /eskima-audit, /eskima-review
skills/eskima/         SKILL.md, references/standards.md, viewer/ (site + engine)
test.js                node test.js
```
