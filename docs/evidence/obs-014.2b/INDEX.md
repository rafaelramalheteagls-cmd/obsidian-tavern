# OBS-014.2B · Regex Studio

| Chromium viewport | English | Português (Brasil) |
| --- | --- | --- |
| 1440 × 900 editor | [Desktop](desktop-en.png) | [Desktop](desktop-pt-BR.png) |
| 390 × 844 editor | [Mobile](mobile-en.png) | [Mobile](mobile-pt-BR.png) |
| 390 × 844 field check | [Mobile result](check-mobile-en.png) | [Mobile result](check-mobile-pt-BR.png) |

Run `node scripts/lean-tools.mjs verify quick` then `node scripts/lean-tools.mjs verify focused browser test/browser/regex-studio.spec.ts` with the pinned local setup. Captures are under `test-results/obs-014.2b/`.

Each case opens Obsidian Engine, checks the scratchpad, then opens a synthetic imported preset in Regex Studio. Scroll to the editor for the first capture. Reorder, filter, inspect an unsupported placement, correct invalid flags and depth, then check a deliberately incomplete pattern with synthetic text. The original sample remains literal. The field check makes no syntax or match determination.

Reviewed the localized controls, narrow layout, warning labels and inert sample. The desktop sidebar shows the offline demo title. No live conversation or reference content is used.
