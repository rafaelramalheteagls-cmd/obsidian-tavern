# OBS-005 · Quick Presets & Modules

- **State** — IN_PROGRESS.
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
