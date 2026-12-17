---
description: Audit a database schema for problems that lose data or block growth, then offer the fixes as SQL
argument-hint: "[schema file or folder] [--fix | --fix=rule,rule] [--dialect=postgres|mysql|sqlite]"
---

Audit a database schema with the Eskima skill. This checks the schema on its own; use `/eskima-review` to check it against what the app actually does.

Arguments: $ARGUMENTS

1. **Load the `eskima` skill.** Paths below are relative to its folder (`<skill>`).
2. **Find the schema.** Use the file or folder in the arguments. With none, look in this project for `schema.sql`, other `.sql` dumps, a migrations folder, `prisma/schema.prisma`, or ORM models. If there are several candidates, ask which one in one question.
3. **Get SQL DDL.** If the source is Prisma, Laravel, Django, TypeORM, Rails, Sequelize, a migrations folder or SQL Server DDL (not parsed directly), write the equivalent `CREATE TABLE` script to a temporary file and say which dialect you used.
4. **Automated pass.** Run `node <skill>/viewer/eskima.js <file>` and read every finding.
5. **Judgment pass.** Go through `<skill>/references/standards.md` against the schema for what the tool cannot see (normalization, delete rules, snapshots of prices or addresses, tenancy columns, growth tables, PII, naming). Do not read application code for this command.
6. **Report** in the audit format from `SKILL.md` step 3: Critical, Warning, Suggestion, then what is already good. Mark each finding "automatic fix" or "fix by hand".
7. **Fixes.**
   - If the arguments contain `--fix`, the user has already chosen: run `node <skill>/viewer/eskima.js <file> --fix[=...] [--dialect=...]` with exactly what they passed.
   - Otherwise ask one question: apply all automatic fixes, only some (name the rules), or none. Run the `--fix` command only after they answer.
   - Show the migration script it wrote and where the improved schema file is. If the project has a migration framework, also add the fixes as a new migration in that framework's style.
   - Fixes marked "fix by hand" need the user's decision; give the exact change for each and apply it only when they confirm.
8. **Never run SQL against a database.** The user runs the migration after reviewing it.
9. End with one line: they can open `<skill>/viewer/index.html` and upload the schema to see it as a diagram, a tree or a spreadsheet and pick fixes there.
