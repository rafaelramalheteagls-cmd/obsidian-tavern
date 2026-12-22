# Obsidian Tavern

An independent, local-first AI roleplay platform built around a modular Chat Completion engine, versioned conversations and persistent, branch-aware narrative history.

**Current development phase: Phase 4 — SillyTavern compatibility.** The planned Phase 3 experience and Obsidian Prompt Engine scope has been integrated. Phase 4 continues with the remaining migration formats (presets, SillyTavern groups, CHARX), lorebook follow-ups and native provider features.

**Recently integrated:** advanced SillyTavern lorebook activation (Lorebook Engine A.2), native Anthropic Messages and Gemini adapters, an opt-in long-campaign context profile, context budget diagnostics, card identity placeholders, SillyTavern persona migration and an opt-in Shadow memory pilot. Earlier: bulk SillyTavern migration (including conversations and swipes), simplified connections, loopback backends and experimental HTML/CSS chat panels.

## What Tavern supports today

- **Tavern workspace:** responsive chat-first interface with English and Brazilian Portuguese localization, conversation search, appearance profiles, independent dialogue colors, and narrative/structured-response views.
- **Conversations and characters:** persistent chronicles, characters, personas, alternatives, regeneration, Continue, Impersonate drafts, editing, branching and rollback. Accepted and unselected narrative paths remain isolated.
- **Obsidian Prompt Engine:** versioned presets and modules, explicit session bindings, native and compatibility compilation strategies, supported macros, model profiles, token budgeting and Prompt Inspector Pro with activation and provenance evidence.
- **Structured narrative:** OMP tracker and diegetic-schema presentation, read-only scene dashboards and explicitly reviewed recovery for supported tracker structures. These observations are not yet an authoritative persistent World Engine.
- **Lorebook Studio:** versioned local books, editor with advanced rules, reviewed import/export, immutable revision bindings, activation simulator and explicit session-level runtime activation. Lorebook Engine A.2 covers regex keys (linear-time matcher), secondary logic, recursion, probability, inclusion groups, sticky/cooldown/delay, generation triggers, extra scan sources and a configurable session budget. Binding or importing a book does not enable it. Entries can be limited to some characters, tags or personas, and can go with the author's note. Outlet positions and vector activation are preserved but inactive.
- **Writing and memory tools:** local spelling support, explicitly authorized auxiliary writing operations, and branch-aware user-authored manual memory. An opt-in Shadow memory pilot indexes narrative evidence for the local Inspector only; it never adds evidence to prompts. Automatic prompt memory and semantic retrieval remain planned.
- **Connections and privacy:** offline demo, OpenAI-compatible Chat Completion connections, native Anthropic Messages and Gemini adapters, host-side credential handling, simplified connection setup, streaming and cancellation. A ready profile is connected by default without recording billing consent the owner never gave; owner-chosen limits never widen to unlimited access.

## Quick start (Windows)

Start with [Windows setup, launch and recovery](docs/OPERATIONS.md). From PowerShell in the private checkout, run:

```powershell
.\tavern.cmd bootstrap
.\tavern.cmd install --frozen-lockfile
.\tavern.cmd run build
.\tavern.cmd start open
```

After installation, double-click **Start Tavern.cmd** for ordinary use. Alternatively, `.\tavern.cmd start` prints a single-use private pairing link; open it locally and never share it. Fresh installations start in offline demo without requiring a provider key.

Before sending a live request, configure and verify its destination and model. See the [Obsidian Engine user guide](docs/OBSIDIAN_USER_GUIDE.md) and [operations guide](docs/OPERATIONS.md) for setup, safety boundaries and recovery.

Windows is the primary verified development environment. The responsive web interface has desktop and narrow-viewport browser evidence; standalone Android and desktop packaging and broader platform validation are future work.

## Current roadmap

| Phase | Status and scope |
| --- | --- |
| 0–1.x · Research and foundation | Integrated: independent architecture, versioned history, offline demo and supervised live Chat Completion foundation. |
| 2 · Chat and characters | Integrated: character/persona management, chronicles and scoped card compatibility. |
| 3 · Obsidian Prompt Engine and Tavern experience | Planned scope integrated: preset/module workflows, prompt inspection, OMP presentation, scene dashboard, appearance, writing tools, manual memory and performance polish. Model-dependent behavior and platform validation remain limited. |
| **4 · Compatibility** | **In development:** advanced lorebook activation (Lorebook Engine A.2), regex projection and Regex Studio, card/chat/persona migration and identity placeholders integrated; group chats with replies in list order. Preset and group-chat migration, CHARX, remaining macros and lorebook follow-ups are pending. |
| 4.10 · Context optimization | Planned: measured scalability, budgeting and data-management improvements. |
| 5 · World Engine | Planned: validated, reversible world state, entity knowledge, inventory, relationships and quests. |
| 6 · Memory Engine | Planned: source-linked summaries, compaction and audience-aware retrieval. |
| 6.5 · Android and desktop | Planned: standalone packaging, platform storage, device validation and lifecycle. |
| 7–9 · Laboratory, Creator Studio and release | Planned: reviewed Laboratory exchange, creator tools and distribution. |

See the [product roadmap](docs/ROADMAP.md) for current priorities. GitHub merges establish what is integrated; historical phase plans, task contracts, reports and evidence are preserved in Git history and the [pre-v5 docs snapshot](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/tree/37ee48314110c8367692dfef2266d2ad4fec0629/docs).

## Architecture and compatibility

The local Node/Fastify service coordinates headless TypeScript engines and a replaceable provider gateway. A React client communicates over an authenticated loopback connection, and SQLite stores accepted revisions and immutable configuration lineage. Credentials stay in the trusted host. Imports are staged and do not grant execution permission.

SillyTavern is a behavioral and format reference, not an upstream runtime dependency. Obsidian Preset and Obsidian Laboratory remain independent projects with separate data and development cycles. Verified card, preset and World Info subsets are recorded in the [compatibility matrix](docs/COMPATIBILITY_MATRIX.md); full SillyTavern parity is not established. Arbitrary imported scripts, production regex transformations and complete format migration remain outside the integrated scope.

## Reading guide

| Question | Documents |
| --- | --- |
| What problem are we solving? | [Project vision](docs/PROJECT_VISION.md) · [Roadmap](docs/ROADMAP.md) |
| What was inspected? | [SillyTavern audit](docs/UPSTREAM_AUDIT.md) · [Obsidian references](docs/OBSIDIAN_REFERENCES.md) |
| How does the system fit together? | [Architecture](docs/ARCHITECTURE.md) · [Data model](docs/DATA_MODEL.md) · [Decision log and stack evaluation](docs/DECISIONS.md) |
| How does generation work? | [Prompt engine](docs/PROMPT_ENGINE.md) · [Preset architecture](docs/PRESET_ARCHITECTURE.md) · [Provider Gateway](docs/PROVIDER_GATEWAY.md) · [Message rendering](docs/HYBRID_RENDERING_ARCHITECTURE.md) |
| What can safely cross a boundary? | [Compatibility matrix](docs/COMPATIBILITY_MATRIX.md) · [Security and licensing](docs/SECURITY.md) |
| How is the project verified and operated? | [Test strategy](docs/TEST_STRATEGY.md) · [Operations](docs/OPERATIONS.md) · [Dependencies and licenses](docs/DEPENDENCIES.md) |

Read [AGENTS.md](AGENTS.md) before contributing. Verified facts in the audit and ecosystem record are scoped to the sources described there. Design documents contain proposals unless they identify a project mandate. No distribution license has been selected.
