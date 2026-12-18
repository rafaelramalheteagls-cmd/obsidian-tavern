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

## Later
- World and Memory engines, creator tools, Laboratory integration, desktop/mobile packaging and release.

Use focused acceptance criteria for each change, not phase gates. Keep technical references where useful. Historical plans and evidence remain available at [pre-v5 main](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/tree/37ee48314110c8367692dfef2266d2ad4fec0629/docs).
