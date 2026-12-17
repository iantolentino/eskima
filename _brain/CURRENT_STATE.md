# Current State

> Compact active state only. Every important fact names its source.

## Current objective

Eskima: a Claude skill that designs and audits database schemas, plus a static viewer that shows the schema (diagram, tree, spreadsheet) and turns selected, confirmed fixes into SQL.

## Active work

- Feature/project: Eskima viewer v2 (web-app-design UI, fix engine)
- Implementation state: verified, pushed to https://github.com/iantolentino/eskima `main`
- Relevant files/modules: `viewer/eskima.js`, `viewer/index.html`, `SKILL.md`, `references/standards.md`, `test.js`

## Important facts

- Product and owner rules (no emojis, design system, brain): `memory/app_context.md`
- How the parts fit and the contracts to keep: `architecture/ARCHITECTURE.md`
- Settled decisions: `decisions/decision_log.md`
- Tests: `node test.js` from the repo root. Design check: `node <web-app-design>/scripts/check.mjs viewer/index.html`
- Local preview: http://localhost/persona-projects/eskima/viewer/index.html (XAMPP)

## Blockers and bugs

- None known.

## Immediate next action

Wait for owner feedback on the new viewer. Candidate next steps are in `sessions/LATEST_HANDOFF.md`.

## Last significant decision

Fixer patches the original SQL by offset instead of regenerating DDL. Source: `decisions/decision_log.md`.

Last updated: 2026-12-17
