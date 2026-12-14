# OBS-005 · Quick Presets & Modules

- **State** — REVIEW_READY, pending independent review and owner merge approval.
- **Handoff** — Codex to ChatGPT reviewer and owner, 2026-12-14 UTC.
- **Authorized branch** — feature/obs-005-quick-presets.
- **Official runtime base** — 0b594849f3d11b8d59eb6dfa9082bc43d858a73d.
- **Official dispatch** — a3bcaedaee082b268562d86a8e24d9fb2f9da03f.

The dispatch changes coordination documentation only. Work uses the isolated official checkout. The owner checkout, other projects and original reference files remain outside the task checkout. The TavernStudio brief supplies interaction concepts. The prototype archive is unnecessary.

## Semantics audited before editing

- The session view and Engine binding list expose a pinned revision, exact order scope and strategy. Existing sessions retain their pinned configuration. Campaign and global defaults are inputs at creation or when an unset binding is explicitly resolved by the engine. Removing the binding submits null and creates an explicitly preset-free configuration.
- Engine save checks the expected head and validates a new immutable revision. Its draft covers every existing scope. Quick edits will only change allowed enabled flags in the selected scope. Binding checks the expected session configuration and the server's session-busy guard. It copies all other configuration fields into the new configuration revision.
- Studio identifies verified Obsidian quick controls and explicitly recognized structural modules. The quick panel will share those checks. Schema-bearing modules, markers and separators remain read-only. For other templates, the existing engine-validated budgetOptional flag establishes that the module participates in no output contract or dependency, has no schema binding and meets the engine's optional-module rules. Generic templates without such evidence remain available in Studio.
- Activation preview is the existing engine-only endpoint for scope, strategy, mode and group. It reports configured exclusion, trigger exclusion, conflict suppression and required-module suppression in the selected order. An after edge constrains order. Configured dependencies and rule IDs are shown using existing records.
- The existing retained Inspector and budget reads are keyed by branch and head epoch. Applying a preset changes session configuration without changing that epoch. After a Quick binding change, the browser will use the existing fresh compilation endpoint where applicable, and historical attempt artifacts remain available through the existing Inspector.

## Planned files and acceptance

Tavern integration in main.tsx and style.css, a QuickPresets panel and focused engine UI helpers, shared Studio quick-module and ActivationPanel behavior, browser tests with synthetic fixtures, and sanitized evidence. Acceptance includes the existing 269 Vitest and 34 Playwright cases, immutable save and session binding recovery, real engine order and OMP provenance, and actual English and Brazilian Portuguese desktop and mobile captures.

## Implementation

- QuickPresets.tsx groups the exact rows in the selected scope using the existing category and kind labels. Search and status filters leave order intact. Counts describe configured flags. The engine preview separately shows which entries were selected or suppressed, their real rule IDs and dependencies, and the exact order of the preview. It carries no dispatch eligibility. A delayed preview is ignored even if the user returns to the earlier inputs.
- EngineModules.tsx and EnginePanels.tsx share the existing toggle, structural checks, labels and activation workflow. EngineWorkspace.tsx opens the chosen saved revision in Studio's Module Manager. The quick scope editor never edits templates, output rules, placement or prerequisites.
- preset-settings.ts reconciles authoritative library and session data. Saving requires the expected head. A lost save reply can be matched only to a unique next revision with the exact submitted draft. A different competing head leaves the edit blocked until explicitly reopened. A confirmed save remains available when the library refresh fails.
- Applying uses a separate guarded session operation with the current configuration ID. Reconciliation requires the session view and Engine binding listing to agree. The Tavern composer stays locked while the binding is unverified. Refresh reads the saved state without repeating a write. A refused apply keeps the saved revision and shows the authoritative current binding once refreshed. Closing an unverified panel leaves a recovery control in Tavern.
- main.tsx preserves the branch, selected swipe, local draft and reading position. After a binding change, it separates fresh bound-prompt compilation and budget data from retained attempts. The previously accepted attempt retains its original configuration provenance. The next accepted generation restores the usual retained-inspection path. Shared modal Escape now respects a cancelled discard confirmation.

