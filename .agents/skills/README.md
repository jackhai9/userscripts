# userscripts Project Skills

This directory holds **repository-specific** Agent Skills for `userscripts` (read natively by Codex, Cursor, Gemini CLI, and OpenCode under `.agents/skills/`, and shared with Claude Code via per-skill symlinks under `.claude/skills/<name>`).

## 1. Repository-Specific Skills

| Skill | Purpose | When to invoke |
| :--- | :--- | :--- |
| [`verify`](./verify/SKILL.md) | End-to-end verification checklist under the `.nvmrc` Node runtime (`node 24.16.0`): required userscript builds, `node --check`, release contract inspection, `npm run lint:tests`, `npm run test:affected` / `npm test`, and `git diff --check`. | After any source, test, or build change, before claiming work ready or opening a PR. |
| [`userscript-review`](./userscript-review/SKILL.md) | Read-only review checklist focused on source vs. generated artifact parity, stale DOM/chart state, unsafe Binance dialog automation, and async race conditions. | When requesting or performing a read-only code review on userscript changes. |
| [`userscript-release`](./userscript-release/SKILL.md) | Stage-scoped release and publishing workflow (version bumps, shared-source rebuilds, release contract checks, PR flow, and optional Tampermonkey verification). | When preparing commits, PRs, or a userscript release. |

## 2. How Project Skills Pair with Global Skills

Global skills live in `~/.agents/skills/` and work across every repository. Claude Code exposes selected global skills through `~/.claude/skills/`. Codex built-in system skills are kept separately under `~/.codex/skills/.system/`:

| Skill | Scope | Core question it answers | When to invoke |
| :--- | :--- | :--- | :--- |
| **`/verify`** | Repo-local | Did this change break builds, tests, lint, or release contracts? | Before every commit / PR |
| **`/weekly-audit`** | Global | Is anything flaky, broken, stale, or drifting? (7-day CI & flaky tests, lint/doc drift, stale branches/worktrees) | Weekly or after releases (read-only report first) |
| **`/optimize`** | Global | It works, but why is it slow? (No args: read-only Top 3–5 bottleneck audit; with goal: baseline → profile → fix → `/verify` → re-measure) | When tests, builds, or Binance page renders feel slow |
| **`/handoff`** | Global | How do we hand off long session context cleanly to a fresh chat? | Before compacting or switching sessions |
