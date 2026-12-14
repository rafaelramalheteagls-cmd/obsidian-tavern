# OBS-007 · Scene Dashboard

Codex to ChatGPT reviewer and owner, 2026-12-14 UTC. REVIEW_READY on feature/obs-007-scene-dashboard.

Runtime base 8b57c3b384bbba9d0befd61fba88028a67877ba4. Coordination dispatch 9109546b2b3f3623738da02895d392b765f49e2e. The isolated checkout started clean. Main JS baseline 511.02 kB minified.

## Audit and eligibility decision before implementation

GET chats/:branch projects the selected accepted ancestry. View.history supplies immutable revision IDs, roles, text, historical OMP contracts and optional local repair information. The server resolves a repaired revision through its original attempt and can reconstruct supported legacy contracts from pinned provenance. A manual edit loses that attempt. The active preset, candidate, swipe list, pending turn, exposed reasoning, impersonation draft and original unrepaired string are outside the projection. History has no per-row timestamp, provider finish status, attempt ID, token usage or general session configuration ID. Once explicitly accepted, a partial has ordinary accepted history semantics. Only structural completeness can be certified from this view.

Plan a pure bounded projection in apps/web/src, a lazy localized dashboard inside the existing Tavern details drawer, and focused unit and browser tests. Scan backwards over accepted assistant rows, using parseOmp with the row's own contract. Require valid structure, no diagnostics or uncertainty, valid children, recognized Nexus for footer trackers or not-required evidence for world alone. Require actual public tracker content, including explicit empty states. Exclude internal states and diegetic objects. Choose one report before applying tracker visibility so hiding data cannot reveal an older value. Keep opening and closing separate. Reject uncertain adaptive endings conservatively. Show source position, message and preset revision, selected branch, newer accepted reply count and latest exclusion reason. Limit scanning explicitly and memoize only for the active immutable view. Verify branch refresh ordering, disclosure and keyboard behavior, hostile values, offline continuity, reference consolidation and bundle size.

## Implemented behavior

- [scene-report.ts](../../../../apps/web/src/scene-report.ts) scans at most 512 history rows and 524,288 UTF-16 code units of contract-bearing assistant text, newest first. It stops with an explicit limit notice if it cannot reach a source. Each parse retains the existing 128 KiB, 256 record, depth 3, 4,096 field length and 64 diagnostic limits. An over-limit parse cannot supply fields. The historical contract must allow each projected schema. A required opening or closing must be present even if the contract does not enforce sequencing.
- A prose-only or ambiguous OOC reply contributes no data. Missing historical provenance, structural damage, incomplete output and uncertain endings are distinguished. A valid opening alone can be used where the contract permits it and the parser reports no uncertainty. A closing panel takes precedence and the opening remains accessible. No fields are merged. Absent categories are omitted. Explicit None, Unknown and Inactive states keep their source values. Repeated records keep their fields, order and spans. Internal States (T02), including nested thoughts, are excluded. The other tracker categories are model claims, including Continuity. Visibility filtering is presentation only. There is no knowledge or audience enforcement.
- [SceneDashboard.tsx](../../../../apps/web/src/SceneDashboard.tsx) and scene-dashboard.css load inside Tavern's existing Session details drawer. A collapsible section sits above existing session controls. Report source discloses the selected branch ID, immutable message revision and historical preset revision. Message position is one-based in View.history, including user rows. Only later assistant replies count toward age. There is no source jump. On an inherited fork, the branch ID identifies the selected ancestry. It makes no claim about which branch originally produced the message.
- Dashboard categories reuse OmpResponse.tsx field labels and React text rendering without meters or active markup. Hidden categories stay out of the dashboard DOM. Raw mode and disabled native panels suppress the projection. The dashboard never requests an inspection or inserts state into the prompt. Its only inputs are the view, display preferences and UI labels/status.
- main.tsx previously applied each completed branch fetch regardless of request order. A sequence check now rejects stale successes, failures and delayed narrative action acknowledgements. Preset view replacement invalidates earlier reads. During refresh, generation actions wait and reports are withheld. Failed reads offer a reopen instruction. Reopening the selected conversation restores the dashboard. The memoized parse is scoped to the mounted drawer, immutable view and relevant visibility preferences. Closing the drawer drops it.

## Checkpoints and verification

