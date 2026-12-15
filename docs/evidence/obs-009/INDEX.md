# OBS-009 · Appearance Studio evidence

All images show the running Windows application in Chrome on a synthetic loopback workspace. Desktop viewports are 1440 × 900. Mobile viewports are 390 × 844 with device scale 1. The images are unedited PNGs containing IHDR, IDAT and IEND only. No recording of a personal installation was used.

## Reproduction

Use Node 24.24.0 and pnpm 11.25.0 with the repository's frozen dependencies. Set `TAVERN_CHROMIUM` to the installed Chrome executable when required. Run `pnpm run build`, then `pnpm run browser --reporter=list test/browser/chat-experience.spec.ts -g "appearance studio" --workers=1`. The [Playwright cases](../../../test/browser/chat-experience.spec.ts) create isolated temporary SQLite stores, seed fictional chats, use an in-process synthetic gateway and reject external requests. They write new captures under `test-results/obs-009`. Another Playwright invocation may clean that output. The committed images come from the final repeated probes.

## Capture guide

| Capture | UI action and verification |
| --- | --- |
| [01 · Classic, EN desktop](01-classic-desktop-en.png) | Open Settings → Appearance → Appearance Studio with Enter. Inspect the protected built-ins and profile selector focus. |
| [02 · Contrast warning, EN desktop](02-contrast-desktop-en.png) | Duplicate Midnight. Set dialogue to its background color. The preview illustrates the problem and the warning names the affected setting. |
| [03 · Dialogue, EN desktop](03-colors-desktop-en.png) | Change dialogue to #FFD072. Check both quotations, bold within a quote, italic narration, code and the sample OMP fields. |
| [04 · Export, EN desktop](04-export-desktop-en.png) | Save, apply, rename, reset the draft and save an edit. Request JSON export. The test reads and verifies the download. |
| [05 · Import, EN desktop](05-import-desktop-en.png) | Stage that file again and resolve its duplicate name. Preview precedes confirmation. |
| [06 · Failure, EN desktop](06-failure-desktop-en.png) | Abort the preferences POST. The draft stays editable. The test also exercises a lost response and delayed acknowledgement. |
| [07 · Midnight, EN desktop](07-midnight-desktop-en.png) | Apply Midnight and compare the shell, editor and preview. |
| [08 · Arcane, EN desktop](08-arcane-desktop-en.png) | Apply Arcane in the same workspace. |
| [09 · Parchment, EN desktop](09-parchment-desktop-en.png) | Apply the light palette. Check selection, contrast and header. |
| [10 · OMP, EN desktop](10-omp-desktop-en.png) | Return to After the Bell. The quotation in Time is a literal field. Matched quotes inside prose receive dialogue color. Check the unsent composer draft. |
| [11 · Search, EN desktop](11-search-desktop-en.png) | Open the existing search dialog under Parchment. |
| [12 · Parchment, EN mobile](12-parchment-mobile-en.png) | Reopen Studio at 390 px. Controls and preview scroll independently. |
| [13 · Dialogue, PT-BR mobile](13-colors-mobile-pt.png) | Switch language, duplicate Parchment and edit Diálogo with a keyboard. |
| [14 · Advanced, PT-BR desktop](14-advanced-desktop-pt.png) | Widen the viewport and expand Avançado to edit interface colors in the same draft. |
| [15 · OMP, PT-BR mobile](15-omp-mobile-pt.png) | Cancel, return to chat and compare the opening and closing reports with mixed prose. |
| [16 · Accepted chat, EN desktop](16-dialogue-desktop-en.png) | Apply custom text colors, complete the synthetic stream and copy the accepted source. The test verifies all six computed text colors, clipboard equality, Continue and swipe navigation. |
