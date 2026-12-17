# Lean v3.7 — Local workflow

## Dispatch and resume

```text
Execute authorized TASK-ID. Profile: PROFILE. Expected base: FULL_SHA.
Read AGENTS.md, CURRENT_STATE.md and the task. Follow the authorized scope.
Stop REVIEW_READY, BLOCKED or PAUSED_QUOTA.
```

```text
Resume authorized TASK-ID on BRANCH at EXPECTED_HEAD.
Use the latest checkpoint and actual diff. Continue from NEXT_ACTION.
```

`node scripts/lean-tools.mjs bootstrap TASK-ID --base FULL_SHA --branch TASK_BRANCH` checks the official checkout and clean task branch, expected ancestry and the local `origin/main` merge base, and a regular tracked task file. The summary uses repository-relative paths and checks basic local prerequisites. Run full preflight for executable, browser, reference and hard-link checks. Bootstrap only inspects state and does not confer authorization. On first dispatch, if the branch, current remote-tracking ref or wrapper is absent, inspect the actual root, origin, status and exact refs with Git. Fetch and create the branch only within the dispatch and required permissions, then retry bootstrap when available.

## Validation

Prefer the existing wrapper with the [owner's pinned setup](OWNER_PLAYBOOK.md).

| Command after `node scripts/lean-tools.mjs` | Checks |
| --- | --- |
| `preflight` | Local Node/pnpm, dependencies, Chromium, pinned references, engine hash and hard links |
| `verify quick` | Check and build |
| `verify focused unit test/writing.test.ts` | Explicit unit files. Use `browser` and explicit browser specs for Playwright. Build separately for UI changes |
| `verify full` | Check, build, all Vitest and serial Playwright |
| `verify evidence docs/evidence/TASK-DIR` | Indexed PNG headers and dimensions |
| `verify report` | Latest completed local run, including its recorded identity |

Run targeted regressions while editing. Keep full offline check/build/Vitest/serial Playwright at the final runtime checkpoint and when the task specifically requires it. Keep existing assertions and isolation. A focused run, quick check and coherent checkpoint can precede final verification by the owner or in a fresh authorized session. Preflight Windows hard links, loopback and child-process constraints and request operation-specific approval as needed. If a stage fails, remaining stages are marked not run. Isolate and correct the failure under comparable conditions before repeating a full suite. Investigate skips, todo, failures, retries, flaky results and unhandled errors. Missing counts or zero-test reports fail. If the helper fails, record the issue and use the canonical commands for diagnosis and truthful manual evidence.

Capture actual desktop/mobile EN/PT-BR UI evidence for UI changes, with indexed reproduction and sanitized offline results, or record an explicit capture blocker. Inspect layout and privacy manually. Use scripts to supplement security and visual review. Keep raw logs in ignored `.tmp/verification/` and inspect only relevant failure ranges. Use synthetic fixtures and existing sandbox/network guards. Offline package settings alone do not enforce isolation.

The existing `pnpm run verify:<mode>` commands remain available. Use `--` before focused or evidence arguments. Canonical full verification requires the approved read-only `TAVERN_ENGINE_REFERENCE`.

## Checkpoint and review

Apply the evidence-based review rule in AGENT_PROTOCOL. Prefer existing evidence and targeted reproduction before requesting a correction. Keep required final validation unchanged.

- `node scripts/lean-tools.mjs checkpoint TASK-ID STATUS "sanitized next action" --base FULL_SHA` writes an ignored local checkpoint. The older three-argument form records an unknown base and changed paths relative to HEAD. Include the base to record branch changes as well as dirty paths.
- `node scripts/lean-tools.mjs review-package FULL_BASE_SHA TASK-ID` requires a clean branch and passing evidence from the latest started full run for the exact commit and tree. An unfinished, dirty, stale or failing run cannot verify a package. A completed quick or focused run does not supersede full evidence.
- Add `--tested TESTED_SHA` only when a single direct handoff commit updates the task report or current state. The manifest records tested and handoff commit/tree separately. Evidence reflects the Git state at run start and completion and is local provenance, not a signed attestation. Unit retries and unhandled error counts are unknown when unreported by the structured reporter.
- Review packages contain a committed diff, a sanitized manifest and selected tracked task/report/UI evidence. They live under ignored `.tmp/review-packages/`. Inspect the actual diff, manifest and included files for privacy before sharing. No automatic upload.
