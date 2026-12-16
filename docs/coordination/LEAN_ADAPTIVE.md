# Lean v3.5 — Adaptive execution supplement

Root AGENTS.md remains authoritative. Preserve the security, privacy, evidence, approval, repository and lifecycle rules in AGENT_PROTOCOL.md; this supplement refines execution only. It does not authorize implementation, publication, merge, changed permissions or provider access. Apply the adaptive profiles only after owner adoption.

## 1. Adaptive profiles

- Economy: Sol Medium, Standard. Default for routine CRUD, UI, documentation and bounded fixes.
- Precision: Astra 6.3 Medium, Standard. Use for complex domain engines, algorithms, invariants, concurrency or difficult diagnosis. Escalation to High requires owner approval and a concrete reason.
- Hybrid: owner-approved bounded Astra design/diagnosis followed by Sol implementation. Transfer a concise contract, relevant paths and acceptance criteria; never copy an entire conversation or duplicate audits. Use only if the handoff is expected to save work.
- One task, one fresh session, one writer, permanent isolated checkout. No automatic dispatch, model switching, paid fallback or quota evasion. Owner controls settings. Manual approval and existing sandbox boundaries remain in force; do not disable safety checks or broaden approvals to reduce friction.

## 2. Read and execute economically

- Start with AGENTS.md, CURRENT_STATE.md and the active task. Verify root, remote, expected branch/base/head and dirty status. Read only relevant contracts, implementation and tests; expand when required for correctness. On resume use the latest checkpoint and actual diff, not the entire historical conversation.
- Locate symbols with narrow searches. Batch related read-only inspections; do not dump complete repositories, large JSON/fixtures, binaries or full successful logs. Reuse already observed information. Keep ignored local logs and inspect exact failure ranges. Use pinned local references, read-only, only as needed; no new downloads without need and authority.
- Keep progress, plans, and handoff concise, without suppressing findings or required evidence. Do not delegate to subagents by default. Use an appropriate tool wait interval for long processes; avoid tight polling and duplicate status calls. Never kill a valid test merely to meet a token target.
- Before runtime verification, use the approved local preflight/validation scripts if available. Verify Node/pnpm/browser, dependency availability, references and approved sandbox constraints. Do not invent flags or assume scripts exist. If missing, follow the existing task checks. Do not reinstall dependencies or access registries by default. Permission failures require narrowly scoped approval or BLOCKED, not bypass.

## 3. Context and usage guardrails (experimental)

- Around 80,000 input tokens in a request: review unnecessary reads/output and remaining scope. Around 120,000: consider a checkpoint if a coherent boundary is available. Around 60 tool calls: reassess repeated operations and whether the current plan remains appropriate. These are advisory, not hard limits, context caps, or reasons to skip tests. Do not force compaction or restart merely to satisfy a number.
- Use observed telemetry from the local Codex Monitor or owner-provided usage snapshots. If metrics are unavailable, state that fact; do not fabricate usage or claim live access. A recorded quota delta is shared account telemetry, not exclusive model billing. Avoid adding telemetry polls or uploading private logs to measure the task.
- At a natural checkpoint record branch/head, changed paths, completed tests, unresolved risks, next exact action. Resume in a fresh session only when the likely savings exceed the cost of reloading relevant context. Stop safely on owner-defined budget threshold, BLOCKED or PAUSED_QUOTA; never bypass quotas, discard changes, or waive tests. Owner may define a task-specific weekly quota floor before dispatch.

## 4. Validation and evidence

- Targeted regressions first, including migration tests for schema changes, focus/navigation tests for route changes, adapter invariants for import/export changes and security probes where affected. Preserve existing assertions. Fix and reproduce individual failures before repeating the full suite.
- Run the required full offline check/build/Vitest/serial Playwright at the final runtime checkpoint, with approved references and comparable permissions. Repeat complete verification after corrections when necessary. No silent skips, weaker tests, fake evidence, or relaxed isolation.
- UI changes retain real desktop/mobile EN/PT-BR captures, reproduction index and privacy review, or explicit blocker. Keep full logs local and ignored; show concise summaries with exact failures, counts, retries/skips, and tested SHA. Scripts supplement security review rather than replace it.

## 5. Review, handoff and measurement

- Preserve v3.4 lifecycle and owner/coordinator separation. Handoff: task ID, UTC, branch/base/tested/head SHA, status, changes, checks/counts, limitations and next approval. Under standing owner authorization, ChatGPT as independent coordinator may open PRs and merge successfully reviewed task branches after checking the actual diff and required evidence. Codex may neither open PRs nor merge. This grants no review bypass, scope expansion, force push, permission change or subsequent task. No private paths, raw logs, quota/account records, keys or prompts in repository reports.
- Outside the repository, compare model+effort, task type/scope, usage window/reset, output and uncached input, cache rate, maximum context, calls/polls/elevations/repeats, active duration, acceptance results and rework. Do not compare different task totals as controlled benchmarks. Prefer quality-adjusted task cost over minimizing token count alone.
- Initial Precision experiment: one authorized bounded work unit, fresh Astra 6.3 Medium session, manual approvals and existing sandbox, no optional auto-review if owner settings permit. Capture before/after quota snapshots and monitor export. Do not start the next unit if the owner-defined budget or weekly floor is reached; leave an auditable checkpoint.

## Local workflow commands

- `node scripts/lean-tools.mjs preflight`: check exact tool versions, pinned references, approved engine hash and workspace hard-link capability.
- `node scripts/lean-tools.mjs verify quick`: existing check/build.
- `node scripts/lean-tools.mjs verify focused unit apps/server/lorebooks.test.ts`: example targeted test.
- `node scripts/lean-tools.mjs verify full`: existing full verification, with no registry lookup by default. Local offline settings are not a network security boundary; retain test guards and sandbox.
- `node scripts/lean-tools.mjs checkpoint OBS-xxx PAUSED_QUOTA "next exact action"`: ignored local checkpoint, no commit.
- `node scripts/lean-tools.mjs review-package <full-base-sha> OBS-xxx`: committed diff and explicitly selected public evidence in ignored local folder. Inspect before sharing; no automatic upload. Raw verification logs are excluded.

Owner configures `.tools/lean-local.json` with the absolute `pnpmEntry` (cached JavaScript entry), `chromium` and `engineReference` paths. Do not commit the file. A failed preflight is a blocker or a reason for narrowly scoped approval, not permission to bypass the sandbox. Use the existing verification helper's compact results and evidence workflow. The wrapper is development-only and does not replace the acceptance criteria.
