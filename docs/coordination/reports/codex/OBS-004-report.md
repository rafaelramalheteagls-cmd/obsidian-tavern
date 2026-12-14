# OBS-004 · Quick Generation Parameters

- **State** — REVIEW_READY, pending independent review and owner merge approval.
- **Handoff** — Codex to ChatGPT reviewer and owner, 2026-12-14 UTC.
- **Branch** — `feature/obs-004-quick-generation`.
- **Official dispatch** — `0f4bc9d74e6009179305690b9c9dc4209d110e52`.
- **Runtime base** — `2a5cd76bd93d644cfb2d09e112fcb87360f77d24`, the OBS-003 merge. The dispatch changes coordination files only.

The owner checkout and its untracked materials are outside the task checkout. The planned changes are limited to the Tavern toolbar and editor, the existing Studio save entry point, a shared frontend helper, focused browser tests, and sanitized evidence. Acceptance includes the original Windows suite, ordered access and recovery probes, exact loopback payload comparisons, and bilingual desktop and mobile evidence.

## Audited parameter semantics

| Saved setting | Existing contract |
| --- | --- |
| Temperature | Required saved number, 0–2 inclusive. Sent when enabled and supported. |
| Top P | Required saved number, 0–1 inclusive. Sent when enabled and supported. |
| Context limit | Integer, 512–2,000,000. |
| Response limit | Integer, 1–131,072. The context must exceed the response limit by more than 128. |
| Streaming | Boolean saved preference. A pinned model may prevent streaming. |

Model capabilities can narrow context, output and sampling, and session configuration can supply output or temperature. The planner resolves eligible sampling in order from session override, saved connection, matching scoped model override, model default, then opted-in preset fallback. Only parameters supported by both the connection and a pinned model can enter the request. Optional fields preserve absence, and zero is an explicit number. The panel edits saved values and directs users to the existing Prompt Inspector for compiled values. The Studio model section is linked for the immutable bindings.

## Implementation

- **Tavern editor** in QuickGeneration.tsx, main.tsx and style.css. The toolbar control opens the active saved connection in an accessible modal. Its form edits temperature, Top P, context limit, response limit and streaming. Unsupported sampling is unavailable with a reason. The demo shows a read-only explanation. Model and session hints describe their scope, with links to the existing Generation and Model Profiles sections in Studio.
- **Shared validation and save** in connection-settings.ts and Connections.tsx. Quick and Studio use the existing connection schema and paired POST endpoint. Quick saves retain the complete approved profile metadata and strip vault presence/reference fields from the outgoing settings payload. Cancel, browser navigation away, restoring the saved values and semantically unchanged numbers create zero writes. No session or model revision is created by a Quick save.
- **Authorization and recovery** in main.tsx. The client re-reads the selected profile and compares it with the complete saved snapshot before a write, including local credential presence and binding metadata. A changed profile locks the stale draft until reopened. While verification or saving is in flight, generation and competing edits are gated. Confirmed refusal, acknowledged save with failed refresh, and lost acknowledgement have distinct outcomes. Reconciliation reads the authoritative catalog and access status and never repeats a write. A delayed access response cannot reapply authorization from before the save. Saving clears stale inspection, review and budget state. Existing explicit reconnect and per-message review flows remain the entry points for generation.
- **Coverage** in the new quick-generation.spec.ts. The 29 existing browser cases and their assertions are unchanged. The synthetic scenarios cover precise fractions, zero and absence, invalid inputs, cancellation and restore, no-op and duplicate submission prevention, stale edits, active generation and pending review, branch and selected swipe preservation, Studio parity, the demo, and keyboard and mobile operation. Recovery tests preserve the draft and distinguish local preflight failures, rejection with authorization revocation, acknowledged writes, delayed access responses, and ambiguous responses with and without persistence.

## Loopback wire results

