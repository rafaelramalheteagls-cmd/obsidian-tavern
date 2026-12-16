# Consolidated roadmap
Status: proposed sequencing, not blanket implementation authorization.
- 3.9.2 Cross-platform stability: reproduce stream abort race, verify secure default launch, platform-specific vault tests and preference synchronization. Offline only.
- 3.10 Tavern Experience Redesign: Tavern + Studio, chat-first shell and retractable tools; quick connection/model/profile/generation/preset controls; message actions, smart scroll, safe Markdown, new conversation dialog, search, optional themes, responsive/accessibility polish. Read-only scene dashboard from accepted active-branch reports with provenance; no historical merge without defined semantics. Streaming preview explicitly provisional. Preserve existing display modes or migrate without loss.
- 4 Compatibility: lorebook activation and simulator, safe regex scopes with bounded/interruption-capable execution, macro parity with injected clock/seed, card/CHARX/JSONL imports and exports. Separate authorization required.
- 4.10 Data scalability and management: benchmark before repository optimization, bounded diagnostic retention, backup/restore UI; deletion requires explicit integrity design.
- 5 World Engine: authoritative branch-isolated state, inventory, relationships, quests, combat, dice.
- 6 Memory Engine: provenance, ancestry/audience, episodic and semantic retrieval, tokenizer evaluation.
- 7 Laboratory integration; 8 Creator Studio; 9 distribution; proposed later 10 immersion and 11 extension SDK.
References: SillyTavern, Marinara Engine, Lumiverse; independently implement ideas, review licensing, do not copy code/assets. Preserve OMP and gateway security.

## 2026-12-14 — Consolidated product backlog (owner-approved planning only)
OBS-001 and OBS-003 through OBS-007 integrated; OBS-008 prepared at 5b79f542dac20fda516779be00bacaf8c5fb09a0, execution deferred until manual owner resumption after quota renewal. Its exact branch and specification are unchanged.
- OBS-009 / 3.10.6 Appearance Studio: themes, reusable custom profiles, independent dialogue colors, typography and safe visual customization. Audit existing preferences first; profile exchange, local backgrounds and campaign overrides may require separate increments.
- OBS-010 / proposed 3.10.7 Writing Assistant: explicit composer spellcheck/grammar support, preview and user acceptance, optional learning explanations. Audit native/local options and auxiliary authorization before selecting implementation. Advanced translation and learning features may be deferred.
- OBS-011 / proposed 3.10.8 Manual Chat Memory: editable per-conversation/branch-aware user summary with revisions, prompt inclusion and budget visibility; protected from automatic memory updates. Requires separate contracts/persistence/compiler design, not merely UI. No automatic extraction or retrieval.
- OBS-012 / proposed 3.10.9 Final Polish (formerly proposed OBS-010 / 3.10.7): measured performance, accessibility, regression and practical release validation, including existing unresolved platform limitations.
- Phase 4 remains separately authorized: lorebook simulator/activation explanations, safe regex/macros, imports/exports, evaluate Author's Note semantics.
- Context optimization and 4.10 data scalability are proposed gates before full automatic memory; preserve original history, measure retention/retrieval/cache and costs. Exact sequencing subject to design review.
- Phase 5 World Engine and Phase 6 Memory Engine: deterministic reversible world state, optional modes, NPC knowledge boundaries, provenance-aware automatic memory and Memory Studio unified with manual memory.
- Later: visual timeline, bookmarks, private notes, director controls, content search, story export, multimedia and isolated extension SDK. Placement to be decided; no blanket authorization.
See ECOSYSTEM_RESEARCH.md second pass for candidate references and design constraints. No new implementation beyond existing OBS-008 authorization.

Current execution update: OBS-008 merged at cd17a47eec1d5d53b633e27fb2cffa49aeab0b24; OBS-009 Appearance Studio is the only authorized task. OBS-010 Writing Assistant, OBS-011 Manual Chat Memory and OBS-012 Final Polish remain planned. See tasks/OBS-009.md for the approved implementation boundaries; earlier quota-pause notes are historical.

