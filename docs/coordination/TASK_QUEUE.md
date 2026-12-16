# Task queue
OBS-000 verified. OBS-002.1 and OBS-002.1.1 integrated experimentally. OBS-001, OBS-003, OBS-004, OBS-005, OBS-006, OBS-007 and OBS-008 and OBS-009 MERGED; OBS-010.1 MERGED; OBS-010.2 MERGED; OBS-010.3 MERGED; OBS-011 AUTHORIZED. No live calls.
## OBS-001 — Phase 3.9.2 Cross-platform Stability
MERGED 2026-12-14 via PR #2 at b8890ed6df994e0565f3dce21f13d52f10f4d36d. Windows validation passed; Linux remains open. Lead Codex; reviewer ChatGPT. See [task specification](tasks/OBS-001.md). Reconcile public snapshot with local validated baseline; inspect Linux audit hypotheses. Reproduce stream cancellation/timeout race with offline fixtures; ensure idempotent close, backpressure and listener cleanup. Verify default loopback pairing, explicit hosted mode only if needed, platform-specific DPAPI tests and real local vault tests, preference race. Keep security and existing assertions. Report Windows/Linux checks, skipped checks and exact counts; no live calls. Do not undertake large database refactor.
## OBS-002 — Phase 3.10 Tavern Experience Redesign
Lead Gemini for optional isolated prototype; Codex for integration; ChatGPT review. Proposed branch design/phase-3.10. Start after owner authorization; prototype can be independent of stability code, integrate only after reconciliation. Prioritize shell, quick configuration, composer and message actions. Include safe Markdown, smart scroll and new conversation flow as capacity allows; scene reports/search/themes later slices. No world state persistence, regex/lore activation or gateway redesign. Preserve routes, session drafts, immutable configuration revisions, localization and mobile. Real screenshots and offline regression required.

## OBS-000 — Coordination inbound sync check
REVIEWED (read-only challenge matched in owner-relayed response). Gemini reads the mirrored inbox challenge and reports exact challenge text and visible baseline/limitations to owner. No code edits, no generation requests, no push required. OBS-001 merged for Codex; OBS-002.1 is now explicitly authorized; subsequent slices remain proposed. Proposed first slice: application shell only (Tavern/Studio, chat-first, existing routes and retrievable panels). No backend changes.

## OBS-002.1 — Application Shell
MERGED experimentally at 3bb1f10e6176f19d5b6e5e76ce61e05c62d604ec. Original Gemini prototype reviewed with follow-up OBS-002.1.1. Follow [task specification](tasks/OBS-002.1.md). Owner may sync approved experimental checkpoints without force push. No official code publication or integration. Stop after this slice and submit evidence. Codex Cloud remains deferred; OBS-001 merged.

## OBS-002.1.1 — Application Shell Regression & Polish
MERGED experimentally at 3bb1f10e6176f19d5b6e5e76ce61e05c62d604ec via experimental PR #1. Reviewed head ccb45645b20d708324c40a28c78b7ea079a67adc. OpenCode reports 24 Playwright passes, 1 skip, zero failures; Vitest 257 passed, 2 failed, 2 skipped, 3 unhandled errors. No runtime changes in corrective slice. Private consolidation and stability gate remain pending. See [specification](tasks/OBS-002.1.1.md).

## OBS-002.2.1 — Quick Connection & Model Selection
REVIEWED experimental delivery with unresolved reliability issues; superseded for official integration by OBS-003. No active Gemini implementation. Read [specification](tasks/OBS-002.2.1.md). Other quick configuration slices (OBS-002.2.2 generation parameters; OBS-002.2.3 presets/modules) remain PROPOSED. OpenCode awaits separate regression assignment. Codex Cloud remains deferred; OBS-001 merged.

