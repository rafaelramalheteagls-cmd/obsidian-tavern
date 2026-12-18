# Lean v4.0 — Progressive Context (PROPOSED)
This pilot is inactive until owner approval and coordinator dispatch. Existing v3.7 authority, safety, verification and repository rules remain binding. No global configuration or runtime changes.
## Startup
Read AGENTS.md, compact operational state and authorized task. Use the wiki index below to locate relevant code and documents; consult applicable normative sections before editing. Do not preload unrelated history. Resume from exact checkpoint and diff. Verify checkout, remote, base, clean status and authorization.
## Context discipline
Locate symbols with rg, read relevant ranges, batch bounded outputs, inspect failure excerpts instead of entire logs. Reuse verified findings; expand whenever correctness requires. Avoid repeated identical reads, polling, speculative audits and unnecessary summaries. Do not impose hard token/call caps. Keep one writer; delegation only when authorized. Owner monitors quota externally; do not query or guess it. Stop at coherent checkpoint when owner requests.
## Wiki index
- Architecture and boundaries: docs/ARCHITECTURE.md; decisions: docs/DECISIONS.md.
- Trust boundaries, credentials, network, execution: docs/SECURITY.md.
- Imports, formats, supported semantics: docs/COMPATIBILITY_MATRIX.md and pinned references in REFERENCE_LIBRARY.md.
- Verification commands and evidence: LEAN_WORKFLOW.md; test policy: docs/TEST_STRATEGY.md.
- Authority and publication: AGENT_PROTOCOL.md; model profiles: LEAN_ADAPTIVE.md; optional delegation: LEAN_MULTI_AGENT.md.
- Historical reports: reports/codex/ and Git history. Do not preload.
## Operational state
Maintain one compact current-state section: last integrated task, active authorized task/base/branch, outstanding blockers, next action and links. Archive prior history before replacing it. Record durable discoveries in relevant wiki entries with source paths and revision; do not duplicate contracts or raw logs. After recurring errors, revise an existing rule rather than append redundant instructions.
## Verification
Focused tests during iteration; one full offline runtime checkpoint per integration, unchanged assertions and evidence requirements. Docs-only changes require link/content and diff review, not runtime suite unless executable behavior changes. Preserve privacy, no upstream copying, no new dependencies without approval, no automatic external fetches or provider calls. Codex publishes feature only; coordinator reviews and merges.
## Pilot
Candidate OBS-014.4B Personas, after OBS-014.4A integration and manual validation. Compare context peak, uncached input, output, calls, duration, owner-observed quota and correctness against comparable work; no causal claim from unlike tasks. Private telemetry stays outside Git. Roll back pilot by dispatching v3.7; no global changes. Compact state and conditional startup instructions accompany this pilot. Existing normative rules remain binding; only startup reading order and external quota monitoring are changed on explicit pilot dispatch.