| Commit | Coverage |
| --- | --- |
| b243b90a80947d51aee2a11ae51b761c2548ff5b | Eligibility audit, projection and initial ten Vitest checks. All ten passed. The first type check exposed a root test import alias. Switching the type import to the repository's relative contracts path resolved it. |
| 2f1f806c046804fb0cf7a0f4606ae0cf20bfb55a | Drawer integration, presentation and branch refresh sequencing. Type check, package boundaries and build passed. |
| 599c9125a401b4463b1d06e05de7714805790222 | Initial browser checkpoint. Delayed action handling, explicit required-world checks, eleven total projection cases in test/scene-report.test.ts and four real browser cases in test/browser/scene-dashboard.spec.ts. |
| e4e4dc9aae61ac527b294275cdbb52647199bbe0 | Verified implementation head. Corrected the same-frame scroll issue and added a deterministic reproduction to the dashboard test. The subsequent documentation commit contains the final report and evidence. |

The first browser fixture attempts exposed the gateway's synthetic-key prefix requirement and a mismatch with the fixture's 8,192-token context limit. Both test inputs were corrected. The first four-case run passed three and timed out on the Portuguese Send action because the test helper populated only the English composer. Corrected the helper to populate both. Production security checks and existing test files were preserved.

Windows used Node 24.24.0, pnpm 11.25.0 and installed Chrome with the frozen dependencies. TAVERN_CHROMIUM pointed to Chrome and TAVERN_ENGINE_REFERENCE to the approved read-only reference for existing consolidation coverage.

| Command | Final result |
| --- | --- |
| pnpm run check | TypeScript and package boundaries passed. |
| pnpm run build | Vite 8.4.2 passed. Main index-CY3k2pPB.js 511.97 kB minified, 153.13 kB gzip. Increase of 0.95 kB (+0.19%) from 511.02 kB and 0.33 kB gzip from 152.80 kB. The lazy dashboard chunk was 6.06 kB JS and 1.34 kB CSS minified. The existing 500 kB warning persists. No latency measurement. |
| pnpm run test --no-color | 293 passed in 37 files in 12.76s. All 282 prior cases and 11 new cases. Zero failures, skips or unhandled errors. |
| pnpm run browser --reporter=list test/browser/scene-dashboard.spec.ts --workers=1 --repeat-each 3 | 12 passed in 46.2s before the scroll correction. Zero failures, skips or retries. |
| pnpm run browser --reporter=list test/browser/scene-dashboard.spec.ts test/browser/quick-connection.spec.ts test/browser/shell.spec.ts --workers=1 --repeat-each 2 | 16 passed in 52.1s after the scroll correction. Zero failures, skips or retries. All ten screenshots matched the prior captures byte for byte. |
| pnpm run browser --reporter=list | 46 passed in 2.5m with one worker. All 42 prior cases and 4 new cases, including the approved read-only reference consolidation and Windows DPAPI coverage. Zero failures, skips or retries. |
| git diff --check and protected paths comparison | Clean. Server, packages, transport, lockfile, dependencies, workspace and runner configuration match dispatch. |

## Reading position regression

The first full browser run passed 44 of 46 cases in 2.4 minutes. The original Quick Connection and Shell tests observed position differences of 433 and 909 pixels respectively after scrolling and immediately typing. A new deterministic browser reproduction set the feed to 24 pixels and dispatched draft input before the queued scroll event. The drawer round trip returned 518 pixels at the initial browser checkpoint. The composer layout effect had restored an older follow-bottom position. The input handler now snapshots actual reader position before the draft update. The new regression asserts exact restoration at 24 pixels and verifies draft, keyboard and request continuity. Existing scroll tests retain their original three-pixel tolerance.

## Evidence and limitations

[Ten indexed desktop and mobile captures with reproduction steps](../../../evidence/obs-007/INDEX.md) were captured in EN and PT-BR using synthetic fixtures. The browser checks covered keyboard operation, focus return, draft retention, scroll position, exact source IDs, hostile literal values, pending review, interrupted alternatives, a user-supplied report, OOC, reload after preset removal, conflicting swipes and forked reports, rollback, Continue, Complete Trackers, local repair, an unbound edit, hidden and disabled trackers, failed and delayed reads and delayed action acknowledgement. Opening and inspecting a report left the checked write and generation counts unchanged. The new browser cases observed zero off-origin requests. The dashboard has no database, provider or authorization operations.

Linux verification was unavailable on this host. WSL has no installed subsystem and Docker and Podman were unavailable. Narrow layouts used Chrome viewport emulation. Physical devices, external providers and cross-window synchronization remain unverified. The dashboard follows the latest accepted view obtained by this tab. It cannot attest to a provider's original finish reason after explicit acceptance or independently validate model claims.

Next action is independent ChatGPT review of the published task diff and evidence. Owner approval is required to merge.
