# Obsidian Tavern

An independent, local-first AI roleplay platform built around a modular Chat Completion engine, versioned conversations and persistent, branch-aware narrative history.

**Current version: 0.1.26** ([changes](CHANGELOG.md)), for Windows (per-user installer) and Android (app that runs entirely on the phone). Work now follows the [product roadmap](docs/ROADMAP.md): an easy start for new users, then what SillyTavern users still miss. Group-chat and CHARX migration are still open.

**Recently integrated:** a chat that can remind the AI of the state of the story (experimental), long chats that open and scroll quickly, a notice instead of an empty app when the chats on the phone cannot be opened, much faster restore and import, a fix for chats that could be lost when the Android app was updated, a notice when a reply is ready, reading a message aloud, a picture gallery per character, the look of the chat, one tap for low reasoning when a model writes nothing, more lorebook entries per reply, Enter for a new line on phones, a scenario for one chat only, quick replies, a new version of a reply that follows a request, a persona per character, unsent text that is kept, the card of a character opened from its picture in the chat, changing the persona inside the chat, a second name for personas, sending a corrected message again, lorebooks chosen inside the chat that follow your edits, automatic copies of the whole library on Windows and Android, changing the model from the chat, Settings in tabs, automatic memory with summaries and facts you can review, translation of a message with one tap, the preset's own cards in tracker replies, the Obsidian preset as the default for new chats, trimming of old turns when the context is full, SillyTavern chat presets with their regex rules, for display and prompt, regex rules and instructions from character cards, group chats, deleting chats and library items, backup and restore inside the app, message search and chat export, author's note, lorebook filters, starter characters, Simple and Advanced modes, the Windows installer and the Android app. Earlier: native Anthropic Messages and Gemini adapters, advanced lorebook activation and bulk SillyTavern migration with conversations and swipes.

## What Tavern supports today

- **Tavern workspace:** responsive chat-first interface in English and Brazilian Portuguese, with a guided first run and two modes: Simple, the default on fresh installs, with chat, characters, personas, connections and the preset editor; and Advanced, which adds lorebooks, parameters, model profiles and the Inspector. Appearance profiles, independent dialogue colors, and narrative and structured-response views.
- **Conversations and characters:** characters, personas and campaigns, four starter characters, character drafts from a short description, alternatives, regeneration, Continue, Impersonate drafts, editing, branching and rollback. Accepted and unselected narrative paths remain isolated.
- **Group chats:** two to 16 characters in one chat, replying in list order or when asked, with one request per reply.
- **Your data:** automatic daily copies of the library while the app is open, one-file backup and restore, search in the text of messages, export of a chat as text or as a SillyTavern file, and deletion of chats, characters, personas, lorebooks and presets after a confirmation.
- **Prompt engine and Preset editor:** versioned presets and modules, explicit session bindings, native and compatibility compilation strategies, supported macros, model profiles, token budgeting and Prompt Inspector Pro with activation and provenance evidence.
- **Structured narrative:** OMP tracker and diegetic-schema presentation, read-only scene dashboards and explicitly reviewed recovery for supported tracker structures. A chat can also have the AI reminded of the state of the story (experimental, off by default), and the player can look at that state, correct it and add to it.
- **Lorebooks:** versioned local books, editor with advanced rules, reviewed import/export, immutable revision bindings, activation simulator and explicit session-level runtime activation. Lorebook Engine A.2 covers regex keys (linear-time matcher), secondary logic, recursion, probability, inclusion groups, sticky/cooldown/delay, generation triggers, extra scan sources and a configurable session budget. Binding or importing a book does not enable it. Entries can be limited to some characters, tags or personas, and can go with the author's note. Outlet positions and vector activation are preserved but inactive.
- **Writing and memory tools:** an author's note for each chat, local spelling support, explicitly authorized auxiliary writing operations, translation of a message for reading, and branch-aware user-authored manual memory. Automatic memory, offered once when a chat nearly fills the context, writes summaries, chapters and a list of facts that the owner can review, correct or turn off, and finds exact old passages by their words. A separate opt-in Shadow memory pilot indexes narrative evidence for the local Inspector only; it never adds evidence to prompts. Search by meaning remains planned.
- **Connections and privacy:** OpenAI-compatible Chat Completion connections, native Anthropic Messages and Gemini adapters, host-side credential handling, connection setup that loads the model list and suggests a model, changing the model from the chat with an estimated cost when the provider lists prices, streaming and cancellation. A ready profile is connected by default without recording billing consent the owner never gave; owner-chosen limits never widen to unlimited access.

## Quick start

