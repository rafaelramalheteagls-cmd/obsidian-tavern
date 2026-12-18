# Product roadmap

## Now
- Reconcile main (bulk SillyTavern migration and simplified connections) with the tested OBS-014.4A.1 lorebook branch (f024155; 731 tests reported on its earlier base, not the combined main). Verify the combined application; do not lose either set of changes.
- Fix confirmed connection consent and migration integrity issues without adding repetitive dialogs.
- Make imported lorebooks usable: regex keys, configurable context budget, common external metadata and recursion.

Known limitations: renderer timing sensitivity in browser tests; hybrid message rendering remains experimental.

## Next
- Provider presets, native Anthropic and Gemini adapters, model discovery.
- Persona, preset and regex migration; CHARX.
- Practical RP validation, rich chat panels, performance and context optimization.

## Later
- World and Memory engines, creator tools, Laboratory integration, desktop/mobile packaging and release.

Use focused acceptance criteria for each change, not phase gates. Keep technical references where useful. Historical plans and evidence remain available at [pre-v5 main](https://github.com/rafaelramalheteagls-cmd/obsidian-tavern/tree/37ee48314110c8367692dfef2266d2ad4fec0629/docs).
