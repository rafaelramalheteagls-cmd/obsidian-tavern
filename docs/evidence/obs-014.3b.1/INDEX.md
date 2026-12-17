# OBS-014.3B.1 · Inert interface preview

| Chromium viewport | English | Português (Brasil) |
| --- | --- | --- |
| Desktop 1440 × 900 | [English desktop](desktop-en.png) | [Portuguese desktop](desktop-pt-BR.png) |
| Mobile 390 × 844 | [English mobile](mobile-en.png) | [Portuguese mobile](mobile-pt-BR.png) |

Run `node scripts/lean-tools.mjs verify focused browser test/browser/interface-rendering.spec.ts`. The four test output folders under `test-results/` each contain a screenshot. Each test opens the same authored synthetic fixture on a blank page, blocks all routed network requests, and opens the note using Tab and Enter before capturing. The fixed observation and note values stay in their original language. Headings and labels follow the selected locale. The note includes literal angle brackets.
