# Architecture

## System overview

| Part | File | Role |
|---|---|---|
| Skill instructions | `SKILL.md` | Workflow Claude follows: understand app -> design -> audit -> visualize/fix |
| Standards | `references/standards.md` | The rulebook for design and judgment review (12 sections + checklist) |
| Core library | `viewer/eskima.js` | `parse`, `audit`, `improve`, `dialectOf`, `RULES`. UMD-ish: `window.Eskima` in browser, `module.exports` + CLI in Node |
| Viewer | `viewer/index.html` | Single-page app, hash routing (`#/overview` ...), all pages in `VIEWS`, post-render hooks in `AFTER`, clicks via `data-act` -> `ACTIONS` |
| Design system | `viewer/tokens.css`, `viewer/components.css` | Copied unchanged from web-app-design; app-only CSS lives in the `<style>` block and uses tokens |
| Tests | `test.js` | Parser, audit rules, fixer round-trip |
| Project memory | `_brain/` | AI Nexus continuity (this folder) |

## Key contracts and constraints

- Parser keeps source offsets as non-enumerable props: `column.at = [start, end]` of the type, `table.open` (after `(`), `table.end` (end of last definition). Comments are blanked with spaces so offsets stay valid. JSON export does not include them.
  Source: `viewer/eskima.js` `parse`, `column`
- `improve()` never regenerates DDL: it patches the original text (type replacements, inserted columns) and appends new indexes / FKs under `-- Added by Eskima`. This keeps comments, CHECKs and table options. JSON input gets a migration only.
  Source: `viewer/eskima.js` `improve`
- Severity belongs to the rule, not the finding. Finding ids are `rule|table|column`; `auto: true` means `improve()` can fix it.
  Source: `RULES` and `audit()`
- Rules that need a human decision (on-delete behaviour, junction tables, renames, enums, duplicates, wide tables, naming) are never auto-fixed.
- Viewer is static: no server calls except CDNs (Mermaid, Lucide). Schema persists in localStorage keys `eskima.src`, `eskima.name`; theme in `app.theme`.
- Mermaid needs literal colours; they mirror tokens in `initMermaid()` (the only hard-coded colours).
