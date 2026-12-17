# ❄ Eskima

A Claude skill that **understands your app first**, then designs, audits and visualizes its database schema using strict standards meant for large, long-lived systems.

- **Skill** (`SKILL.md`): reads your codebase → domain brief → schema DDL + migrations → audit report (critical / warning / suggestion, each with a fix).
- **Standards** (`references/standards.md`): naming, keys, types, constraints, relationships, normalization, indexing, scale, migrations, security.
- **Auditor** (`viewer/eskima.js`): parses SQL DDL (MySQL, PostgreSQL, SQLite, SQL Server) or Eskima JSON and flags mechanical problems. Works in Node and the browser.
- **Viewer** (`viewer/index.html`): upload a schema and see it as an **ER diagram**, **flowchart**, **tree**, **Excel view** (CSV export), **audit** list or **raw**.

## Install the skill

```powershell
git clone https://github.com/iantolentino/eskima.git "$env:USERPROFILE\.claude\skills\eskima"
```

Then ask Claude things like *"design the database for this app"*, *"audit our schema"*, *"review this migration for problems at scale"*.

## Viewer

Open `viewer/index.html` (double-click is fine) and drop a `.sql` / `.json` file on it, or press **Load sample**.
Diagrams load Mermaid from a CDN, so they need internet; Tree, Excel view and Audit work offline.
Schemas over 40 tables open focused on the most-connected table — pick any table on the left and change the depth.

## CLI

```powershell
node viewer/eskima.js schema.sql          # human-readable audit, exit 1 if any critical
node viewer/eskima.js schema.sql --json   # parsed model + findings
```

## Test

```powershell
node test.js
```