The Windows test worker uses the existing paired API and production Gateway projection. The fixture substitutes DNS and HTTPS I/O for one reserved synthetic hostname, asserts the Gateway’s TLS verification options at that boundary, and delivers the serialized body to an isolated numeric loopback HTTP peer. It exercises generation after explicit free fixture authorization. This verifies the production request projection and authorization flow without external provider traffic or an end-to-end TLS connection. The test worker and browser restrict network access to loopback.

| Scenario | Actual JSON at the loopback receiver |
| --- | --- |
| Reconnected to edited defaults | Temperature 0, Top P 0.637891, max_tokens 513, stream false, frequency penalty 0, Min P 0 and low reasoning effort. Absent Top K and unsupported presence penalty stayed absent. The context limit stayed in local planning. |
| Pinned model with session and preset settings | Temperature 1.425 from the session, max_tokens 384 from the model cap, stream false from the model capability, and Top K 44 from the opted-in preset. Saved Min P 0 won over configured model defaults. Model-unsupported Top P and reasoning effort stayed absent. The existing budget endpoint reported a 4,096-token context. Model revisions and the session configuration remained identical before and after saving and generating. |

## Verification and evidence

Windows used Node 24.24.0, pnpm 11.25.0, the existing frozen dependencies and installed Chrome. TAVERN_CHROMIUM selected local Chrome. TAVERN_ENGINE_REFERENCE pointed to the approved read-only reference for the full browser run. The reference and any derived private data stay outside this patch.

| Checkpoint or command | Result |
| --- | --- |
| Implementation checkpoint 3042ab00ac2256990e5a40288cd47b28eacc4c0a | TypeScript, package boundaries and production build passed. Ten targeted OBS-003 client, shell, picker and model-budget browser cases passed in 29.9s. |
| Wire and recovery checkpoint 168f54707aec84759a2abe0916f3252562ccadc1 | Five focused browser cases passed before the final serial runs. Earlier test iterations exposed a branch-title selector mismatch and a transient overlap between the live preview and accepted text during completion. A separate repeat attempt was stopped while a test waited for its billing selector. The final tests use the existing billing combobox selector and bounded actions. They select the branch display and wait for the terminal state, then require exactly one visible reply. |
| Visual checkpoint 0282f13de92bd9c3d18cb11c46621b41e520331d | Aligned the streaming checkbox with its label and added padding inside dialog buttons after reviewing the first captures. The first full run passed 269 Vitest and 34 Playwright tests. The rows below describe the final styled build. |
| pnpm run check | TypeScript and package boundaries passed. |
| pnpm run build | Production build passed. |
| pnpm run browser --repeat-each 3 --workers=1 --reporter=list test/browser/quick-generation.spec.ts | 15 passed in 34.4s with one worker. Zero failures, skips or retries. |
| pnpm run test --no-color | 269 passed in 35 files in 15.81s. Zero failures, skips or unhandled errors. |
| pnpm run browser --reporter=list | 34 passed with one worker in 2.0m, including the approved reference consolidation and Windows DPAPI paired credential workflow. Zero failures, skips or retries. |
| git diff --check and protected-file comparison | Clean. The server, API transport, packages, dependencies, lockfile and Playwright configuration match the dispatch. |

[Actual desktop and mobile screenshots and reproduction steps](../../../evidence/obs-004/INDEX.md) cover both locales, dirty and saved states, demo, unsupported settings, reconnect and recovery. The final handoff commit adds the report and evidence to the validated implementation head 0282f13de92bd9c3d18cb11c46621b41e520331d.

## Limits and review

The existing API has no compare-and-swap field for connection writes. An edit from another window between the final preflight read and the write can still race this operation. The stale-profile tests change saved state before preflight. Linux remains unverified because WSL, Docker and Podman were unavailable on this host. The mobile checks use Chrome viewports rather than physical devices. External provider compatibility and live TLS were outside the authorized validation. Independent ChatGPT review and owner merge approval remain pending.
