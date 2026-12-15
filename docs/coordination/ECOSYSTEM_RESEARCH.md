# Ecosystem research — 2026-12-14
Coordinator's prior public documentation research, not an independent code audit, benchmark reproduction or license clearance. Links are research leads; revalidate exact revision, license, security and actual implementation before any adoption. No code copying or external services authorized. Not all are SillyTavern forks.
| Reference | Idea to evaluate | Candidate phase |
| --- | --- | --- |
| https://github.com/yantrikos/chronicler | Audience-filtered knowledge, fact versus inference provenance; shared narrator still may infer secrets | Memory/World |
| https://github.com/Arczium/ST-Message-Chunker | Chunk-based history retention to stabilize cache prefix; measure provider-specific effects, preserve complete turns and budget | Context optimization |
| https://github.com/lambdadb/SillyMemory | Hybrid retrieval, reranking without extra generative calls; benchmark claims not independently reproduced, external service not assumed acceptable | Memory |
| https://github.com/Amakurai/dsh-liketavern | BM25 and reversible narrative state deltas; evaluate against accepted branch lineage | World/Memory |
| https://github.com/I-Sereya-I/Lumiverse | Reusable activation profiles and explicit precedence, immutable revision adaptation | Future preset UX |
| https://github.com/NemoVonNirgend/NemoPresetExt | Prompt grouping and navigation | Future polish |
| https://github.com/Cless-Aurion/Prompt-Modules | Reusable modules, explicit revisions and structural safeguards | Future preset UX |
| https://github.com/Pasta-Devs/Marinara-Engine | Optional specialized agents, prefer deterministic or OMP-derived updates first | World/Memory |
| https://github.com/platberlitz/Neconyan | Mobile packaging without Termux; verify platform approach later | Desktop/mobile |
| https://github.com/SillyBunnyTeam/SillyBunny | Onboarding and interface organization; no Bun migration planned | Polish |
## Proposed research gates, not current tasks
Evaluate cache-aware retention before full memory implementation with offline deterministic fixtures and separate authorization for any live comparison. Measure token budget, prefix stability, retrieval accuracy, narrative continuity and latency; no guaranteed cache benefit. Memory records should carry accepted branch/turn provenance, fact/inference status, audience, temporal validity and retrieval budget. Never treat unaccepted alternatives or unverified tracker claims as canonical. Consider local textual retrieval before optional embeddings or auxiliary inference; no new external dependency without approval. Reusable module profiles need explicit precedence and immutable revision semantics. Bundle warning (504.70 kB minified) motivates measured performance audit, not arbitrary chunk splitting. No additions to OBS-006 scope.

## Second research pass — product inspiration and user feedback (2026-12-14)
Consolidated from the coordinator's preceding public-documentation research and owner discussion. These are research leads, not newly revalidated repositories, independent benchmarks, license clearance or implementation authorizations. Keep native architecture; no copying extensions or importing their dependencies/assets. Personal identities and private conversation examples omitted from public coordination.

| Reference | Candidate idea | Placement |
| --- | --- | --- |
| https://github.com/SillyTavern/SillyTavern-Timelines | Visual branch graph, checkpoints and message previews; use actual immutable ancestry rather than equal-text heuristics | Later conversation navigation |
| https://github.com/aikohanasaki/SillyTavern-MemoryBooks | Editable memory collection, explicit source references | Memory Studio |
| https://github.com/qvink/SillyTavern-MessageSummarize | Message-associated summaries and source traceability | Context/Memory |
| https://github.com/Lodactio/Extension-Summaryception | Hierarchical compression; guard against summary drift and retain original evidence | Context optimization |
| https://github.com/SillyTavern/Extension-Notebook | Private player notes, separate from prompt-injected memory | Future quality of life |
| https://github.com/Samueras/GuidedGenerations-Extension | Explicit narrative guidance and input assistance | Director Mode / Writing Assistant |
| https://github.com/aikohanasaki/SillyTavern-LorebookOrdering | Per-book priority and budget | Compatibility |
| https://github.com/aikohanasaki/SillyTavern-WorldInfoInfo | Explain activation and exclusion in Inspector | Compatibility |
| https://github.com/aikohanasaki/SillyTavern-WorldInfoLocks | Explicit conversation/character bindings | Compatibility |
| https://github.com/l1kiru/SillyTavern-ScenePulseN | Structured trackers in main generation or optional auxiliary extraction, report history | World/Memory |
| https://github.com/DangerDaza/Dooms-Enhancement-Suite | Scene cast and visual character identity; per-speaker colors only with reliable attribution | Appearance / World |
| https://docs.sillytavern.app/extensions/translation/ | Input assistance and reversible display translation | Writing Assistant |
| https://github.com/bmen25124/SillyTavern-Magic-Translation | Optional model-based translation | Writing Assistant |
| https://github.com/languagetool-org/languagetool | Candidate grammar engine, not an ST extension; evaluate local resource cost, language support and license | Writing Assistant feasibility |
| https://github.com/XaYS-101/Theme-Studio-Silly-Tavern | Visual palette editor, preview and profile snapshots, candidate image palette extraction | Appearance |
| https://github.com/Bronya-Rand/Prome-VN-Extension | Visual novel mode and sprites | Later immersion |
| https://github.com/mokimoko/SillyTavern-UIBedazzler | Visual personalization | Appearance inspiration |
| https://github.com/SillyTavern/Extension-Audio | Ambient audio | Later immersion |
| https://github.com/SillyTavern/Extension-Blip | Optional text effects and sounds | Later immersion |
| https://github.com/IceFog72/SillyTavern-ProbablyTooManyTabs | Workspace organization | Later polish |
| https://github.com/tjalis/Mundi | Deterministic world simulation separate from narrative generation | World Engine |
| https://github.com/tavern-rpg-suite | Modular RPG mechanics and journals | World Engine |
| https://github.com/aikohanasaki/SillyTavern-Bookmarks | Named narrative moments, navigation | Later conversation navigation |

