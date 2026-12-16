# OBS-013.3B.1 — Studio simulator captures

| Locale | Desktop 1440 × 900 | Mobile 390 × 844 | Mobile scrolled to results |
| --- | --- | --- | --- |
| English | [Preview](desktop-en.png) | [Preview](mobile-en.png) | [Decisions](mobile-en-results.png) |
| Brazilian Portuguese | [Prévia](desktop-pt-BR.png) | [Prévia](mobile-pt-BR.png) | [Decisões](mobile-pt-BR-results.png) |

Run `node scripts/lean-tools.mjs verify quick`, then `node scripts/lean-tools.mjs verify focused browser test/browser/lore-simulator.spec.ts`. The spec uses isolated SQLite, loopback and configured headless Chromium at device scale 1. Outputs in `test-results/obs-013.3b1` are captured directly from the viewport. Mobile uses touch emulation. Synthetic revision identifiers vary.

In Lorebook Studio open Simulator with Enter, choose the fixture's first saved revision and enter the localized beacon sentence. Run at zero budget then change to 64, tab to Run and press Enter. Expand and collapse the first rule details. Expect one keyword inclusion at depth 2, one unsupported placement and 8 estimated tokens. Mobile includes a second scroll position. The test then verifies session pins, a concurrent change and reload. No private chat or provider data.
