# OBS-006 · Chat Experience

- **State** — IN_PROGRESS.
- **Handoff** — Codex to ChatGPT reviewer and owner, 2026-12-14 UTC.
- **Branch** — feature/obs-006-chat-experience.
- **Official runtime base** — 7cd0d007a39f932df36199f0774724dbcdd5c4c0.
- **Official dispatch** — 41bbf460a5b19524b3745ac46646e4887925c1d1.
- **Recorded main bundle baseline** — 504.70 kB minified.

The dispatch changes coordination documents only. The isolated official checkout protects the owner installation and its untracked material. The TavernStudio and ecosystem briefs provide context. This slice uses original frontend code and synthetic fixtures.

## Narrative and control audit

The Tavern has distinct display paths for greetings, accepted user and assistant messages, the pending user turn, streamed assistant text, plain and structured Continue, and proposed or partial responses. OMP presentation owns its structure and takes spans from the existing parser. Tracker, diegetic, pending structured, raw, and diagnostic paths stay separate. Composer text, copy, raw source and narrative commands use stored strings.

The current branch, alternative, recovery and authorization guards are implemented in App. That remains the action owner. The composer retains Enter to send or review, Shift+Enter for a line break and IME protection. Reading position is tracked separately from following the bottom.

## Planned files and checks

A bounded narrative parser and shared React renderer, contextual message controls, the App and stylesheet, the existing OMP prose branch, focused offline tests, and evidence. Verify real generated DOM, raw copy, OMP structure, accepted ancestry, pending-stream behavior and resize, alongside every existing Windows test. Keep the server, API transport, contracts, lockfile and reference projects outside the change.
