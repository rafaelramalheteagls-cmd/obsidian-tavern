# Decision log

**2026-12-10 · Phase 0.** Mandates come from the project brief. Recommendations are planning proposals. None of the proposed dependencies has been installed or locked. This is the historical proposal. The dated review below governs implementation.

## Mandates

| ID | Constraint | Consequence |
| --- | --- | --- |
| M01 | Independent local-first project | No fork, shared writable data root or changes to the existing ecosystem. Keep original work and licensed inputs traceable. |
| M02 | Chat Completion priority and replaceable providers | A provider-neutral message plan and server-only credentials are architectural boundaries. |
| M03 | English engineering artifacts, internationalization readiness and headless testing | Stable IDs, translated views, pure engines and isolated fixtures. |
| M04 | Documentation-only Phase 0 | No application skeleton, dependency files, runnable fixtures, packaging or Phase 1 work without explicit approval. No push without authorization. |

## Architecture proposals

| ID | Recommendation and reason | Cost, alternative and review trigger |
| --- | --- | --- |
| A01 | Local modular monolith with a headless service. A single owner simplifies offline operation and atomic updates. | More in-process coordination. Split processes only for demonstrated isolation, packaging or workload needs. Microservices would add deployment and recovery obligations. |
| A02 | Immutable revision tree, explicit derivation links, branch heads and snapshots. Replacements can be recovered and tested. | Higher storage cost than an editable transcript. Evaluate delta compression after measuring restore time. Full event sourcing would require durable replay of every reducer. |
| A03 | Commit accepted output, state and job intent in one transaction. Filter reads by lineage independently of invalidation jobs. | More guard checks than a mutable current state. Keep them unless a proven equivalent invariant replaces them. |
| A04 | Separate deterministic prompt planning, provider mapping and world reduction. | Requires explicit DTOs and traces. A universal provider-specific prompt string would lose role and provenance information. |
| A05 | Preserve safe original formats and adapt to a native schema. Keep executable imports inert by default. | Extra storage and lower initial behavioral coverage. A drop-in extension runtime would add security and licensing exposure. |
| A06 | Deliver a headless and minimal web slice first. Retain Electron as the desktop candidate and defer packaging. | Desktop integration risk remains. Revisit early if the selected vault or SQLite binding cannot be packaged safely. |

## Evaluation of the entire proposed stack

Criteria are local operation, testability, security boundaries, maintenance cost, packaging and portability. Alternatives are options to reconsider, with no silent substitutions. Linked documentation supports feature identification. The tradeoffs and timing are recommendations.