### Design synthesis
- Appearance: built-in immutable themes, duplicate/edit custom profiles, basic/advanced controls, independent dialogue/narration/emphasis/user colors, bounded deterministic quote-span formatting in prose including mixed paragraphs. No guessed speaker or thought attribution; preserve raw text, code, OMP fields and streaming semantics. Consider safe validated JSON profile exchange, local background assets and per-campaign overrides only after preference/storage audit. Never import arbitrary CSS/JS, external URLs or credentials. Test contrast, RTL, mobile, reset/migration and preference consistency.
- Writing: native composer spellcheck first; investigate explicit on-demand local grammar engine and optional separately authorized auxiliary model. Preview original versus corrected, individual acceptance, undo, explanation language independent of writing language, protected names/markup/commands, custom dictionary. Never auto-send, mutate narrative history or transmit chat/credentials unnecessarily. Optional display translation preserves original stored text and prompt. No automatic extra inference; auxiliary provider, data disclosure, review/authorization, stale-draft and failure semantics require separate design. Learning statistics, natural rewrite and translation may be later increments rather than initial scope.
- Manual Chat Memory: editable versioned user-authored summary, enable/disable, inspect actual prompt placement and token budget, explicit save, protected from automatic overwrite. Branch-local inheritance at fork/checkpoint and reversible revision policy require audit; no leakage between divergent branches. Distinguish narrative facts from style instructions, direction and private notes. Treat as untrusted user context, not system-level security instructions. Budget reserve and explicit exclusion/overflow policy; no silent truncation or dropping. No extra model call required. Integrate into future Memory Studio rather than parallel independent store.
- Context: local deterministic retention/lexical retrieval first; evaluate chunking, hierarchical summaries with original evidence, cache prefix stability and optional semantic retrieval. Preserve complete turns, accepted ancestry, provenance, budget and private-data boundaries. No guaranteed token or latency savings. Summary generation optional and separately authorized.
- World: Narrative, RPG Lite and World Simulation as candidate modes. Deterministic numeric rules and reversible state transitions; model proposes narrative and claims, validated rules decide authoritative mutations. Existing dashboard remains read-only. NPC facts/knowledge, relationships and goals with source/audience/temporal validity. OMP continuity only a candidate source, not automatic truth. Optional auxiliary agents never default per-turn cost.
- Compatibility: Author's Note (style/pacing) separate from memory (history) and Director Mode (explicit temporary instruction). Define exact injection position, lifetime, precedence, context budget and rollback/retry semantics before implementation. Lorebook activation simulator and Inspector explanations.
- Later quality of life: bookmarks, private notes never injected, quick reply buttons, content search, story export, branch timeline, character-specific generation profiles. Later optional immersion: local audio, visual novel, voice, palette extraction, image generation and permission-isolated SDK. No automatic external generation/events.

### Prioritized technical study
Summaryception, SillyMemory, ScenePulseN, Mundi, Timelines and Theme Studio are leading candidates for future targeted code/design audits. Revalidate repository availability, exact revision, actual feature behavior, licenses and data flows before adoption. No new source code, runtime dependencies or network service approval in this document.

## Writing Assistant technical shortlist (2026-12-14)
Public documentation review, no installation, code audit or quality benchmark. Harper (https://github.com/Automattic/harper; https://writewithharper.com/docs/harperjs; https://writewithharper.com/docs/harperjs/linting; https://writewithharper.com/docs/harperjs/node) is English-focused, Rust/WASM, Apache-2.0 upstream, local JS/TS API with lint spans/suggestions/rule configuration and imported words; docs describe API early access. Verify exact pinned package, licenses including data, transitive code, local binary loading, offset semantics and real grammar quality. LanguageTool (https://github.com/languagetool-org/languagetool; https://dev.languagetool.org/http-server) supports multiple languages and local Java HTTP service; defer extra runtime. nspell (https://github.com/wooorm/nspell) candidate spelling-only fallback requiring dictionary/license review, not grammar equivalent. Browser spellcheck can send text to third parties depending on browser settings (https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/spellcheck); explicit opt-in only, no guaranteed offline claim. NovelMode (https://github.com/LenAnderson/SillyTavern-NovelMode) offers LanguageTool integration as UX inspiration. Existing CSP default-src self with no wasm-unsafe-eval; no relaxing policy. Prefer evaluating Node LocalLinter in bounded host worker with local binary, no outbound requests, existing authenticated loopback boundary. No exact version, quality, package size or performance established; synthetic offline feasibility gate before implementation. No generative API, remote proofreading or telemetry in initial task.
