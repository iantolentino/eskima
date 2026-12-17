# Eskima

A Claude skill that **understands your app first**, then designs, audits and visualizes its database schema using strict standards meant for large, long-lived systems.

- **Skill** (`SKILL.md`): reads your codebase → domain brief → schema DDL + migrations → audit report (critical / warning / suggestion, each with a fix).
- **Standards** (`references/standards.md`): naming, keys, types, constraints, relationships, normalization, indexing, scale, migrations, security.
- **Auditor** (`viewer/eskima.js`): parses SQL DDL (MySQL, PostgreSQL, SQLite, SQL Server) or Eskima JSON and flags mechanical problems. Works in Node and the browser.
- **Viewer** (`viewer/index.html`): upload or paste a schema and get an **overview** health check, a **diagram** (detailed ER or simple flowchart), a **tree**, a **spreadsheet** (CSV for Excel), an **issues** list where you tick fixes, an **improved schema** page that turns the confirmed fixes into a migration script and a patched schema, the **raw schema**, and a **how it works** page listing every rule. Light and dark themes, phone layout.

## Install the skill

```powershell
git clone https://github.com/iantolentino/eskima.git "$env:USERPROFILE\.claude\skills\eskima"
```

Then ask Claude things like *"design the database for this app"*, *"audit our schema"*, *"review this migration for problems at scale"*.

## Viewer

Open `viewer/index.html` (double-click is fine) and drop a `.sql` / `.json` file on it, or press **Try the sample**.
Diagrams load Mermaid from a CDN, so they need internet; everything else works offline.
Click any table (in the list or the diagram) to focus on it and its neighbours; drag to pan, Ctrl + scroll to zoom.

## CLI

```powershell
node viewer/eskima.js schema.sql          # human-readable audit, exit 1 if any critical
node viewer/eskima.js schema.sql --json   # parsed model + findings
```

## Test

```powershell
node test.js
```

## Project memory (AI Nexus)

`_brain/` holds the project's state, decisions and session handoffs so a new AI session can continue without re-reading everything. `CLAUDE.md` and `AGENTS.md` point coding agents to it. Start with `_brain/CURRENT_STATE.md` and `_brain/sessions/LATEST_HANDOFF.md`.