## What the fixtures verified

- The grouped scenario covers 103 uncategorized rows alongside verified controls, locked protocol modules, markers and separators. In the dependency preview, Copper reflection was suppressed until Copper light was enabled. The native conflict rule then suppressed Cool dusk. The changed scope preserved all row positions. Comparison of the entire prior and new records verified the untouched scope, module bodies and output rules.
- A saved revision left both participating sessions on revision 1 until explicit apply. Applying revision 2 preserved the current persona and model revision, accepted history, selected alternative and draft, while the second session retained its old configuration.
- The actual compiler and synthetic Gateway exercised both the old and new bindings. Only the new request contained the newly enabled module text. Both replies rendered OMP. The saved attempts retained their respective binding and configuration IDs. A held offline generation and a separate review-only fixture both disabled the toolbar control.
- Fault injection covered a stale head, a competing next revision with different content, a committed revision with a lost response, an acknowledged save with failed library refresh, a server-rejected stale binding, and acknowledged and lost binding replies followed by failed refresh. Observed operation counts showed no implicit repetitions. The unavailable state was simulated through the existing local session response because the storage layer validates actual foreign-key bindings.

## Verification

Windows used Node 24.24.0, pnpm 11.25.0, the existing frozen dependencies and local Chrome. The full suite used the approved read-only reference for existing reference and OMP coverage. The new Quick Presets cases used synthetic presets exclusively.

| Checkpoint or command | Result |
| --- | --- |
| Panel checkpoint f6da6ec4a630caed037eeee895f32250f00f1b0f | TypeScript, boundaries and build passed. The ten existing targeted Engine, OMP, Quick Connection and Quick Generation cases passed in 27.7s. |
| Verified implementation checkpoint 8f07031d5eb65bccd61d02442095e34193e7bfaa | Includes the five new browser cases and tighter list scrolling. Early probe runs revealed a shared archived campaign in the fixture, a hidden-row selector and an incorrect screenshot anchor. The fixture and selectors were corrected. All five focused cases passed before the final verification. Ten earlier screenshots were preserved locally at resumption. |
| pnpm run check | TypeScript and package boundaries passed. |
| pnpm run build | Production build passed. Vite reported its size warning for the 504.70 kB minified main bundle. |
| pnpm run browser --workers=1 --repeat-each 3 --reporter=list test/browser/quick-presets.spec.ts | 15 passed in 46.1s with one worker. Zero failures, skips or retries. |
| pnpm run test --no-color | 269 passed in 35 files in 11.95s. Zero failures, skips or unhandled errors. |
| pnpm run browser --reporter=list | 39 passed with one worker in 2.1m, including the approved reference consolidation and Windows DPAPI workflow. Zero failures, skips or retries. |
| git diff --check and protected-file comparison | Clean. Server, packages, frontend API transport, dependency versions, lockfile and Playwright configuration match the dispatch. |

[Ten running-app captures and reproduction steps](../../../evidence/obs-005/INDEX.md) cover desktop and mobile in English and Brazilian Portuguese. The final handoff commit adds report and evidence to implementation checkpoint 8f07031d5eb65bccd61d02442095e34193e7bfaa.

## Limits and review

The engine supplies separate guarded save and bind operations. If another window writes identical content as the unique next revision, readback can establish that the matching immutable revision exists but cannot attribute the write. The browser shows that verified match. The engine's expected session configuration protects apply against concurrent binding changes.

Linux remains unverified because WSL, Docker and Podman were unavailable. Mobile evidence uses actual Chrome at mobile viewport dimensions. Physical device behavior and external provider behavior remain outside this verification. Independent ChatGPT review and the owner's merge approval are pending.
