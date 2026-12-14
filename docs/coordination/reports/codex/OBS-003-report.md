# OBS-003 · Official UI Consolidation

- **State** — REVIEW_READY, pending independent review and owner merge approval.
- **Handoff** — Codex to ChatGPT reviewer and owner, 2026-12-14 UTC.
- **Authorized branch** — `feature/obs-003-ui-consolidation`.

## Baselines and checkpoints

| Source | Full SHA |
| --- | --- |
| Official runtime baseline after OBS-001 | `b8890ed6df994e0565f3dce21f13d52f10f4d36d` |
| Official dispatch and task branch base | `37c3d3ecd81bbdaff30661b35da1c9e8f06d4b07` |
| Experimental initial tree | `a0bb5baeea799c7cc5b59bf30afd92e6a2b6bdfb` |
| Reviewed Application Shell | `dfd525efed71c8197fdc95c694c53d4cd06ea6e7` |
| Reviewed OpenCode browser adjustments | `ccb45645b20d708324c40a28c78b7ea079a67adc` from `17fc7af450adb3da402c9edeec53728858154267` |
| Reviewed Quick Connection delta base | `7249b899764f41998c21f32a89c4f45e05efb2e4` |
| Frozen experimental revision and picker delta tip | `122afb251d72f5e1ddefb248e07d8d63fe7e2ac2` |
| Official shell and browser transfer | `a3a2b6ebd6ab1a241931bd7f70f30c74442da832` |
| Official picker transfer | `941f92679991ddea8b89634572d74283408f097d` |
| Validated implementation head | `e8a57a5e097f27ed44257d79dbde81adf04238d2` |

The official dispatch changed coordination documents only. The task uses a separate official checkout. The owner checkout stayed at `a8f1f1fa12cd77f58d9a9e53f4ceea38c2e3381e` with its existing untracked materials. The frozen experimental tree was fetched into a reference ref and read selectively. The branch history descends from the official dispatch. The handoff commit adds this report and visual evidence.

## Transfer manifest

- Application Shell in `apps/web/src/{copy.ts,main.tsx,style.css,workspace.tsx}`. Tavern and Studio, drawers, localized controls, focus mode, workspace preferences, preserved conversation and draft, and Unified and Immersive rendering.
- Browser transfer in `test/browser/`. The shared `navigation.ts` helper, `shell.spec.ts` and `shell-probes.spec.ts` extend the official suite. The reviewed navigation setup changes cover appearance, card transfer, characters, chronicles, client, compilation, consolidation, credentials, engine, generation reliability, inspector, interactive, live access, model budget, OMP, personas, Phase 1.3 and protocols. The OBS-001 credentials platform guard and hydration assertions were retained, with a Tavern drawer setup step for the language control. The reference consolidation test now waits for Tavern mode after the asynchronous resume before opening the conversation drawer.
- Quick Connection in `QuickConnectionPicker.tsx`, the shell and `quick-connection.spec.ts`. Selects global saved profile/model pairs. Settings remains the place to edit a profile or model and explicitly authorize a connection. The existing session preference action uses the same selection path. Settings still maintains its own browsed profile and receives the authoritative catalog from the app.
- Excluded experimental hosting changes, historical reports and binaries. The server, packages, API transport, package metadata, lockfile, Playwright configuration, OBS-001 platform handling, and prompt and narrative engines are byte-for-byte unchanged relative to the dispatch.

## Confirmed defects and fixes

1. **Committed selection with unavailable access status.** Aborting the first `GET /api/access/status` after a successful selection reproduced the picker claiming “Existing selection kept” while the server catalog already contained the requested profile. The UI now shows that a selection was saved and its connection status is unverified. It invalidates prior access and inspection state, blocks generation, and offers a local refresh that reads both the catalog and access status. The same path applies to demo. Selecting the current profile is a no-op.
2. **Selection rejection, lost response and late access.** A known local rejection produces a refusal message and reconciles the saved state. A lost response is reconciled by reading the catalog and status without repeating the write. When those reads fail, chat and connection actions stay blocked until explicit verification succeeds. Access reads are scoped to the current selection and request ordering. A held real local access response from before an Atlas → Lantern → Atlas switch cannot revive the old authorization after the switch. Browser coverage also checks active generation and pending review guards, preserves the reviewed draft until dismissal, and accounts for local writes and zero implicit provider requests.
3. **Stream growth moved a reader.** With six accepted synthetic turns, the first stream chunk after return from Studio moved the feed from `scrollTop=0` to `4509`. The old effect forced the bottom whenever a preview or pending message existed. The feed now tracks the reading position and whether it was following the bottom for the current branch. It restores that intent when remounted and reapplies it as published or streamed content grows. Branch changes start at the selected branch’s latest content. The probe verifies reading and following, return before and after completion, exact prior history, exactly-once publication, and refusal of preset rebinding during the stream.

## Offline verification

Windows with pinned Node 24.24.0, pnpm 11.25.0, the existing frozen dependencies and local Chrome. `TAVERN_CHROMIUM` pointed to the installed Chrome binary. `TAVERN_ENGINE_REFERENCE` pointed to the approved local read-only reference for the full browser suite. It stayed outside the branch and the screenshot set.

| Command or checkpoint | Result |
| --- | --- |
| Shell transfer checkpoint | TypeScript, boundaries and build passed. 269 Vitest passed. Playwright initially had 25 pass and one failure because the reference consolidation clicked a Studio link while resume was changing the route. The same reference test passed after the explicit Tavern-mode wait, with its functional assertions preserved. |
| Original behavior with strengthened probes | The long-history scroll probe and the failed status refresh probe each reproduced the defects above. |
| `node node_modules/@playwright/test/cli.js test test/browser/quick-connection.spec.ts test/browser/shell-probes.spec.ts --repeat-each 3 --workers=1 --reporter=list` | 15 passed in 49.1s. Zero failures, skips or retries. |
| `pnpm run check` | TypeScript and package boundaries passed. |
| `pnpm run build` | Production build passed. |
| `pnpm run test --no-color` | 269 passed across 35 files. Zero failures or skips. |
| `pnpm run browser --reporter=list` | 29 passed with one worker in 1.8m. Zero failures, skips or retries. |
| `git diff --check` and scoped protected-file diff | Clean. |

The official browser baseline was 23 cases. The branch adds three shell cases, two transferred picker cases and one selection reconciliation case. The full suite includes the Windows DPAPI workflow and authorized reference consolidation. All provider fixtures were local and synthetic. The report does not include the reference preset, private conversations, pairing links, raw provider errors, secrets or data roots.

## Visual evidence and review limits

[Actual Windows desktop and mobile captures with reproduction steps](../../../evidence/obs-003/INDEX.md) cover Tavern, Studio, drawers, return to chat, profile selection and the partial-refresh recovery. The evidence uses synthetic data in English and Brazilian Portuguese at 1440 × 900 and 390 × 844.

Linux remains unverified because WSL, Docker and Podman were unavailable on this host. The browser runs used local Chromium on Windows, including the mobile viewport and keyboard checks. Physical mobile devices, external providers and cross-window profile edits were outside this validation. No settings surface beyond the approved shell and picker integration was added. Independent review is pending. The owner retains merge approval.