**Windows app.** `pnpm package:windows` builds an installer that needs no administrator rights and keeps its data across updates ([details](docs/OPERATIONS.md#windows-installer)). It is not signed, and there is no public download yet.

**Android app.** It runs entirely on the phone and works with online providers only. Moving a whole SillyTavern folder works only on Windows for now; the phone imports single cards, lorebooks, personas and presets. Build and install it from the [Android guide](docs/ANDROID.md#building-the-app).

### From a checkout (Windows)

See [Windows setup, launch and recovery](docs/OPERATIONS.md). From PowerShell in the private checkout, run:

```powershell
.\tavern.cmd bootstrap
.\tavern.cmd install --frozen-lockfile
.\tavern.cmd run build
.\tavern.cmd start open
```

After installation, double-click **Start Tavern.cmd** for ordinary use. Alternatively, `.\tavern.cmd start` prints a single-use private pairing link; open it locally and never share it. Fresh installations open without requiring a provider key.

Before sending a live request, configure and verify its destination and model. See the [Preset editor user guide](docs/OBSIDIAN_USER_GUIDE.md) and [operations guide](docs/OPERATIONS.md) for setup, safety boundaries and recovery.

Windows is the primary verified development environment. The Android app has been used on one phone, a Galaxy A56, and on an emulator; other devices and providers have less evidence.

## Current roadmap

| Phase | Status and scope |
| --- | --- |
| 0–1.x · Research and foundation | Integrated: independent architecture, versioned history, offline demo and supervised live Chat Completion foundation. |
| 2 · Chat and characters | Integrated: character/persona management, campaigns and scoped card compatibility. |
| 3 · Obsidian Prompt Engine and Tavern experience | Integrated: preset/module workflows, prompt inspection, OMP presentation, scene dashboard, appearance, writing tools, manual memory and performance polish. Model-dependent behavior remains limited. |
| **4 · Compatibility** | **In development.** Integrated: advanced lorebook activation and filters, Regex Studio, card/chat/persona migration, author's note and group chats. Chat Completion presets and regex rules also migrate. Pending: group-chat migration, CHARX, remaining macros and lorebook follow-ups. |
| 4.10 · Context optimization | Planned: measured scalability, budgeting and data-management improvements. |
| 5 · World Engine | First version integrated, experimental and off by default for each chat: people, things, quests and relationships, read from the trackers of the replies or added by the player, with corrections and undo. Pending: a state that the AI follows more reliably. |
| 6 · Memory Engine | First version integrated ahead of phase 5: summaries linked to their messages, chapters, facts and word search. Pending: search by meaning and audience-aware retrieval. |
| 6.5 · Android and desktop | First versions integrated ahead of phase 5: Android app, Windows installer and automatic copies on both. Pending: SillyTavern folder migration on the phone, sync between devices, code signing, public downloads, automatic updates and wider device validation. |
| 7–9 · Laboratory, Creator Studio and release | Planned: reviewed Laboratory exchange, creator tools and distribution. |

See the [product roadmap](docs/ROADMAP.md) for current priorities. GitHub merges establish what is integrated; historical phase plans, task contracts, reports and evidence are preserved in Git history and the [pre-v5 docs snapshot](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/tree/37ee48314110c8367692dfef2266d2ad4fec0629/docs).

## Architecture and compatibility

On Windows, a local Node/Fastify service coordinates headless TypeScript engines and a replaceable provider gateway, and a React client talks to it over an authenticated loopback connection. On Android, the same host code runs in a worker inside the app, with no open port. SQLite stores accepted revisions and immutable configuration lineage. Credentials stay in the trusted host. Imports are staged and do not grant execution permission.

SillyTavern is a behavioral and format reference, not an upstream runtime dependency. Obsidian Preset and Obsidian Laboratory remain independent projects with separate data and development cycles. Verified card, preset and World Info subsets are recorded in the [compatibility matrix](docs/COMPATIBILITY_MATRIX.md); full SillyTavern parity is not established. Imported regex rules run in an isolated process or worker with a time limit. Arbitrary imported scripts and complete format migration remain outside the integrated scope.

## Reading guide

| Question | Documents |
| --- | --- |
| What problem are we solving? | [Project vision](docs/PROJECT_VISION.md) · [Roadmap](docs/ROADMAP.md) |
| What was inspected? | [SillyTavern audit](docs/UPSTREAM_AUDIT.md) · [Obsidian references](docs/OBSIDIAN_REFERENCES.md) |
| How does the system fit together? | [Architecture](docs/ARCHITECTURE.md) · [Data model](docs/DATA_MODEL.md) · [Decision log and stack evaluation](docs/DECISIONS.md) |
| How does generation work? | [Prompt engine](docs/PROMPT_ENGINE.md) · [Preset architecture](docs/PRESET_ARCHITECTURE.md) · [Provider Gateway](docs/PROVIDER_GATEWAY.md) · [Message rendering](docs/HYBRID_RENDERING_ARCHITECTURE.md) |
| What can safely cross a boundary? | [Compatibility matrix](docs/COMPATIBILITY_MATRIX.md) · [Security and licensing](docs/SECURITY.md) |
| How do I run it? | [Operations](docs/OPERATIONS.md) · [Android](docs/ANDROID.md) · [Preset editor user guide](docs/OBSIDIAN_USER_GUIDE.md) |
| How is the project verified? | [Test strategy](docs/TEST_STRATEGY.md) · [Dependencies and licenses](docs/DEPENDENCIES.md) |

Read [AGENTS.md](AGENTS.md) before contributing. Verified facts in the audit and ecosystem record are scoped to the sources described there. Design documents contain proposals unless they identify a project mandate. No distribution license has been selected.