Current execution update: OBS-009 merged at c310c0a9b891abcede13560006f920d41956eb93; OBS-010 prepared, paused until owner manually resumes and approves exact dependency/endpoint scope. OBS-011 and OBS-012 remain planned. See tasks/OBS-010.md. Background asset lifecycle, campaign appearance bindings and optional visual geometry remain future items.

## Current direction — 2026-12-15 (supersedes quota-pause/Harper and early Android proposals)
OBS-009 merged. OBS-010.1 Local Writing Engine authorized, OBS-010.2 Auxiliary AI Gateway and OBS-010.3 Advanced Writing Tools planned separately. Then OBS-011 Manual Chat Memory, OBS-012 Final Polish, Phase 4 Compatibility, Context Optimization, Phase 5 World Engine, Phase 6 Memory Engine, Phase 6.5 Android & Desktop Integration, Phase 7 Laboratory, Phase 8 Creator Studio, Phase 9 Release & Distribution. Each implementation slice requires owner authorization. Phase 6.5 targets standalone Android APK without Termux, Windows packaging, platform storage/vault/lifecycle, real device tests, reuse of shared core; no native implementation before Phase 6. Phase 8 includes Character Creator (character/group/world cards), NPC Creator (world schema and audience knowledge), Lorebook Creator/Analyzer (keywords, contradictions, budget and deterministic activation tests), Persona Creator; optional World Creator orchestrates reviewed proposals. Use task-specific contracts and independent authorization/budgets via future auxiliary service, never silently publish generated state. Writing, memory and creator operations must not automatically send full narrative context. No new engine or platform certification today.

2026-12-15 current dispatch: OBS-010.1 merged at 07943df0511312811aad720b11deeb3cf37bd08f; OBS-010.2 Auxiliary AI Gateway authorized as a narrow grammar-only first operation, with individual request review and authorization. OBS-010.3 Advanced Writing Tools planned separately, then OBS-011/012 and Phase 4. Phase 6.5 and Phase 8 plans unchanged. No native packaging or live verification now.

2026-12-15 current checkpoint: OBS-010.2 merged at ed3b72649c25ecf6439b3679bba607a998590e1c. OBS-010.3 prepared during quota pause, execution awaits manual owner resumption. Proposed learning explanations, natural writing and draft translation, context-preserving protected projection, persistent locale dictionary, streamlined individual approval. No persistent auxiliary authorization or automatic inference. OBS-011/012 and phases 4–9 unchanged, native Android/Desktop after Phase 6.

OBS-OPT-001 coordinator-only development tooling checkpoint before OBS-010.3; no change to product phase sequence. See LEAN_WORKFLOW.md and CURRENT_STATE.md; no automatic resume.

Current dispatch: OBS-010.3 AUTHORIZED after owner resumption; OBS-OPT-001 merged. OBS-011/012 and later phases remain deferred.

Current dispatch: OBS-010.3 merged via PR #13. OBS-011 Manual Chat Memory AUTHORIZED under Lean v3.3. OBS-012 and Phase 4+ deferred. Manual memory is not automatic memory or world state; branch/anchor-safe user-authored context, immutable pinning, explicit budget. Full Memory Studio remains Phase 6.

Current checkpoint: OBS-011 merged PR #14. OBS-012 Final Polish PREPARED under Lean v3.4, awaits owner dispatch. Phase 4+ unchanged and separately authorized. Measure product performance, accessibility and regression reliability rather than add features.

Current dispatch: OBS-012 Final Polish AUTHORIZED under Lean v3.4. Phase 4 and later remain deferred; separate authorization required.

Current checkpoint: OBS-012 merged via PR #15; planned Phase 3 scope complete. [Phase 4 staged plan](PHASE_4_PLAN.md) begins with OBS-013.1 inert World Info structural foundations, PREPARED pending owner dispatch. Remaining compatibility, context optimization, World/Memory, Android/Desktop, Laboratory, Creator and distribution remain separately authorized. No complete upstream parity or platform readiness claim.

Current dispatch: OBS-013.1 World Info structural foundations AUTHORIZED. All later compatibility slices and phases remain separately gated.

Current checkpoint: OBS-013.1 merged PR #16. OBS-013.2 Lorebook Studio PREPARED under Lean v3.4. Reference Library setup pending owner-side. Remaining activation and phases separately authorized.
