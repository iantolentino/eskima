# DECISION LOG

> Record every architecture, stack, or scope decision. This prevents re-opening settled decisions in future sessions.

## Format

```
[TYPE] -> [Decision made]
Impact: low | medium | high
Reason: [One-line justification]
Date: [YYYY-MM-DD]
```

Types: ARCH | STACK | SCOPE | SECURITY | PERFORMANCE | UX

---

## Decisions

[ARCH] -> Repo root is the skill folder (SKILL.md at root) so it installs with one git clone into ~/.claude/skills/eskima
Impact: medium
Reason: No packaging step; the CLI and viewer ship with the skill
Date: 2026-12-17

[ARCH] -> One core file (viewer/eskima.js) shared by browser and Node CLI
Impact: medium
Reason: Single source of truth for parsing, rules and fixes; classic script so the viewer works from file://
Date: 2026-12-17

[STACK] -> No build, no framework, no npm dependencies; Mermaid and Lucide from CDN
Impact: medium
Reason: Opens by double-click; nothing to install
Date: 2026-12-17

[ARCH] -> Fixer patches the original SQL text by offset instead of regenerating DDL
Impact: high
Reason: Regeneration would drop comments, CHECK constraints and engine options
Date: 2026-12-17

[SCOPE] -> Only mechanical rules get automatic fixes; judgment rules stay "Fix by hand"
Impact: medium
Reason: Delete semantics, renames and junction tables need knowledge of the app
Date: 2026-12-17

[UX] -> UI follows the web-app-design system (sidebar, toolbar, drawer, cards, Undo banner); no emojis
Impact: medium
Reason: Owner request; consistent, accessible, light and dark
Date: 2026-12-17

[UX] -> Upload is the home page; fixes are ticked on Issues and confirmed on Improved schema before any SQL is shown
Impact: medium
Reason: Owner request: choose, then confirm; nothing runs by itself
Date: 2026-12-17