## Current dispatch — 2026-12-14
OBS-001, OBS-003, OBS-004, OBS-005, OBS-006, OBS-007 and OBS-008 merged; OBS-009 merged; OBS-010.1 merged; OBS-010.2 merged; OBS-010.3 prepared, execution deferred. OBS-002.2.1 experimental delivery 122afb251d72f5e1ddefb248e07d8d63fe7e2ac2 reviewed with unresolved partial-selection failure and scroll probe issues. Reliability corrections and selective UI integration completed in OBS-003. No Ordewell execution. OpenCode reserve; Gemini test/prototype only. No Phase 4 or live calls.

## OBS-003 — Official UI Consolidation
MERGED 2026-12-14 via PR #3 at 2a5cd76bd93d644cfb2d09e112fcb87360f77d24. See [task specification](tasks/OBS-003.md). Integrate Application Shell, regression tests and Quick Connection, repair demonstrated reliability issues. No further feature slices or Phase 4. Linux remains an explicit pending validation item, not a completed certification.

## OBS-004 — Quick Generation Parameters (Phase 3.10.2.2)
MERGED 2026-12-14 via PR #4 at 0b594849f3d11b8d59eb6dfa9082bc43d858a73d. See [specification](tasks/OBS-004.md). Quick editing of existing saved connection generation settings, with explicit save, authorization invalidation and truthful effective-parameter scope. No new configuration schema, preset/module editor or subsequent phase. All other agents remain optional/reserve.

## OBS-005 — Quick Presets & Modules (Phase 3.10.2.3)
MERGED 2026-12-14 via PR #5 at 7cd0d007a39f932df36199f0774724dbcdd5c4c0. See [specification](tasks/OBS-005.md). Tavern preset selection, grouped safe module toggles, real activation preview and explicit immutable revision/session binding operations. TavernStudio is UX reference only. Other features deferred.

## OBS-006 — Chat Experience (Phase 3.10.3)
MERGED 2026-12-14 via PR #6 at 8b57c3b384bbba9d0befd61fba88028a67877ba4. See [specification](tasks/OBS-006.md). Safe narrative presentation, contextual message controls, copy and composer ergonomics; preserve OMP, existing operations and history. Ecosystem research is future reference, not implementation authorization.

## OBS-007 — Scene Dashboard (Phase 3.10.4)
MERGED 2026-12-14 via PR #7 at 33a17c92d18c6779426a961d8b07fb4a33e0984c. See [specification](tasks/OBS-007.md). Read-only active-branch OMP report viewer with exact provenance, no historical state merge, no World Engine or memory mutation.

## OBS-008 — Search & Navigation (Phase 3.10.5)
MERGED via PR #8 at cd17a47eec1d5d53b633e27fb2cffa49aeab0b24 after owner resumed Codex. Official branch feature/obs-008-search-navigation. See [specification](tasks/OBS-008.md). Local metadata search and exact navigation using existing libraries and APIs, no semantic retrieval or new index. No other implementation authorized.

## Planned backlog — not dispatched
OBS-010 Writing Assistant; OBS-011 Manual Chat Memory; OBS-012 Final Polish. Each requires separate authorization. See ROADMAP.md and ECOSYSTEM_RESEARCH.md. OBS-009 integrated; OBS-010 prepared below.

## OBS-009 — Appearance Studio (Phase 3.10.6)
MERGED via PR #9 at c310c0a9b891abcede13560006f920d41956eb93. Official branch feature/obs-009-appearance-studio. See [specification](tasks/OBS-009.md). Validated visual profiles, independent narrative colors, safe quote styling, preview, persistence and bounded import/export. Only narrowly necessary workspace preference/asset lifecycle changes permitted; no generation semantics or subsequent task.

## OBS-010 — Writing Assistant (Phase 3.10.7)
Parent task split into three slices; see [revised specification](tasks/OBS-010.md). OBS-010.1 merged; 010.2 auxiliary AI merged; 010.3 merged. OBS-011 authorized, OBS-012 planned.

## OBS-010.1 — Local Writing Engine
MERGED via PR #10 at 07943df0511312811aad720b11deeb3cf37bd08f. See [task](tasks/OBS-010.1.md). Feasibility-first pinned nspell + PT-BR/EN dictionaries; browser-local worker under unchanged CSP preferred. Narrow same-origin host fallback only if necessary and documented. No remote inference or auxiliary gateway changes.

