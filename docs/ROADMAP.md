# Product roadmap

## Now
- Make imported lorebooks usable: regex keys, configurable runtime context budget (fixed at 512 today), common external metadata (camelCase extension dialects, priority/probability/selectiveLogic) and recursion.
- Validate migration against real SillyTavern folders; personas, presets and group chats are not migrated yet.

Known limitations: renderer timing sensitivity in browser tests; hybrid message rendering remains experimental.

## Next
- Native Gemini adapter (provider presets and native Anthropic Messages are done; the adapter interface is shared).
- Anthropic follow-ups: tool use, image input and explicit thinking or effort controls per model.
- Persona, preset and regex migration; CHARX.
- Practical RP validation, rich chat panels, performance and context optimization.

## Automatic Memory pilot (R&D-009.1, PR #50)

Shadow mode is off by default. The local Inspector shows narrative evidence with unverified character knowledge. Automatic memory never adds evidence to prompts.

Accepted limits include a window of 256 assistant revisions per branch and support for individual characters only. The pilot has no embeddings or long-term consolidation. Free-form prose filters cannot guarantee confidentiality.

Non-blocking follow-ups
- **N01** — Discard delayed Inspector context checks after history changes and cancel pending checks when a report is replaced. A stale result can appear until the next check.
- **N02** — Remove orphaned revision references when rebuilding the derived SQLite index after logical corruption. Canonical history remains the source of evidence.

## Later
- World and Memory engines, creator tools, Laboratory integration, desktop/mobile packaging and release.

Use focused acceptance criteria for each change, not phase gates. Keep technical references where useful. Historical plans and evidence remain available at [pre-v5 main](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/tree/37ee48314110c8367692dfef2266d2ad4fec0629/docs).
