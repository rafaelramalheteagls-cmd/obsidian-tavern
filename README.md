# Obsidian Tavern

An independent, local-first AI roleplay platform built around a modular Chat Completion engine, versioned conversations and persistent, branch-aware narrative history.

**Current development phase: Phase 4 — SillyTavern compatibility.** The planned Phase 3 experience and Obsidian Prompt Engine scope has been integrated. Phase 4 extends lorebook support, regex compatibility, macro coverage and migration formats in reviewed increments.

**Latest integrated milestone:** OBS-014.2A — Isolated Regex Execution Engine ([PR #23](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/pull/23)). The latest local Windows offline regression reported 521 passing tests (440 Vitest and 81 Playwright), with no reported failures, skips or retries. Coordinator review was static; tests were not independently rerun. Regex execution remains an internal synthetic experiment, not an enabled chat feature.

## What Tavern supports today

- **Tavern workspace:** responsive chat-first interface with English and Brazilian Portuguese localization, conversation search, appearance profiles, independent dialogue colors, and narrative/structured-response views.
- **Conversations and characters:** persistent chronicles, characters, personas, alternatives, regeneration, Continue, Impersonate drafts, editing, branching and rollback. Accepted and unselected narrative paths remain isolated.
- **Obsidian Prompt Engine:** versioned presets and modules, explicit session bindings, native and compatibility compilation strategies, supported macros, model profiles, token budgeting and Prompt Inspector Pro with activation and provenance evidence.
- **Structured narrative:** OMP tracker and diegetic-schema presentation, read-only scene dashboards and explicitly reviewed recovery for supported tracker structures. These observations are not yet an authoritative persistent World Engine.
- **Lorebook Studio:** versioned local books, editor, reviewed import/export, immutable revision bindings, read-only activation simulator and explicit session-level runtime activation for the supported deterministic subset. Binding or importing a book does not enable it.
- **Writing and memory tools:** local spelling support, explicitly authorized auxiliary writing operations, and branch-aware user-authored manual memory. Automatic memory extraction and semantic retrieval remain planned.
- **Connections and privacy:** offline demo, OpenAI-compatible Chat Completion connections, host-side credential handling, separate live authorization, streaming and cancellation. Saving or selecting a profile does not contact a provider.

## Quick start (Windows)

Start with [Windows setup, launch and recovery](docs/OPERATIONS.md). From PowerShell in the private checkout, run:

```powershell
.\tavern.cmd bootstrap
.\tavern.cmd install --frozen-lockfile
.\tavern.cmd run build
.\tavern.cmd start open
```

After installation, double-click **Start Tavern.cmd** for ordinary use. Alternatively, `.\tavern.cmd start` prints a single-use private pairing link; open it locally and never share it. Fresh installations start in offline demo without requiring a provider key.

Before sending a live request, configure and verify its destination, model, cost and authorization. See the [Obsidian Engine user guide](docs/OBSIDIAN_USER_GUIDE.md), [Phase 1.3 report](docs/PHASE_1_3_REPORT.md) and [owner checklist](docs/PHASE_1_3_MANUAL_CHECKLIST.md) for the relevant operation and safety boundaries.

Windows is the primary verified development environment. The responsive web interface has desktop and narrow-viewport browser evidence; standalone Android and desktop packaging and broader platform validation are future work.

## Current roadmap

| Phase | Status and scope |
| --- | --- |
| 0–1.x · Research and foundation | Integrated: independent architecture, versioned history, offline demo and supervised live Chat Completion foundation. |
| 2 · Chat and characters | Integrated: character/persona management, chronicles and scoped card compatibility. |
| 3 · Obsidian Prompt Engine and Tavern experience | Planned scope integrated: preset/module workflows, prompt inspection, OMP presentation, scene dashboard, appearance, writing tools, manual memory and performance polish. Model-dependent behavior and platform validation remain limited. |
| **4 · Compatibility** | **In development:** basic World Info/lorebook workflow and supported runtime placement integrated; regex structural projection and isolated synthetic engine integrated. Expanded regex compatibility, Regex Studio/runtime integration, remaining macros and migration formats are still pending. |
| 4.10 · Context optimization | Planned: measured scalability, budgeting and data-management improvements. |
| 5 · World Engine | Planned: validated, reversible world state, entity knowledge, inventory, relationships and quests. |
| 6 · Memory Engine | Planned: source-linked summaries, compaction and audience-aware retrieval. |
| 6.5 · Android and desktop | Planned: standalone packaging, platform storage, device validation and lifecycle. |
| 7–9 · Laboratory, Creator Studio and release | Planned: reviewed Laboratory exchange, creator tools and distribution. |

See the [consolidated roadmap](docs/coordination/ROADMAP.md), [Phase 4 plan](docs/coordination/PHASE_4_PLAN.md) and [coordination status](docs/coordination/CURRENT_STATE.md) for scoped delivery details. Historical plans and reports describe their checkpoint; GitHub merges establish what is integrated.

## Architecture and compatibility

The local Node/Fastify service coordinates headless TypeScript engines and a replaceable provider gateway. A React client communicates over an authenticated loopback connection, and SQLite stores accepted revisions and immutable configuration lineage. Credentials stay in the trusted host. Imports are staged and do not grant execution permission.

SillyTavern is a behavioral and format reference, not an upstream runtime dependency. Obsidian Preset and Obsidian Laboratory remain independent projects with separate data and development cycles. Verified card, preset and World Info subsets are recorded in the [compatibility matrix](docs/COMPATIBILITY_MATRIX.md); full SillyTavern parity is not established. Arbitrary imported scripts, production regex transformations, advanced lore activation and complete format migration remain outside the integrated scope.

See the [lorebook runtime report](docs/coordination/reports/codex/OBS-013.3B.2-report.md), [desktop/mobile screenshots](docs/evidence/obs-013.3b2/INDEX.md) and the [isolated regex experiment report](docs/coordination/reports/codex/OBS-014.2A-report.md) for recent evidence and limitations.

## Reading guide

| Question | Documents |
| --- | --- |
| What problem are we solving? | [Project vision](docs/PROJECT_VISION.md) · [Requirements](docs/REQUIREMENTS.md) |
| What was inspected? | [SillyTavern audit](docs/UPSTREAM_AUDIT.md) · [Obsidian references](docs/OBSIDIAN_REFERENCES.md) |
| How does the system fit together? | [Architecture](docs/ARCHITECTURE.md) · [Data model](docs/DATA_MODEL.md) · [Decision log and stack evaluation](docs/DECISIONS.md) |
| How does generation work? | [Prompt engine](docs/PROMPT_ENGINE.md) · [Provider Gateway](docs/PROVIDER_GATEWAY.md) |
| What can safely cross a boundary? | [Compatibility matrix](docs/COMPATIBILITY_MATRIX.md) · [Security and licensing](docs/SECURITY.md) |
| How is the project verified and delivered? | [Test strategy](docs/TEST_STRATEGY.md) · [Roadmap and acceptance criteria](docs/ROADMAP.md) · [Phase 3 acceptance](docs/PHASE_3_FINAL_ACCEPTANCE.md) |

Read [AGENTS.md](AGENTS.md) before contributing. Verified facts in the audit and ecosystem record are scoped to the sources described there. Design documents contain proposals unless they identify a project mandate. No distribution license has been selected.