| Proposed technology | Recommendation and reason | Credible alternative and decision trigger |
| --- | --- | --- |
| [TypeScript](https://www.typescriptlang.org/docs/handbook/intro.html) | Keep strict types for contracts, exhaustive generation outcomes and ID separation. Runtime input still needs validation. | JavaScript with checked JSDoc reduces compilation overhead but weakens consistency for a large domain. Revisit only if tooling blocks deployment. |
| [React](https://react.dev/learn/thinking-in-react) | Keep for a composer, timeline and alternative views. Isolate frequently updated text to control rerenders. | Vue offers a different reactivity model. Compare with long histories if rendering or team familiarity becomes limiting. |
| [Vite](https://vite.dev/guide/) | Keep for local development and static UI builds. Keep client environment injection free of secrets. | A direct bundler setup gives tighter packaging control at higher maintenance cost. Revisit for reproducible offline builds if needed. |
| [Node.js](https://nodejs.org/en/learn/getting-started/introduction-to-nodejs) | Keep as the headless runtime. Shared language and cancellable I/O simplify testing. Move CPU-heavy parsing off the request loop. | Rust offers stronger isolation for selected native work with additional toolchains and bindings. Require measured bottlenecks or security needs. |
| [Fastify](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/) | Keep as a thin server boundary for validation, lifecycle and streaming. Use trusted schemas only. | Node HTTP reduces dependencies but shifts validation, errors and stream cleanup to the project. Reassess if framework integration dominates the service. |
| [Electron](https://www.electronjs.org/docs/latest/tutorial/security) | Retain for later desktop delivery and a common renderer. Budget for binary size, update cadence and strict process isolation. | Tauri can reduce bundled runtime cost, with Rust and system-webview variability. Evaluate on target operating systems before changing. |
| [SQLite](https://www.sqlite.org/wal.html) | Keep as a transactional local store for paths, snapshots and jobs. Verify the embedded engine, single-writer behavior and recovery. | JSONL is useful interchange but lacks multi-record publication. PostgreSQL would suit a future shared deployment with additional operations. |
| [Zod](https://zod.dev/basics) | Keep for runtime DTO and import validation with inferred types. Ensure one authoritative contract and test response serialization separately. | JSON Schema with TypeBox/Ajv may reduce Fastify schema bridging. Compare error fidelity, schema drift and performance before adopting either integration. |
| [Zustand](https://github.com/pmndrs/zustand) | Retain as optional web-only state for view selection and transient streams. Avoid duplicating durable narrative state. | React reducer and context suffice for a small view. Add the proposed store when cross-view updates justify it. |
| [Tailwind CSS](https://tailwindcss.com/docs/detecting-classes-in-source-files) | Retain for the interface with design tokens, logical spacing and statically discoverable classes. Avoid class names derived from imported text. | CSS Modules simplify independent style ownership. Revisit if accessibility, themes or localization produce excessive utility duplication. |
| [pnpm Workspaces](https://pnpm.io/workspaces) | Keep a shared lockfile and explicit workspace dependencies. Enforce graph constraints separately. | npm workspaces reduce extra tooling. Test packaging and isolated dependency resolution before reconsidering. |
| [Vitest](https://vitest.dev/guide/) | Keep for fast pure-engine, contract and temporary database tests in Node. Avoid implicit browser globals. | The Node test runner reduces dependencies. Compare TypeScript and fixture workflow if test infrastructure becomes costly. |
| [Playwright](https://playwright.dev/docs/intro) | Keep for a small real-browser suite. [Electron automation](https://playwright.dev/docs/api/class-electron) is experimental, so retain separate packaged smoke checks. | WebDriver-based desktop automation can cover platform-specific gaps but adds setup and driver maintenance. |

## Open decisions and defaults for planning

| ID | Decision still needed | Proposed default and point of resolution |
| --- | --- | --- |
| O1 | Distribution license, dependency approval and fixture rights | Keep private. Select the license before external distribution and clear each asset before inclusion. |
| O2 | Node, pnpm, Electron and SQLite binding/version combination | Before installing, compare supported versions, native ABI, packaged runtime, backups, foreign keys and WAL fixes. Pin a tested combination. |
| O3 | First supported desktop OS, vault backend, encryption and retention policy | Use fake credentials and disposable data initially. Test host provisioning, weak-backend refusal and rotation before live use. |
| O4 | First real model, tokenizer, context fallback and capability overrides | Use an explicitly bounded fake profile. Require fixture or controlled evidence before enabling a real profile. |
| O5 | Native tracker schema, trust and acceptance policy for ambiguous outputs | Start with a synthetic typed fact and explicit selection. Review full snapshot versus delta semantics, missing fields and user reconciliation before a broad protocol. |
| O6 | Exact legacy macro, group, regex and mixed-role compatibility targets | Preserve inertly. Choose an approved baseline and measure ambiguous behavior before enabling emulation. |
| O7 | Summary policy, vector index, snapshot compaction and performance targets | Start with lineage-filtered evidence and simple snapshots. Measure representative long conversations and restore latency before adding an index or pruning. |
| O8 | Laboratory exchange format and canonical preset | Keep fixtures independent until both projects agree on versioned metadata, permitted samples and review criteria. |

Promote a recommendation only after recording scope, owner approval where required, evidence, migration impact and rollback options. Preserve earlier decisions with their dates when superseded.

## 2026-12-10 · Approved Phase 0 review

The owner approved A01–A06 and authorized Phase 1 after a dedicated amendment commit. The earlier M04 stop was observed and is superseded by a stop after Phase 1. Keep the repository private and defer distribution licensing. Windows is the initial environment.

- **A07** replaces unconditional reasoning disposal with the five [gateway policies](PROVIDER_GATEWAY.md). Only Disabled operates in this slice.
- **A08** supersedes edit-only salvage with four [explicit partial actions](DATA_MODEL.md) under the same publication guards.
- **A09** replaces the grouped future phases with the [granular roadmap](ROADMAP.md). Keep all six Phase 1 steps and AC1–AC8. Phase 1.1 requires separate approval and bounded synthetic validation.
- **A10** keeps Local Only as the default and sole current deployment. Future LAN Access requires the [device and transport controls](SECURITY.md). No production Electron build or LAN listener in Phase 1.

## Phase 1 step 1 · Windows runtime

O2 for the offline server is resolved with Node 24.24.0 LTS, pnpm 11.25.0 and the bundled SQLite 3.54.1. The preinstalled 24.12.0 exposed SQLite 3.50.4. The workspace-local pin avoids changing the OS installation and provides the WAL fix and native backup capabilities. Use the built-in node:sqlite binding behind the repository port to avoid native addon build scripts. Its API stability is tracked separately from the stable Node and SQLite releases. Recheck it before runtime upgrades and Electron packaging. See [Node releases](https://nodejs.org/en/about/previous-releases), [SQLite API](https://nodejs.org/api/sqlite.html), [pnpm compatibility](https://pnpm.io/installation) and [installed dependency inventory](DEPENDENCIES.md).

Use the pinned TypeScript compiler and Oxc parser for import checks. Tests run in isolated processes with temporary roots and loopback-only networking. Browser tests use managed Playwright Chromium or an explicitly selected local Chromium executable. Keep dependency setup separate from offline acceptance.

## 2026-12-10 · Phase 1.1 source review before implementation

Reviewed commit cace46a. All seven findings are confirmed, with these scope clarifications.

| Evidence | Finding and disposition |
| --- | --- |
| packages/database/src/index.ts, SqliteRepository.write | load and validate traverse the complete state. Only changed records are written. Leave persistence unchanged. Before Phase 6 benchmark p50/p95 write, read, startup and recovery latency, peak memory and disk growth on 1k, 10k and 100k revisions with sibling branches and delayed jobs. Require a reviewed performance budget and compare any incremental approach against repository parity tests. |
| packages/provider-gateway/src/index.ts, cap | The two original adapters have fixed capabilities. Retain them and derive production limits from validated profile revisions. |
| apps/server/src/planner.ts, plan | Output is fixed at 512 even though the gateway ceiling is 1024. Separate a profile's configured reservation from the demo default. |
| packages/core/src/index.ts, messageCost | UTF-8 byte length divided by three with framing is an estimate. Inject a counter and keep reported usage separate. |
| packages/provider-gateway/src/index.ts, frames | Streaming requires DONE and ended choices. Nonstreaming bypasses DONE. Permit clean EOF only with explicit policy and sufficient per-choice evidence. |
| Same file, LoopbackGateway.run | Exposed fields signal presence without content. Inline markers have no parser. Add opt-in per-choice filtering without interpreting arbitrary markup. |
| apps/server/src/http.ts, session | One-use pairing and 12-hour expiration exist without renewal. Keep the restart fallback and allow explicit renewal of a valid authenticated session. |

The owner authorized the foundation only. No live provider discovery, inference, connection probes, paid requests or LAN exposure. Keep synthetic and production trust paths separate.

## 2026-12-10 · Profile and credential boundaries

Choose Windows DPAPI CurrentUser over a Credential Manager generic entry. Both rely on the user's Windows security boundary. DPAPI lets a private root contain independently removable, destination-bound records and supports isolated tests with built-in PowerShell and .NET. Credential Manager would centralize management but requires a second naming and native interop layer. The record filename hashes the serialized UUID and approved base. The same bytes supply additional entropy for encryption. This binding is public metadata. Windows account protection provides confidentiality. See [Microsoft ProtectedData](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.protecteddata).

Keep the browser outside provisioning and grant issuance. The server can compose a production gateway from the selected, validated snapshot. Recheck the snapshot before unlocking. A host must authorize a specific operation and issue one grant per adapter. The host remains trusted. Use direct [Node HTTPS](https://nodejs.org/api/https.html) with a vetted IPv4 address, original TLS server name and Host, no shared agent and no redirect handling. Reject alternate spellings and ports. This narrows supported destinations and avoids a second DNS lookup at connection time. IPv6-only, proxy-dependent and nonstandard-port providers remain unsupported.

The opt-in `finish-eof` compatibility policy models a provider that closes cleanly after framed terminal reasons for every choice. No vendor is assigned this policy without evidence. The default requires `[DONE]`. Separate fields and selected inline spans produce presence signals only. Durable reasoning and opaque-state replay remain disabled.


## 2026-12-10 · Phase 1.3 owner authorization and recovery

Keep demo, supervised review and reusable owner consent distinct. A paired browser sees a public version identifier and limits. Each deliberate request must match that version and the saved profile. The host rechecks the DPAPI ciphertext fingerprint, guard, operation and budget, then uses one internal permit bound to the compiled body. Saving a profile or changing selection conservatively revokes consent. No polling, automatic retries or fallback. A remembered grant is opt-in and rewritten before dispatch. Its local counters cannot establish a provider bill or resist a privileged rollback of local files.

Continue using immutable branch revisions. Completed alternatives and recoverable partials remain private candidates pending a decision. Prefixes use the original pre-response revision. Impersonation yields an editable draft only. A new pairing does not adopt old session candidates. Exposed textual reasoning can use a separate, explicitly enabled temporary display. No reasoning store was added.

Preserve the SQLite format. Only the built-in additive estimator can subtract individual trimmed message costs. Other counters must recount. Track application-level timings before considering incremental writes, pagination or virtualization. Require real browser captures and per-image reproduction notes under the development workflow.


## 2026-12-10 · Phase 2.2 local character records and images

Keep character heads, immutable revision history and collections on the existing SQLite connection in separate tables. New chronicles pin one character revision at creation. Subsequent edits affect only new chronicles. Character kinds are library labels. An explicit prompt field list excludes notes, embedded lorebook data and extensions.

Use Sharp 0.35.6 with the pinned Windows x64 binary to fully decode and normalize still PNG, JPEG and WebP files. This adds a server-only dependency because the host must verify decoded pixels before serving content. Store content-addressed, metadata-free WebP files beside the SQLite database. Saved historical image references take precedence over cleanup. The installed packages and licenses are recorded in the [dependency inventory](DEPENDENCIES.md). Review bundled library licensing before distribution. [Sharp installation and platform support](https://sharp.pixelplumbing.com/install/)


## 2026-12-10 · Phase 2.3 persona resolution

Resolve an active persona for a new chronicle in session override, campaign default, global default order. Skip missing or archived entries. Persist the chosen revision and source on the chronicle, including explicit absence when no persona resolves. Archived revisions remain readable by chronicles already bound to them. Legacy chronicles and the untouched ferry sample keep their earlier prompt projection.

Expose session and campaign inputs in the application service for Phase 2.4. The Persona Manager configures the global default. The persona prompt projection includes name, description, background, appearance and personality. Tags, private notes and avatar references remain local.


## 2026-12-10 · Phase 2.4 campaign and session provenance

Use the existing story ID as the session ID. Keep campaign membership and title separate from immutable narrative records. Store an immutable configuration revision when a session is created or its character or persona changes. Every new attempt pins the active configuration. Partial resumption retains the source attempt's configuration. A reviewed prompt is checked against the configuration again before dispatch. Legacy attempts keep their original story bindings, and migration adds a baseline configuration without rewriting them.

Campaign defaults are exact revisions for new sessions. Session selections can override those defaults. Capture the opening text at session creation and retain it across explicit revision changes. Campaign archives are read-only, and an active generation blocks archiving. Provider preference is local metadata and can be applied through the existing explicit profile selection. The campaign workflow uses a new remembered-grant file so pre-upgrade consent cannot reactivate.


## 2026-12-10 · Phase 2.5 card compatibility boundary

Keep structural card parsing in the compatibility package and image decoding in the host. Stage cards for explicit review. Store sanitized source metadata alongside the character revision and copy it when editing or duplicating. Imported overrides and unsupported features stay inert. Export a shareable projection with loss warnings. Re-encode PNG artwork so unrelated source metadata cannot leave the data root through card export. [Verified format scope](COMPATIBILITY_MATRIX.md#phase-25-card-boundaries)



## 2026-12-10 · Phase 2.6 appearance preferences

Extend the existing validated workspace preference document with allowlisted typography and visibility settings. Old documents keep their saved layout and receive defaults for the new fields. CSS applies local font stacks and discrete reading widths without loading external fonts or accepting raw CSS. Appearance and workspace resets affect their own controls and leave language, live disclosure and connection settings intact. Avatar and cover visibility governs reading and library views. Editing and import previews still show the local assets under review.



## 2026-12-10 · Phase 3.1 native preset boundary

Store preset heads and immutable full module/order snapshots in a separate SQLite aggregate. Bind exact revisions through existing campaign metadata and immutable session configurations. Keep the current planner and provider authorization path in place. The supplied Obsidian source is staged as bounded inert data and is excluded from the repository commit. Compatibility and Native planning share identifiers, orders and provider-independent output contracts. Defer macro evaluation, OMP parsing, React rendering and narrative effects to their named increments. [Phase 3 architecture](PRESET_ARCHITECTURE.md)

## 2026-12-10 · Phase 3.6 model revisions and context allocation

Store model capability and policy revisions in an atomic host-only document beside connection settings. Pins point to immutable revisions. Explicit session changes reuse the existing immutable configuration and attempt records. Keep credential binding and dispatch authority on the connection. Apply provider and model caps before accepting settings, projected messages and budgets. Count the final message sequence with a labeled estimator. Preserve the legacy path unless the owner selects a model profile or optional budget policy. Allow Adaptive omission of an authored optional module only when it is literal, nonstructural and independent. [Phase 3.6 report](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/PHASE_3_6_BUDGET_REPORT.md)

## 2026-12-11 · Phase 3.8 presentation and comparison

Keep Unified as the default OMP appearance. Persist Immersive in the existing workspace preferences and apply it at the renderer boundary. Both appearances consume the same parsed records and raw spans. The expanded module editor edits the ordinary shared draft and uses the same immutable save and stale-write checks.

Keep comparison on the guarded read-only Inspector path. Compare canonical and projected messages independently and label moves separately from content or role changes. Expose macro operation metadata, per-side budget shape and OMP contracts without promoting any comparison to a stored attempt. Keep the existing retention limits.

Run the Windows start script with the pinned Node executable. The launcher checks the executable version and bypasses the package-manager script runner for app start. Keep setup and installation as explicit steps. The owner validation command uses an exclusive directory and the pinned source hash, with a synthetic campaign and the default offline connection state. [Consolidation report](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/PHASE_3_8_CONSOLIDATION_REPORT.md)

## 2026-12-11 · Paired connection and credential setup

Accept a new API key only in a dedicated, bounded, paired same-origin submission. Return connection metadata and vault presence only. Preserve DPAPI CurrentUser protection, the existing profile and destination entropy, and the optional recovery script. Save encrypted changes atomically and invalidate the selected profile's live grant and pending approval on credential mutation. Require the old binding to be deleted before changing the base URL.

Allow saving a connection with an empty model while preparing or fetching its model ID. Chat review, authorization and dispatch require an explicit model. Use independent, expiring approvals for testing the models endpoint and fetching its model list. Both reuse the existing destination validation and transport with no inference. [API Connections hotfix](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/PHASE_3_API_USABILITY_HOTFIX.md)

## 2026-12-11 · Ordinary Connect and optional limits

The Connect action authorizes the saved profile after explicit billing consent. A regular connection enables the supported operations with unrestricted cumulative requests, cumulative estimated tokens and duration. Represent each unrestricted value as null. Keep per-request compilation, dispatch authorization, output limits and timeouts on their existing paths. Only an explicit user request can reach the provider.

Use the existing DPAPI v4 record and validate its stored counters and settings on pairing. Keep matching legacy finite limits, expiry, operations and billing consent intact. Persist new access only after the owner opts into restart restoration. Disconnect removes the remembered authorization, and bound profile or credential changes require fresh consent.

Show connection state in the chat header and keep optional limits and per-message review in the advanced panel. Store the exposed reasoning choice as a Generation preference. Older records retain their prior transient reasoning choice until the owner sets the new preference. [Live Access hotfix](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/PHASE_3_LIVE_ACCESS_USABILITY_HOTFIX.md)

## 2026-12-11 · Stream envelopes and tracker completion

Use a separate 4 MiB SSE envelope limit because per-event metadata can exhaust 1 MiB during an ordinary stream. Keep 1 MiB for JSON, keep the frame, event, response-content and deadline bounds, and retain safe visible partials for explicit review. A bound failure continues to prevent automatic publication.

Allow explicit completion of one deterministically located missing category, and validate the whole assembled response. A bounded wrapper correction can separate otherwise valid Continuity records. Keep the provider-visible patch, preserve the previous revision and decline repair when it would leave duplicate exact facts. [Phase 3.9 report](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/PHASE_3_9_RELIABILITY_POLISH_REPORT.md)

## 2026-12-15 · Local draft spelling (OBS-010.1)

Use a disposable browser worker with nspell and separate local VERO and SCOWL dictionaries. The feasibility probe ruled out eager expansion of the full Brazilian Portuguese dictionary. Select relevant affix roots for this draft at runtime and disclose reduced suggestion coverage. Accept cold starts in exchange for releasing the draft and vocabulary after each check. Keep protected words in tab memory. No host proofreading API, provider or preference writes. [Measurements and redistribution terms](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/coordination/reports/codex/OBS-010.1-report.md)

## 2026-12-15 · Manual chat memory (OBS-011)

Store one optional branch-scoped memory change per immutable session configuration. Resolve the latest change for that branch along the pinned configuration lineage. Each save adds at most one 8,000 UTF-16-unit text value. Disable and clear append revisions, so earlier values remain in the local database and backups under existing configuration retention and recovery rules. SQLite needs no schema migration.

Compile an eligible entry as a single literal state block outside history placement and the Continue prefix. The request retains it within the existing budget or compilation blocks before dispatch. Save checks the session configuration and branch guard in one transaction. Preparation binds the configuration and actual operation base to the inspected memory provenance and verifies the prepared payload at dispatch. The Prompt Inspector keeps local visibility and omits memory-bearing message content from copy and export.

## 2026-12-16 · Reuse accepted chat history renders (OBS-012)

Reuse the accepted message elements while the view, controls and rendering inputs are stable. The controlled composer still updates immediately, and message actions invoke the current committed handlers so branch and generation guards remain in effect. The browser probe measured the change with the existing built app, pairing flow and a 1,000-message synthetic session. [OBS-012 report](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/coordination/reports/codex/OBS-012-report.md)

## 2026-12-16 · Lorebook Studio (OBS-013.2)

SQLite schema 6 adds a local library with normalized documents and immutable revisions. Each entry has an internal UUID independent of format IDs and position. An edit or historical revert preserves entry identity. A reviewed replacement matches explicit format IDs within the same dialect and assigns fresh IDs to entries without a match. Separate imports always receive new internal IDs. Archive updates a guarded library record and retains all revisions in the database and backups.

The Studio uses the existing 256 KiB World Info adapter for native standalone authoring, import, extraction and export. Imports require review and confirmation. The server discards the incoming bytes after staging the sanitized model. New entries start with disabled intent and order zero. Exports disclose sanitization and conversion losses, and fill missing fields with documented defaults after review. Character and session revisions each carry their own ordered list of exact library pins. New sessions begin without pins, and session configuration changes retain manual memory through existing lineage. The prompt compiler has no Lorebook Studio input. [Task specification](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/coordination/tasks/OBS-013.2.md)

## 2026-12-16 · Isolated display regex experiments (OBS-014.2A)

Keep the synthetic display service internal to apps/server. Reuse the inert compatibility projection. Only a disposable Node 24 worker compiles and matches a restricted Unicode expression. A single host lane owns admission, a three-job FIFO, cancellation and an absolute batch deadline including queue and startup. The parent waits for exit before committing output or starting another worker. No synchronous fallback, dynamic scripts, new packages or persistent state.

The worker receives only bounded text, patterns, flags and replacement tokens. Its environment and runtime arguments are empty. This isolates blocking computation but still shares process memory and native runtime failure modes. Heap and stack limits cannot guarantee process survival or real-time termination. Review stronger process containment before expanding the grammar or accepting live workloads. Actual display integration requires separately authorized consent and trusted revision binding. Prompt execution remains outside the profile. [Task specification](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/coordination/tasks/OBS-014.2A.md)

## 2026-12-16 · Disposable regex child process (OBS-014.2A.1)

Supersedes the OBS-014.2A worker transport. Both synthetic profiles now share one Node 24 child implementation and one bounded host queue. The host launches its own executable directly with fixed arguments, no shell, an empty requested environment, restricted file reads, string code generation disabled and interpreted regular expressions. It sends one bounded JSON request on stdin and accepts one validated reply only after a clean close. Timeout or cancellation discards the result and requests termination. The slot remains occupied until close, including after a failed kill.

A separate process isolates a native crash and permits broader JavaScript syntax. The v1 contract keeps its conservative limits. The opt-in synthetic v2 profile admits the pinned display workload with independent limits for admission, scan, trim, output and transport. [Dispatch](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/coordination/tasks/OBS-014.2A.1.md). No runtime integration or new dependency.

Windows process termination and Node permissions do not establish a hard memory or real-time guarantee. V8 heap settings do not cover all native allocations. No Windows Job Object or OS sandbox is installed. Reassess OS-enforced resource limits, trusted revision binding, explicit consent and safe inert rendering before considering real workloads. Prompt permission remains independent.

## 2026-12-17 · Lean v3.6 local verification provenance (OBS-OPT-002)

Keep the existing dependency-free wrapper and test runner. Bootstrap compares explicit dispatch inputs with local Git state and never uses task prose as authority. Record the branch, commit and tree at both ends of verification. Point full evidence at the latest started run so an incomplete replacement run cannot silently fall back to an earlier result. Review accepts exact clean tested identity and allows a single explicitly named, documentation-only handoff commit restricted to the task report and current state.

Provenance uses local Git and ignored run records. It does not attest to every transient working-tree state or to tampering with local evidence. Keep structured counts and run identity in the manifest, and omit raw reporter data and host paths. [Task specification](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/coordination/tasks/OBS-OPT-002.md)

## 2026-12-17 · Inert Regex Studio revisions (OBS-014.2B.1)

Keep an optional Studio snapshot and server-assigned authorship IDs on the immutable preset revision. The first edit starts from sanitized import data. Later edits use the Studio snapshot. The existing SQLite aggregate and expected-head transaction publish both module and Studio history together. No migration or automatic binding update is required.

Prompt guards read original source metadata, so replacing the imported array would change compilation even without regex execution. Leave that source and its provenance untouched. Only the Studio reader projects the separate snapshot. Accept ordered references, explicit removals and bounded field changes, resolving IDs against the selected revision on the server. Keep unprojectable rows out of the edit contract and preserve their ordering with protected rows.

## 2026-12-17 · Proposed interface rendering architecture (OBS-014.3B.1)

Reuse the bounded OMP parser, registry and fixed React elements for recognized presentation needs. Keep unsupported source visible as literal text and report compatibility losses. An isolated synthetic fixture evaluates the layout with no packaged entry point. Runtime and HTML activation remain subject to the existing security policy. [Interface rendering proposal](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/INTERFACE_RENDERING_DESIGN.md)

## 2026-12-17 · Hybrid rendering candidate (OBS-014.3B.2)

Retain narrative and native OMP. Evaluate opaque sandbox documents for passive preset panels, starting with semantic HTML. Author CSS depends on proving compatibility with the unchanged host CSP and zero network access. No dependency or activation approved. [Architecture decision](HYBRID_RENDERING_ARCHITECTURE.md)

## 2026-12-17 · Passive panel feasibility (OBS-014.3B.3A)

Keep opaque semantic fixtures as the next candidate pending owner approval. Chromium blocked inline CSS and attempted navigation even for a fragment. Require separate review of styled delivery while retaining broad CSS as the goal. [Evidence and proposed pins](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/HYBRID_RENDERING_FEASIBILITY.md)

## 2026-12-17 · Semantic islands experiment (OBS-014.3B.3B)

Pin parse5 8.1.1 with entities 9.0.0 (until 2026-12-30: 7.1.2 with 4.5.0, which could be made to hang) for an isolated worker only. Share one checked projection between DOM construction and opaque sandbox experiments. Keep narrative in React. Neither adapter is selected for production. Changes to parser versions require rechecking the tokenizer API, notices, limits and browser equivalence. [Revised scope](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/coordination/tasks/OBS-014.3B.3B.md)

## 2026-12-17 · CSS feasibility (OBS-014.3B.4A)

Use CSSTree 3.1.0 with the locked source-map-js 1.3.0 for the isolated test only. Structural selector and value checks justify its larger measured bundle over PostCSS core. Shadow CSSOM worked under the host CSP. The frame remains semantic-only. No production parser, backend or permanent CSS restrictions selected. [Evidence](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/evidence/obs-014.3b.4a/INDEX.md)

## 2026-12-17 · Experimental CSS worker (OBS-014.3B.4B)

Use pinned CSSTree 3.1.0 in the existing isolated projection worker, with mdn-data 2.12.2 and locked source-map-js 1.3.0. Explicit snapshot-bound CSS grants enable checked serialization into Shadow adopted sheets and inline CSSOM properties. Retain the semantic frame and unchanged host CSP. Limits are provisional. No production selection. [Evidence](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/blob/37ee48314110c8367692dfef2266d2ad4fec0629/docs/evidence/obs-014.3b.4b/INDEX.md)

## 2026-12-19 · Android app runs on the phone

Prioritize an installable Android app that runs the whole host on the device for online providers, replacing the Termux workflow, with the same features as Windows. Stage 1 separates host interfaces without behavior change; app shell, WASM SQLite and Keystore dependencies need approval before stage 2. Supersedes the carried rule that Android follows the World and Memory engines. [Plan](ANDROID.md)

## 2026-12-21 · Windows app without Electron

Package the existing local service with a small launcher and an Edge or Chrome app window, instead of adding Electron. This keeps the installer at about 34 MB and one host for the app and the checkout. Data stays outside the program folder. Supersedes the earlier Electron plan. [Operations](OPERATIONS.md#windows-installer)

## 2026-12-22 · The owner can erase chats and library items

History stays immutable in normal use, but the owner can permanently erase a whole chat or a library item after a confirmation. The unit is the chat with all its branches, so no remaining branch loses its ancestry. An item that a chat still uses is hidden, not erased, so the chat keeps working. [Data model](DATA_MODEL.md#erasing-chats-and-library-items)

## 2026-12-22 · No scripted replies in the app

The installed apps no longer answer with prewritten lines when no AI is connected: they looked like a broken or poor AI and did not match the character on screen. The app says that no AI is connected and offers to connect one, and an example story shows versions and branches. Scripted replies (`FakeGateway`) remain for tests and the practice commands; the app entries use `UnconnectedGateway`.

## 2026-12-23 · Automatic memory is offered, not imposed

Summaries, chapters and facts are written by the connected AI only after the owner accepts an offer that says how many extra requests it takes. Every record names the exact messages it came from and applies only on paths that contain them, so edits and branches need no cleanup, and all messages stay in the chat. Word search is used instead of embeddings: it needs no extra request or index. [Data model](DATA_MODEL.md#world-and-memory-rules)

## 2026-12-24 · Automatic copies stay on the device

The app copies the library once a day while it is open, in the format of the manual backup, and once more before a restore. Copies are plain files, not encrypted, in a folder outside the program. On Android they stay inside the app until the owner picks a folder, because access to shared storage must come from the owner. The app sends copies nowhere; sync between devices is a separate feature. [Operations](OPERATIONS.md#backup-from-the-app)

## Product direction carried from the pre-v5 coordination log

Process and merge records were retired with Lean v5; these product decisions remain in force unless the roadmap supersedes them.

- Tavern + Studio is the product shape: chat-first shell with retractable tools. TavernStudio is a UX reference for interaction concepts only, never copied code, assets or runtime.
- The scene dashboard is a read-only viewer of accepted active-branch reports until authoritative world state exists; it never promotes private knowledge into a public world report.
- Chat Markdown uses a conservative sanitized subset; full Markdown compatibility is not claimed.
- Android and desktop packaging share the core and the interface, with no platform-specific coupling. (The original order, after the World and Memory engines, was superseded by the 2026-12-19 and 2026-12-21 decisions above.)
- Creator tools (character, NPC, lorebook, persona, world) reuse per-task auxiliary authorization and require human review before publication.
- Compatibility work proceeds in bounded slices against the pinned SillyTavern reference; imported structures stay inert until explicitly enabled and surface conversion losses.
- Local upstream references live under the ignored `.tools/references` root at pinned commits, for read-only research only ([reference library](research/REFERENCE_LIBRARY.md)).
