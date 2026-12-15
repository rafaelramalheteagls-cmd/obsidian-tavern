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
