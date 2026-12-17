# APP CONTEXT

## Project Name
Eskima

Repository: https://github.com/iantolentino/eskima (branch `main`)
Local path: `C:\xampp\htdocs\persona-projects\eskima` (served by XAMPP at http://localhost/persona-projects/eskima/viewer/)

## Project Type
Claude skill + static web tool (no backend, no build step).

## Domain
Relational database schema design, audit and visualization for large, long-lived systems.

## Target Users
Developers and teams designing or reviewing a database. They want to see the schema clearly (diagram, tree, spreadsheet), know which problems will hurt later, and get safe SQL to fix them.

## Core Workflow
1. Skill (in Claude): read the app first -> domain brief -> design `schema.sql` + migrations -> audit (CLI + judgment against `references/standards.md`) -> report Critical / Warning / Suggestion with fixes.
2. Viewer: Upload page (drop, choose or paste a schema) -> Overview -> Diagram / Tree / Spreadsheet to understand it -> Issues: tick automatic fixes -> Improved schema: confirm -> copy the migration script and the patched full schema.
3. "How it works" page explains the pipeline, how levels are decided, and every rule.

## Key Features
- [x] SQL DDL parser (MySQL, PostgreSQL, SQLite, SQL Server CREATE TABLE / CREATE INDEX / ALTER TABLE ADD) and Eskima JSON input
- [x] 19 audit rules with fixed severity (`RULES` in `viewer/eskima.js`)
- [x] Fixer: selected findings -> migration script (PostgreSQL or MySQL) + original file patched in place
- [x] Viewer pages: Upload, Overview, Diagram (Detailed ER / Simple flowchart), Tree, Spreadsheet (CSV), Issues, Improved schema, Raw schema, How it works, Settings
- [x] CLI: `node viewer/eskima.js schema.sql [--json]`, exit 1 on critical
- [x] Light / dark / system theme, phone layout

## Tech Stack
| Layer | Technology |
|---|---|
| Language | Plain JavaScript (browser + Node CommonJS), HTML, CSS |
| UI system | web-app-design skill (https://github.com/James-push/web-app-design): `viewer/tokens.css`, `viewer/components.css`, Lucide icons via CDN |
| Diagrams | Mermaid 11 via CDN (`erDiagram`, `flowchart`) |
| Database | None (runs on the user's schema text only; saved in localStorage) |
| Hosting | Static files; opens from disk or any static server |
| Tests | `node test.js` (assert-based) |

## User rules (from the owner)
- No emojis anywhere in the UI or docs.
- Use the web-app-design skill for UI work and the AI Nexus brain for continuity.
- Commit and push to the GitHub repo above.
