# Product roadmap

## Now
- Lorebook follow-ups: author's-note and outlet positions, `characterFilter`, vector activation and automation IDs stay preserved but inactive; joined-buffer (cross-message) matching and per-swipe probability rerolls are not implemented.
- SillyTavern personas can be selected from a backup or migrated with user settings, avatars and matching character/chat links. Author’s Note placement falls back to the prompt with a warning. Persona lorebook references are retained for later integration.
- Validate migration against real SillyTavern folders. Presets and group chats are not migrated yet.

Known limitations: renderer timing sensitivity in browser tests; hybrid message rendering remains experimental.

## Done recently
- Lorebook Engine A.2 (PR #54, awaiting final integration review): configurable session budget (tokens or share of available context, with cap), regex keys in a linear-time matcher, secondary logic, recursion with per-entry controls and step limits, probability, inclusion groups, sticky/cooldown/delay from accepted path history, generation triggers, extra scan sources, example and depth positions in both planners, advanced-rule editing and per-entry runtime status in the Studio.

## Next
- Native adapter follow-ups (provider presets and native Anthropic Messages and Gemini APIs are done): tool use, image input, Gemini safety settings, and explicit thinking controls per model.
- Preset and regex migration, CHARX.
- Practical RP validation, rich chat panels, performance and context optimization.

## Automatic Memory pilot (R&D-009.1, PR #50)

Shadow mode is off by default. The local Inspector shows narrative evidence with unverified character knowledge. Automatic memory never adds evidence to prompts.

Accepted limits include a window of 256 assistant revisions per branch and support for individual characters only. The pilot has no embeddings or long-term consolidation. Free-form prose filters cannot guarantee confidentiality.

R&D-015 adds a separate, opt-in persistent catalog of canonical revision references for single-character sessions. It does not change evidence retrieval, the 256-revision window, manual memory or provider payloads. The catalog can be verified or rebuilt from the Inspector, and is deleted by the Shadow index cleanup. Character-scoped projections, incremental FTS updates and automatic prompt use are not implemented.

Performance limit: canonical scanning yields between pages, but SQLite publication during a full build or rebuild is synchronous and can delay concurrent requests. The first background enqueue without a verified prefix may also require a full scan. An exploratory Windows run recorded an approximately 8.7 s publication stall; follow-up runs did not reproduce it, and the cause is undetermined.

Non-blocking follow-ups
- **N01** — Discard delayed Inspector context checks after history changes and cancel pending checks when a report is replaced. A stale result can appear until the next check.
- **N02** — Remove orphaned revision references when rebuilding the derived SQLite index after logical corruption. Canonical history remains the source of evidence.

## Later
- World and Memory engines, creator tools, Laboratory integration, desktop/mobile packaging and release.

Use focused acceptance criteria for each change, not phase gates. Keep technical references where useful. Historical plans and evidence remain available at [pre-v5 main](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/tree/37ee48314110c8367692dfef2266d2ad4fec0629/docs).