## OBS-010.2 — Auxiliary AI Gateway
MERGED via PR #11 at ed3b72649c25ecf6439b3679bba607a998590e1c. Branch feature/obs-010.2-auxiliary-ai. See [binding specification](tasks/OBS-010.2.md). One typed grammar-correction operation, per-request review/consent, dedicated or current saved profile without changing RP selection, existing secure transport with separate exact-body permit. Synthetic offline verification only. No later task or general-purpose prompt endpoint.

## OBS-010.3 — Advanced Writing Tools
MERGED via PR #13 at fba50d4efd13c697dd402b01dd4e3f8a7a66e92e. Branch feature/obs-010.3-advanced-writing. See [binding specification](tasks/OBS-010.3.md). Preserve local spelling default and one-shot exact-body authorization; improve linguistic context and safe edits, optional learning explanations, natural writing, translation and persistent locale dictionary. No persistent AI grants or live calls.

## OBS-OPT-001 — Development Token Optimization
Owner-approved coordinator-only workflow/tooling optimization. Protocol v3.2, CURRENT_STATE, short dispatch, bounded verification summaries and private usage template. No product runtime changes, no Codex invocation. At optimization integration OBS-010.3 remained PREPARED; current dispatch below supersedes pause. Tooling integration requires local validation; no regression claim from documentation work.

OBS-OPT-001 helper syntax and 16 synthetic harness checks passed (Linux Node 22.16.0); actual Windows/pnpm/reporter validation outstanding. No application or dependency changes. Coordinator integration approved as part of owner-approved workflow optimization, no dispatch of OBS-010.3.

Current dispatch: OBS-OPT-001 merged via PR #12 at d821d5877ab76b25c7916e270f037f72bba8cafc; OBS-010.3 only AUTHORIZED. No live inference, new dependencies or subsequent task. Helper Windows validation pending, canonical fallback retained.

## OBS-011 — Manual Chat Memory (Phase 3.10.8)
MERGED via PR #14 at 66c1f8bff6068dbe71ee6b854eb07c2ca9814483. Branch feature/obs-011-manual-memory. See [binding specification](tasks/OBS-011.md). Branch-local, user-authored, revision-pinned context with deterministic eligibility, explicit save/enable and budget visibility. No automatic extraction, auxiliary calls or later task. Permanent checkout per v3.3; Windows helper validation reported and owner quick check passed. Earlier dispatch lines historical.

## OBS-012 — Final Polish (Phase 3.10.9)
MERGED via PR #15 at 5b6262ed510188e0833d55d02f52c50995d31ad5. Branch feature/obs-012-final-polish. See [specification](tasks/OBS-012.md). Measure startup, memory, bundle and UI responsiveness; address demonstrated accessibility/usability/performance and test reliability issues only within bounded scope. No new feature, live inference, dependency or Phase 4. OBS-011 merged; earlier dispatch notes historical. Lean v3.4 applies. Only active task.

## OBS-013.1 — World Info structural foundations (Phase 4)
MERGED via PR #16 at c5b8a656712c8c243db45b9b4d1a57e0ced3e45e. Branch feature/obs-013.1-lorebook-foundation. See [task](tasks/OBS-013.1.md) and [Phase 4 plan](PHASE_4_PLAN.md). Pure bounded decoding, typed source-scoped entries, diagnostics and structural export/reimport tests for standalone and embedded books. Inert only; no activation, persistence/UI, new dependencies or provider calls. Earlier dispatch lines historical; OBS-013.1 only active task.

## OBS-013.2 — Lorebook Studio
PREPARED only; feature/obs-013.2-lorebook-studio. Versioned inert library, editor, staged exchange, explicit revision bindings; see task. No activation or prompt integration. Reference Library setup owner-side pending. Earlier dispatch notes historical; no active task.
