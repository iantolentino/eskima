# Session Handoff

## Objective

Keep improving Eskima (skill + viewer) from owner feedback.

## Completed

- Skill, standards, core library, viewer, tests (first two commits).
- Viewer rebuilt on web-app-design; Upload home page; How it works page; Raw schema; Issues with tickable automatic fixes; Improved schema page that confirms fixes and shows migration + patched schema + before/after counts.
- Fix engine `improve()` in `viewer/eskima.js`, covered by `test.js`.
- AI Nexus brain installed and filled for Eskima.

## Current State

All features verified in the browser (light, dark, 375px) and by `node test.js`.

## Decisions

- See `decisions/decision_log.md`. Key: patch source by offset; only mechanical rules auto-fix; no emojis.

## Blockers

- None.

## Relevant Files

- `viewer/eskima.js` (parser, RULES, audit, improve)
- `viewer/index.html` (VIEWS, AFTER, ACTIONS)
- `test.js`

## Next Action

Ask the owner what to improve next. Ideas not started: SQL Server-specific migration output, Prisma/Laravel input parsing in the viewer, guided fixes for "Fix by hand" rules (choose ON DELETE behaviour, generate a junction table).

## Warnings

- Do not regenerate DDL in `improve()`; it must keep patching the original text.
- Do not hard-code colours outside `initMermaid()`; use tokens.
- No emojis in UI or docs.

## Git Baseline

- Base commit: a9820ed6630c5a2a52000574d15b417111d38aeb
- Branch: main
- Working tree at handoff: clean
- Verification: node test.js passes; web-app-design check.mjs 0 FAIL / 1 WARN; browser check in light, dark and 375px
