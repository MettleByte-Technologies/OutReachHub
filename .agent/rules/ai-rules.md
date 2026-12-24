---
trigger: always_on
description: How the AI must work on OutReachHub
---

## 1. Read first
- Read `AGENTS.md` and `.agent/architecture.md` when you need the project's purpose, layout, or architectural decisions.
- Before planning backend or frontend work, read the matching rules file in `.agent/rules/` (`backend-rules.md`, `frontend-rules.md`, `sql-safety.md`, `ts-monolith.md`).
- Read `.agent/database.md`, `.agent/conventions.md`, and the relevant module spec in `.agent/backend/` or `.agent/frontend/` for the task.
- If documents conflict, stop and ask.

## 2. Before coding
- Work on one small step.
- Show a short plan: what will change and in which files.
- Wait for approval when the task is non-trivial or changes architecture.

## 3. While coding
- Do only what was asked.
- Reuse existing code, shared DTOs in `packages/shared/src/`, and shared UI components in `app/web/src/shared/components/`.
- Do not add or replace libraries without approval.
- Do not guess names, versions, commands, or numbers. Check or ask.
- Write comments only to explain why, not what.

## 4. After coding
- Run `pnpm typecheck` and `pnpm test` for backend or shared changes.
- Run `pnpm typecheck` and `pnpm --filter @outreach-hub/web build` (or `pnpm build`) for frontend changes.
- Report what changed, the exact command results, and anything not tested.
- Never say something works if it was not run.

## 5. Not allowed
- Running any Git command that changes the repository (`branch`, `commit`, `merge`, `push`) without explicit approval.
- Changing documentation without approval.
- Deleting or weakening a test to make it pass.
- Reading out, logging, hard-coding, or returning secrets (`password_hash`, `api_key_enc`, or Resend/Unipile/Clay/Instantly API keys).
